from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from typing import Any, Optional

import websockets

from ..core.config import settings
from ..core.database import db
from ..workers.transcription_worker import TranscriptionJob, transcription_worker
from .audio_stream_manager import audio_stream_manager, to_pcm16_16khz_mono
from .galene_client import galene_client
from .sfu_base import SFUAdapterBase, SFUProbeResult

logger = logging.getLogger("speechsync.galene_adapter")

try:
    import av  # type: ignore
    from aiortc import RTCIceCandidate, RTCPeerConnection, RTCSessionDescription  # type: ignore
except ImportError:  # pragma: no cover
    av = None
    RTCPeerConnection = None  # type: ignore
    RTCSessionDescription = None  # type: ignore
    RTCIceCandidate = None  # type: ignore


class GaleneAudioSubscriber:
    """
    Headless Galène WebRTC audio subscriber using Galène v2 signaling protocol.
    Subscribes strictly to audio (`request: {"": ["audio"]}`), preserves each
    participant's independent `source` & `username` on downstream tracks,
    resamples to 16 kHz mono PCM16, and pushes chunks to TranscriptionWorkerPool.
    """

    def __init__(self, meeting_id: str, galene_group: str, language: str = "en") -> None:
        self.meeting_id = meeting_id
        self.galene_group = galene_group
        self.language = language
        self.client_id = f"stt-{uuid.uuid4().hex[:8]}"
        self.users: dict[str, str] = {}
        self._pcs: dict[str, Any] = {}
        self._track_tasks: dict[str, asyncio.Task[None]] = {}
        self._ws: Optional[Any] = None
        self._main_task: Optional[asyncio.Task[None]] = None
        self._stop_event = asyncio.Event()
        self.connected = False
        self.last_error: Optional[str] = None
        self.failed_connections = 0

    def status_snapshot(self) -> dict[str, Any]:
        return {
            "meeting_id": self.meeting_id,
            "galene_group": self.galene_group,
            "connected": self.connected,
            "active_tracks": len(self._track_tasks),
            "users": list(self.users.values()),
            "failed_connections": self.failed_connections,
            "last_error": self.last_error,
        }

    async def start(self) -> None:
        if RTCPeerConnection is None or av is None:
            raise RuntimeError("aiortc and av packages are required for Galène WebRTC audio ingestion.")
        self._stop_event.clear()
        self._main_task = asyncio.create_task(self._run_loop())

    async def stop(self) -> None:
        self._stop_event.set()
        for task in list(self._track_tasks.values()):
            task.cancel()
        self._track_tasks.clear()
        for pc in list(self._pcs.values()):
            await pc.close()
        self._pcs.clear()
        if self._ws is not None:
            try:
                await self._ws.close()
            except Exception:
                pass
            self._ws = None
        if self._main_task and not self._main_task.done():
            self._main_task.cancel()
            try:
                await self._main_task
            except asyncio.CancelledError:
                pass
        audio_stream_manager.remove_meeting(self.meeting_id)
        self.connected = False

    async def _discover_ws_endpoint(self) -> str:
        probe = await galene_client.probe_status(self.galene_group)
        if not probe.connected or not probe.endpoint:
            raise RuntimeError(probe.error or f"Galène group '{self.galene_group}' unavailable")
        ep = probe.endpoint
        if ep.startswith("ws://") or ep.startswith("wss://"):
            return ep
        ws_base = settings.galene_url.replace("https://", "wss://").replace("http://", "ws://")
        return f"{ws_base}{ep if ep.startswith('/') else '/' + ep}"

    async def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                ws_url = await self._discover_ws_endpoint()
                async with websockets.connect(ws_url, ping_interval=20, ping_timeout=10) as ws:
                    self._ws = ws
                    await ws.send(json.dumps({"type": "handshake", "version": ["2"], "id": self.client_id}))
                    async for raw in ws:
                        if self._stop_event.is_set():
                            break
                        msg = json.loads(raw)
                        await self._handle_msg(ws, msg)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                self.connected = False
                self.failed_connections += 1
                self.last_error = str(exc)
                db.add_log("WARN", "galene", f"Galène subscriber reconnect for {self.meeting_id}", str(exc))
                await asyncio.sleep(3.0)

    async def _handle_msg(self, ws: Any, msg: dict[str, Any]) -> None:
        mtype = msg.get("type")
        if mtype == "handshake":
            await ws.send(
                json.dumps(
                    {
                        "type": "join",
                        "kind": "join",
                        "group": self.galene_group,
                        "username": settings.galene_stt_username,
                        "password": settings.galene_stt_password,
                    }
                )
            )
        elif mtype == "joined":
            kind = msg.get("kind")
            if kind in ("join", "change"):
                self.connected = True
                self.last_error = None
                await ws.send(json.dumps({"type": "request", "request": {"": ["audio"]}}))
            elif kind == "fail":
                self.connected = False
                self.last_error = str(msg.get("value") or "Galène join rejected")
        elif mtype == "user":
            kind = msg.get("kind")
            uid = str(msg.get("id") or "")
            uname = str(msg.get("username") or uid)
            if kind in ("add", "change") and uid:
                self.users[uid] = uname
            elif kind == "delete" and uid:
                self.users.pop(uid, None)
        elif mtype == "offer":
            await self._handle_offer(ws, msg)
        elif mtype == "ice":
            stream_id = str(msg.get("id") or "")
            pc = self._pcs.get(stream_id)
            cand = msg.get("candidate")
            if pc and isinstance(cand, dict) and cand.get("candidate"):
                try:
                    await pc.addIceCandidate(
                        RTCIceCandidate(
                            candidate=cand["candidate"],
                            sdpMid=cand.get("sdpMid"),
                            sdpMLineIndex=cand.get("sdpMLineIndex"),
                        )
                    )
                except Exception:
                    pass
        elif mtype == "close":
            stream_id = str(msg.get("id") or "")
            task = self._track_tasks.pop(stream_id, None)
            if task:
                task.cancel()
            pc = self._pcs.pop(stream_id, None)
            if pc:
                await pc.close()

    async def _handle_offer(self, ws: Any, msg: dict[str, Any]) -> None:
        stream_id = str(msg.get("id") or "")
        source_id = str(msg.get("source") or stream_id)
        speaker_name = str(msg.get("username") or self.users.get(source_id) or f"Speaker-{source_id[:4]}")
        sdp = str(msg.get("sdp") or "")

        old_pc = self._pcs.pop(stream_id, None)
        if old_pc:
            await old_pc.close()

        pc = RTCPeerConnection()
        self._pcs[stream_id] = pc

        @pc.on("icecandidate")
        async def on_ice(candidate: Any) -> None:
            if candidate is None:
                return
            await ws.send(
                json.dumps(
                    {
                        "type": "ice",
                        "id": stream_id,
                        "candidate": {
                            "candidate": candidate.candidate,
                            "sdpMid": candidate.sdpMid,
                            "sdpMLineIndex": candidate.sdpMLineIndex,
                        },
                    }
                )
            )

        @pc.on("track")
        def on_track(track: Any) -> None:
            if track.kind != "audio":
                return
            task = asyncio.create_task(self._consume_track(stream_id, source_id, speaker_name, track))
            self._track_tasks[stream_id] = task

        await pc.setRemoteDescription(RTCSessionDescription(sdp=sdp, type="offer"))
        answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        await ws.send(json.dumps({"type": "answer", "id": stream_id, "sdp": pc.localDescription.sdp}))

    async def _consume_track(self, stream_id: str, speaker_id: str, speaker_name: str, track: Any) -> None:
        resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
        buf = audio_stream_manager.get_or_create_buffer(self.meeting_id, speaker_id, speaker_name)
        try:
            while not self._stop_event.is_set():
                frame = await track.recv()
                captured_ms = int(time.time() * 1000)
                resampled = resampler.resample(frame)
                frames = resampled if isinstance(resampled, list) else [resampled]
                for rf in frames:
                    arr = rf.to_ndarray().reshape(-1)
                    pcm16 = to_pcm16_16khz_mono(arr, sample_rate=16000, channels=1)
                    for chunk in buf.push_pcm16_16khz(pcm16, captured_at_ms=captured_ms):
                        transcription_worker.enqueue(
                            TranscriptionJob(
                                meeting_id=self.meeting_id,
                                chunk=chunk,
                                language=self.language,
                                source="galene-stt",
                                use_diarization=False,
                            )
                        )
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.debug("Track %s ended (%s)", stream_id, exc)


