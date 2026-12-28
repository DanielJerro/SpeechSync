from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


class UserRegisterRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=40)
    email: str = Field(..., min_length=4, max_length=120)
    full_name: str = Field(..., min_length=2, max_length=80)
    password: str = Field(..., min_length=6, max_length=128)


class UserLoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)


class MeetingCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)
    host_name: str = Field(default="Host", min_length=1, max_length=60)
    max_participants: int = Field(default=10, ge=2, le=10)
    language: str = Field(default="en", min_length=2, max_length=12)
    privacy: Literal["public", "private"] = "public"
    mode: Literal["live", "demo"] = "live"
    invited_emails: list[str] = Field(default_factory=list)
    recording_consent: bool = True
    room_password: Optional[str] = Field(default=None, max_length=64)


class MeetingJoinRequest(BaseModel):
    participant_name: str = Field(..., min_length=1, max_length=60)
    client_id: Optional[str] = Field(default=None, max_length=64)
    role: Literal["host", "participant"] = "participant"


class MeetingLeaveRequest(BaseModel):
    participant_id: str


class ParticipantStatusUpdate(BaseModel):
    connection_status: Optional[Literal["connecting", "connected", "reconnecting", "disconnected"]] = None
    connection_quality: Optional[Literal["excellent", "good", "fair", "poor"]] = None
    is_muted: Optional[bool] = None
    audio_level: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    is_speaking: Optional[bool] = None


class TranscriptEventIn(BaseModel):
    meeting_id: str
    segment_id: str
    speaker_id: str = "unknown"
    speaker_name: str = "Unknown"
    text: str
    is_final: bool = True
    start_ts: float = 0.0
    end_ts: float = 0.0
    audio_captured_at_ms: Optional[int] = None
    transcript_displayed_at_ms: Optional[int] = None
    processing_time_ms: Optional[float] = None
    latency_ms: Optional[float] = None
    confidence: Optional[float] = None
    language: str = "en"
    source: Literal["faster-whisper", "galene-stt", "demo", "direct-pcm"] = "faster-whisper"


class ChatMessageCreate(BaseModel):
    sender_id: str = "local"
    sender_name: str = Field(..., min_length=1, max_length=60)
    sender_avatar: str = ""
    message: str = Field(..., min_length=1, max_length=2000)


class AssistantQueryRequest(BaseModel):
    meeting_id: str
    prompt: str = Field(..., min_length=1, max_length=2000)


class MetricSampleIn(BaseModel):
    meeting_id: Optional[str] = None
    connected_participants: int = 0
    audio_streaming_active: bool = False
    avg_latency_ms: Optional[float] = None
    processing_time_ms: Optional[float] = None
    wer_percent: Optional[float] = None
    packet_loss_percent: Optional[float] = None
    jitter_ms: Optional[float] = None
    bitrate_kbps: Optional[float] = None
    source: str = "client"


class PerformanceTestRunRequest(BaseModel):
    test_name: str = Field(default="Scalability Evaluation", min_length=2, max_length=100)
    participant_count: int = Field(default=5, ge=2, le=10)
    whisper_model: Literal["tiny", "tiny.en", "base", "base.en", "small", "small.en", "medium"] = "tiny.en"
    compute_device: Literal["auto", "cpu", "cuda"] = "auto"
    duration_seconds: int = Field(default=6, ge=2, le=60)
    test_mode: Literal["real_stt_pipeline", "real_webrtc", "simulated_demo"] = "real_stt_pipeline"
    reference_text: Optional[str] = None
    notes: str = ""


class WerEvalRequest(BaseModel):
    reference_text: str
    hypothesis_text: str


class SystemSettingsUpdate(BaseModel):
    whisper_model: Optional[Literal["tiny", "tiny.en", "base", "base.en", "small", "small.en", "medium"]] = None
    whisper_language: Optional[str] = None
    whisper_device: Optional[Literal["auto", "cpu", "cuda"]] = None
    whisper_compute_type: Optional[Literal["auto", "int8", "float16", "float32"]] = None
    whisper_beam_size: Optional[int] = Field(default=None, ge=1, le=5)
    whisper_vad_mode: Optional[Literal["auto", "webrtcvad", "energy"]] = None
    whisper_chunk_seconds: Optional[float] = Field(default=None, ge=0.5, le=10.0)
    whisper_update_interval_ms: Optional[int] = Field(default=None, ge=250, le=3000)
    enable_diarization: Optional[bool] = None
    galene_url: Optional[str] = None
    retention_days: Optional[int] = Field(default=None, ge=1, le=3650)
    require_recording_consent: Optional[bool] = None
