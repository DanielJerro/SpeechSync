from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

import numpy as np
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..core.database import db
from ..integrations.audio_stream_manager import audio_stream_manager, to_pcm16_16khz_mono
from ..services.metrics_collector import collect_host_metrics
from ..websocket.manager import ws_manager
from ..workers.transcription_worker import TranscriptionJob, transcription_worker

logger = logging.getLogger("speechsync.api.ws")
router = APIRouter(tags=["websockets"])


async def handle_transcript_event(payload: dict[str, Any]) -> dict[str, Any]:
    if payload.get("transcript_displayed_at_ms") is None:
        payload["transcript_displayed_at_ms"] = int(time.time() * 1000)
    if payload.get("latency_ms") is None and payload.get("audio_captured_at_ms"):
        payload["latency_ms"] = max(
            0.0, float(payload["transcript_displayed_at_ms"] - int(payload["audio_captured_at_ms"]))
        )
    saved = db.upsert_transcript_segment(payload)
    event_type = "transcript.final" if saved["is_final"] else "transcript.partial"
    await ws_manager.broadcast(payload["meeting_id"], {"type": event_type, "data": saved})
    return saved


async def handle_metric_event(payload: dict[str, Any]) -> dict[str, Any]:
    host = collect_host_metrics()
    merged = {
        **payload,
        "cpu_percent": payload.get("cpu_percent", host["cpu_percent"]),
        "gpu_percent": payload.get("gpu_percent", host["gpu_percent"]),
        "ram_percent": payload.get("ram_percent", host["ram_percent"]),
        "ram_mb": payload.get("ram_mb", host["ram_mb"]),
    }
    saved = db.insert_metric(merged)
    if merged.get("meeting_id"):
        await ws_manager.broadcast(merged["meeting_id"], {"type": "metrics.update", "data": saved})
    return saved


@router.websocket("/ws/meetings/{meeting_id}")
async def meeting_ws(websocket: WebSocket, meeting_id: str) -> None:
    await ws_manager.connect(meeting_id, websocket)
    try:
        meeting = db.get_meeting(meeting_id)
        transcripts = db.list_transcript_segments(meeting_id=meeting_id, limit=250)
        chat_msgs = db.list_chat_messages(meeting_id=meeting_id, limit=150) if meeting else []
        await websocket.send_json(
            {
                "type": "snapshot",
                "data": {
                    "meeting": meeting,
                    "transcripts": transcripts,
                    "chat_messages": chat_msgs,
                    "host": collect_host_metrics(),
                },
            }
        )
        while True:
            msg = await websocket.receive_json()
            mtype = msg.get("type")
            if mtype == "ping":
                await websocket.send_json({"type": "pong", "ts": time.time()})
            elif mtype == "metrics.sample":
                sample = dict(msg.get("data") or {})
                sample["meeting_id"] = meeting_id
                await handle_metric_event(sample)
            elif mtype == "chat.send":
                data = dict(msg.get("data") or {})
                saved = db.insert_chat_message(
                    meeting_id=meeting_id,
                    sender_id=str(data.get("sender_id") or "local"),
                    sender_name=str(data.get("sender_name") or "Participant"),
                    sender_avatar=str(data.get("sender_avatar") or ""),
                    message=str(data.get("message") or "").strip(),
                )
                await ws_manager.broadcast(meeting_id, {"type": "chat.message", "data": saved})
            elif mtype == "audio.activity":
                data = dict(msg.get("data") or {})
                pid = str(data.get("participant_id") or "")
                if pid:
                    db.update_participant(
                        meeting_id,
                        pid,
                        audio_level=float(data.get("audio_level") or 0.0),
                        is_speaking=bool(data.get("is_speaking")),
                    )
                    await ws_manager.broadcast(
                        meeting_id,
                        {
                            "type": "audio.activity",
                            "data": {
                                "participant_id": pid,
                                "audio_level": float(data.get("audio_level") or 0.0),
                                "is_speaking": bool(data.get("is_speaking")),
                            },
                        },
                    )
    except WebSocketDisconnect:
        await ws_manager.disconnect(meeting_id, websocket)
    except Exception as exc:
        logger.warning("Meeting WS error (%s): %s", meeting_id, exc)
        await ws_manager.disconnect(meeting_id, websocket)


@router.websocket("/ws/pcm/{meeting_id}")
async def pcm_audio_ws(websocket: WebSocket, meeting_id: str) -> None:
    """
    Direct 16 kHz / arbitrary-rate PCM16 audio WebSocket endpoint for browser mic fallback
    or external audio streaming directly into Faster-Whisper without Galène.
    """
    await websocket.accept()
    speaker_name = websocket.query_params.get("speaker_name", "Participant")
    speaker_id = websocket.query_params.get("speaker_id", "local-mic")
    sample_rate = int(websocket.query_params.get("sample_rate", "16000"))
    channels = int(websocket.query_params.get("channels", "1"))
    language = websocket.query_params.get("language", "en")
    buf = audio_stream_manager.get_or_create_buffer(meeting_id, speaker_id, speaker_name)

    try:
        while True:
            packet = await websocket.receive()
            if "bytes" in packet and packet["bytes"] is not None:
                raw_arr = np.frombuffer(packet["bytes"], dtype=np.int16)
                pcm16 = to_pcm16_16khz_mono(raw_arr, sample_rate=sample_rate, channels=channels)
                captured_ms = int(time.time() * 1000)
                for chunk in buf.push_pcm16_16khz(pcm16, captured_at_ms=captured_ms):
                    transcription_worker.enqueue(
                        TranscriptionJob(
                            meeting_id=meeting_id,
                            chunk=chunk,
                            language=language,
                            source="direct-pcm",
                        )
                    )
            elif "text" in packet and packet["text"] == "flush":
                pending = buf.flush_pending()
                if pending:
                    transcription_worker.enqueue(
                        TranscriptionJob(
                            meeting_id=meeting_id,
                            chunk=pending,
                            language=language,
                            source="direct-pcm",
                        )
                    )
    except WebSocketDisconnect:
        pass


@router.websocket("/ws/stt/ingest/{meeting_id}")
async def stt_ingest_ws(websocket: WebSocket, meeting_id: str) -> None:
    await websocket.accept()
    try:
        while True:
            msg = await websocket.receive_json()
            mtype = msg.get("type")
            if mtype in ("transcript.partial", "transcript.final"):
                data = dict(msg.get("data") or msg)
                data["meeting_id"] = meeting_id
                data["is_final"] = mtype == "transcript.final" or bool(data.get("is_final"))
                await handle_transcript_event(data)
            elif mtype == "metrics.stt":
                data = dict(msg.get("data") or {})
                data["meeting_id"] = meeting_id
                data["source"] = "stt_service"
                await handle_metric_event(data)
            elif mtype == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass


@router.websocket("/ws/monitoring")
async def monitoring_ws(websocket: WebSocket) -> None:
    await ws_manager.connect_monitoring(websocket)
    try:
        while True:
            await websocket.send_json(
                {
                    "type": "monitoring.tick",
                    "data": {
                        "host": collect_host_metrics(),
                        "active_streams": audio_stream_manager.active_stream_count(),
                        "ws_clients": ws_manager.active_ws_count(),
                        "worker": transcription_worker.status_snapshot(),
                        "ts": time.time(),
                    },
                }
            )
            await asyncio.sleep(2.5)
    except WebSocketDisconnect:
        await ws_manager.disconnect_monitoring(websocket)
    except Exception:
        await ws_manager.disconnect_monitoring(websocket)