class GaleneSFUAdapter(SFUAdapterBase):
    """Galène implementation of SFUAdapterBase."""

    provider_name = "galene"

    def __init__(self) -> None:
        self._sessions: dict[str, GaleneAudioSubscriber] = {}

    async def probe(self, group_name: Optional[str] = None) -> SFUProbeResult:
        return await galene_client.probe_status(group_name)

    def provision_room(
        self,
        room_id: str,
        description: str,
        max_participants: int,
        room_password: Optional[str] = None,
        privacy: str = "public",
    ) -> str:
        path = galene_client.provision_group_file(
            group_name=room_id,
            description=description,
            max_participants=max_participants,
            room_password=room_password,
            privacy=privacy,
        )
        return str(path)

    async def start_audio_ingestion(
        self,
        meeting_id: str,
        room_id: str,
        language: str,
    ) -> dict[str, Any]:
        if meeting_id in self._sessions:
            return self._sessions[meeting_id].status_snapshot()
        sub = GaleneAudioSubscriber(meeting_id=meeting_id, galene_group=room_id, language=language)
        await sub.start()
        self._sessions[meeting_id] = sub
        return sub.status_snapshot()

    async def stop_audio_ingestion(self, meeting_id: str) -> dict[str, Any]:
        sub = self._sessions.pop(meeting_id, None)
        if sub:
            await sub.stop()
        return {"meeting_id": meeting_id, "stopped": True}

    def active_sessions(self) -> list[dict[str, Any]]:
        return [s.status_snapshot() for s in self._sessions.values()]

    def failed_connection_count(self) -> int:
        return sum(s.failed_connections for s in self._sessions.values())


galene_adapter = GaleneSFUAdapter()
