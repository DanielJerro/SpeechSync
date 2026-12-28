from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env")


@dataclass
class Settings:
    backend_host: str = os.getenv("BACKEND_HOST", "127.0.0.1")
    backend_port: int = int(os.getenv("BACKEND_PORT", "8000"))
    cors_origins: tuple[str, ...] = tuple(
        o.strip()
        for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
        if o.strip()
    )
    secret_key: str = os.getenv("SECRET_KEY", "dev-speechsync-ai-secret-change-me")
    database_path: Path = Path(
        os.getenv("DATABASE_PATH", str(BASE_DIR / "data" / "speechsync.db"))
    )
    database_url: str = os.getenv("DATABASE_URL", "")
    redis_url: str = os.getenv("REDIS_URL", "")

    # Galène SFU
    galene_url: str = os.getenv("GALENE_URL", "http://localhost:8443").rstrip("/")
    galene_public_url: str = os.getenv("GALENE_PUBLIC_URL", "http://localhost:8443").rstrip("/")
    galene_groups_dir: Path = (BASE_DIR / os.getenv("GALENE_GROUPS_DIR", "../galene/groups")).resolve()
    galene_stt_username: str = os.getenv("GALENE_STT_USERNAME", "speechsync-stt")
    galene_stt_password: str = os.getenv("GALENE_STT_PASSWORD", "stt-service-secret")
    stun_servers: list[str] = field(
        default_factory=lambda: [
            s.strip()
            for s in os.getenv("STUN_SERVERS", "stun:stun.l.google.com:19302").split(",")
            if s.strip()
        ]
    )

    # Faster-Whisper runtime config
    whisper_model: str = os.getenv("WHISPER_MODEL", "base.en")
    whisper_device: str = os.getenv("WHISPER_DEVICE", "auto")
    whisper_compute_type: str = os.getenv("WHISPER_COMPUTE_TYPE", "auto")
    whisper_beam_size: int = int(os.getenv("WHISPER_BEAM_SIZE", "1"))
    whisper_vad_mode: str = os.getenv("WHISPER_VAD_MODE", "auto")
    whisper_chunk_seconds: float = float(os.getenv("WHISPER_CHUNK_SECONDS", "2.0"))
    whisper_update_interval_ms: int = int(os.getenv("WHISPER_UPDATE_INTERVAL_MS", "700"))
    whisper_language: str = os.getenv("WHISPER_LANGUAGE", "en")
    enable_diarization: bool = os.getenv("ENABLE_DIARIZATION", "false").lower() == "true"

    # Data retention & security
    retention_days: int = int(os.getenv("DATA_RETENTION_DAYS", "30"))
    require_recording_consent: bool = os.getenv("REQUIRE_RECORDING_CONSENT", "true").lower() == "true"
    rate_limit_rpm: int = int(os.getenv("RATE_LIMIT_RPM", "600"))

    # Optional LLM for AI Assistant
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    openai_base_url: str = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    openai_model: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

    log_level: str = os.getenv("LOG_LEVEL", "INFO")


settings = Settings()
