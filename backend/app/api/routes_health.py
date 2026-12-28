from __future__ import annotations

import logging
import socket
from typing import Any, Optional

from fastapi import APIRouter, HTTPException

from ..core.config import settings
from ..core.database import db
from ..integrations.audio_stream_manager import audio_stream_manager
from ..integrations.galene_adapter import galene_adapter
from ..integrations.whisper_service import whisper_service
from ..schemas.schemas import SystemSettingsUpdate
from ..services.metrics_collector import collect_host_metrics
from ..websocket.manager import ws_manager
from ..workers.transcription_worker import transcription_worker

logger = logging.getLogger("speechsync.api.health")
router = APIRouter(tags=["health", "system"])


def _probe_tcp(host: str, port: int, timeout: float = 0.6) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _redis_status() -> dict[str, Any]:
    if not settings.redis_url:
        return {"connected": False, "configured": False, "mode": "in-memory-fallback", "url": ""}
    # Parse host:port from redis://host:port
    raw = settings.redis_url.replace("redis://", "").split("/")[0]
    host, _, port_str = raw.partition(":")
    port = int(port_str) if port_str.isdigit() else 6379
    ok = _probe_tcp(host or "127.0.0.1", port)
    return {"connected": ok, "configured": True, "mode": "redis" if ok else "unreachable", "url": settings.redis_url}


@router.get("/api/health")
async def health() -> dict[str, Any]:
    galene = await galene_adapter.probe()
    host = collect_host_metrics()
    whisper = whisper_service.status_snapshot()
    return {
        "status": "ok",
        "database": {"connected": True, "engine": "sqlite", "path": str(settings.database_path)},
        "redis": _redis_status(),
        "galene": {
            "connected": galene.connected,
            "provider": galene.provider,
            "url": galene.url,
            "error": galene.error,
        },
        "stt_service": {
            "connected": whisper["ready"],
            "model": whisper["model"],
            "device": whisper["device"],
            "compute_type": whisper["compute_type"],
            "status": whisper["status"],
            "error": whisper["error"],
        },
        "host": host,
    }


@router.get("/api/system/status")
async def system_status() -> dict[str, Any]:
    galene = await galene_adapter.probe()
    host = collect_host_metrics()
    whisper = whisper_service.status_snapshot()
    worker = transcription_worker.status_snapshot()
    return {
        "backend": {"status": "healthy", "active_ws_clients": ws_manager.active_ws_count()},
        "galene": {
            "connected": galene.connected,
            "url": galene.url,
            "error": galene.error,
            "active_sessions": galene_adapter.active_sessions(),
            "failed_connections": galene_adapter.failed_connection_count(),
        },
        "webrtc": {
            "stun_servers": settings.stun_servers,
            "active_audio_streams": audio_stream_manager.active_stream_count(),
            "streams": audio_stream_manager.snapshot(),
        },
        "websocket": {
            "status": "healthy",
            "active_connections": ws_manager.active_ws_count(),
        },
        "faster_whisper": whisper,
        "worker": worker,
        "database": {
            "engine": "SQLite (WAL)",
            "connected": True,
            "postgres_configured": bool(settings.database_url and settings.database_url.startswith("postgres")),
            "path": str(settings.database_path),
        },
        "redis": _redis_status(),
        "host": host,
        "logs": db.list_logs(limit=40),
    }


@router.get("/api/system/logs")
async def system_logs(limit: int = 100, level: Optional[str] = None) -> dict[str, Any]:
    return {"logs": db.list_logs(limit=limit, level=level)}


@router.get("/api/system/settings")
async def get_system_settings() -> dict[str, Any]:
    return {
        "whisper_model": whisper_service.model_name,
        "whisper_language": settings.whisper_language,
        "whisper_device": whisper_service.active_device,
        "whisper_compute_type": whisper_service.active_compute_type,
        "whisper_beam_size": whisper_service.beam_size,
        "whisper_vad_mode": settings.whisper_vad_mode,
        "whisper_chunk_seconds": settings.whisper_chunk_seconds,
        "whisper_update_interval_ms": settings.whisper_update_interval_ms,
        "enable_diarization": settings.enable_diarization,
        "galene_url": settings.galene_url,
        "stun_servers": settings.stun_servers,
        "retention_days": settings.retention_days,
        "require_recording_consent": settings.require_recording_consent,
        "cuda_available": whisper_service.status_snapshot()["cuda_available"],
    }


@router.post("/api/system/settings")
async def update_system_settings(body: SystemSettingsUpdate) -> dict[str, Any]:
    if body.whisper_language is not None:
        settings.whisper_language = body.whisper_language
    if body.whisper_vad_mode is not None:
        settings.whisper_vad_mode = body.whisper_vad_mode
    if body.whisper_chunk_seconds is not None:
        settings.whisper_chunk_seconds = body.whisper_chunk_seconds
    if body.whisper_update_interval_ms is not None:
        settings.whisper_update_interval_ms = body.whisper_update_interval_ms
    if body.enable_diarization is not None:
        settings.enable_diarization = body.enable_diarization
    if body.galene_url is not None:
        settings.galene_url = body.galene_url.rstrip("/")
    if body.retention_days is not None:
        settings.retention_days = body.retention_days
    if body.require_recording_consent is not None:
        settings.require_recording_consent = body.require_recording_consent

    if any(
        x is not None
        for x in (body.whisper_model, body.whisper_device, body.whisper_compute_type, body.whisper_beam_size)
    ):
        try:
            whisper_service.configure(
                model_name=body.whisper_model,
                device=body.whisper_device,
                compute_type=body.whisper_compute_type,
                beam_size=body.whisper_beam_size,
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to configure Whisper: {exc}") from exc

    db.add_log("INFO", "settings", "Updated SpeechSync runtime settings")
    return await get_system_settings()
