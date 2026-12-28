from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api import (
    routes_analytics,
    routes_auth,
    routes_chat,
    routes_health,
    routes_meetings,
    routes_performance,
    routes_transcription,
    routes_ws,
)
from .core.config import settings
from .core.database import db
from .core.logging_config import setup_logging
from .core.security import rate_limiter
from .workers.transcription_worker import transcription_worker

logger = setup_logging(settings.log_level)


@asynccontextmanager
async def lifespan(_: FastAPI):
    logger.info(
        "SpeechSync AI Backend starting (DB=%s, Galene=%s)",
        settings.database_path,
        settings.galene_url,
    )
    transcription_worker.ensure_started()
    db.add_log("INFO", "backend", "SpeechSync AI backend started")
    yield
    await transcription_worker.stop()
    logger.info("SpeechSync AI Backend stopped")


app = FastAPI(
    title="SpeechSync AI — Real-Time Multi-Participant Speech Intelligence Platform",
    description="Galène WebRTC SFU + Faster-Whisper Real-Time Transcription & Performance Evaluation API",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins) or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def enforce_rate_limit(request: Request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    if not rate_limiter.check(client_ip):
        return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"})
    return await call_next(request)


app.include_router(routes_health.router)
app.include_router(routes_auth.router)
app.include_router(routes_meetings.router)
app.include_router(routes_transcription.router)
app.include_router(routes_chat.router)
app.include_router(routes_performance.router)
app.include_router(routes_analytics.router)
app.include_router(routes_ws.router)
