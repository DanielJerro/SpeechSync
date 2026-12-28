from __future__ import annotations

import logging
import math
import time
import uuid
from dataclasses import dataclass
from typing import Optional

import numpy as np
from scipy.signal import resample_poly

from ..core.config import settings

logger = logging.getLogger("speechsync.audio_stream_manager")

try:
    import webrtcvad  # type: ignore
except ImportError:  # pragma: no cover
    webrtcvad = None


def to_pcm16_16khz_mono(audio: np.ndarray, sample_rate: int, channels: int = 1) -> np.ndarray:
    """Convert raw PCM16 numpy array from arbitrary sample rate/channels to 16 kHz mono int16."""
    if audio.size == 0:
        return np.zeros(0, dtype=np.int16)
    arr = audio
    if channels > 1:
        usable = (arr.size // channels) * channels
        arr = arr[:usable].reshape(-1, channels).mean(axis=1)
    arr_f = arr.astype(np.float32)
    if sample_rate != 16000 and sample_rate > 0:
        gcd = math.gcd(16000, int(sample_rate))
        up = 16000 // gcd
        down = int(sample_rate) // gcd
        arr_f = resample_poly(arr_f, up, down)
    return np.clip(arr_f, -32768, 32767).astype(np.int16)


class VoiceActivityDetector:
    """WebRTC VAD (aggressiveness=2) with adaptive RMS+ZCR fallback."""

    def __init__(self, mode: str = "auto", aggressiveness: int = 2) -> None:
        self.mode = mode
        self._vad = None
        if mode in ("auto", "webrtcvad") and webrtcvad is not None:
            self._vad = webrtcvad.Vad(aggressiveness)
        self._noise_floor = 180.0

    def is_speech(self, pcm16_frame_bytes: bytes, sample_rate: int = 16000) -> bool:
        if len(pcm16_frame_bytes) < 320:
            return False
        if self._vad is not None and len(pcm16_frame_bytes) in (320, 640, 960):
            try:
                return bool(self._vad.is_speech(pcm16_frame_bytes, sample_rate))
            except Exception:
                pass
        samples = np.frombuffer(pcm16_frame_bytes, dtype=np.int16).astype(np.float32)
        rms = float(np.sqrt(np.mean(samples * samples)))
        zcr = float(np.mean(np.abs(np.diff(np.signbit(samples)))))
        threshold = max(240.0, self._noise_floor * 2.2)
        speech = rms > threshold and 0.01 <= zcr <= 0.48
        if not speech:
            self._noise_floor = 0.95 * self._noise_floor + 0.05 * rms
        return speech


class LightweightSpeakerDiarizer:
    """
    Optional acoustic speaker attribution for mixed single-track audio.
    Note: Per-track speaker IDs from Galène are always preferred whenever independent
    participant audio tracks are available; this is strictly for mixed audio fallback.
    """

    def __init__(self, similarity_threshold: float = 0.88) -> None:
        self.similarity_threshold = similarity_threshold
        self._profiles: list[tuple[str, np.ndarray]] = []

    @staticmethod
    def _fingerprint(pcm16_bytes: bytes) -> np.ndarray:
        samples = np.frombuffer(pcm16_bytes, dtype=np.int16).astype(np.float32)
        if samples.size < 512:
            return np.zeros(16, dtype=np.float32)
        windowed = samples[: min(samples.size, 16000)] * np.hanning(min(samples.size, 16000))
        spectrum = np.abs(np.fft.rfft(windowed)) + 1e-6
        bands = np.array_split(np.log1p(spectrum[:512]), 16)
        vec = np.array([float(np.mean(b)) for b in bands], dtype=np.float32)
        norm = np.linalg.norm(vec)
        return vec / (norm if norm > 0 else 1.0)

    def identify(self, pcm16_bytes: bytes) -> str:
        vec = self._fingerprint(pcm16_bytes)
        best_label = None
        best_sim = -1.0
        for idx, (label, proto) in enumerate(self._profiles):
            sim = float(np.dot(vec, proto))
            if sim > best_sim:
                best_sim = sim
                best_label = (idx, label, proto)
        if best_label is not None and best_sim >= self.similarity_threshold:
            idx, label, proto = best_label
            updated = 0.8 * proto + 0.2 * vec
            updated /= max(float(np.linalg.norm(updated)), 1e-6)
            self._profiles[idx] = (label, updated)
            return label
        label = f"Mixed-Speaker-{len(self._profiles) + 1:02d}"
        self._profiles.append((label, vec))
        return label


@dataclass
class UtteranceChunk:
    segment_id: str
    speaker_id: str
    speaker_name: str
    pcm16_bytes: bytes
    is_final: bool
    start_ts: float
    end_ts: float
    audio_captured_at_ms: int


class SpeakerAudioBuffer:
    """Per-participant 16 kHz mono ring buffer with VAD segmentation and streaming partial emission."""

    FRAME_SAMPLES = 480  # 30 ms at 16 kHz
    FRAME_BYTES = FRAME_SAMPLES * 2

    def __init__(
        self,
        speaker_id: str,
        speaker_name: str,
        vad: Optional[VoiceActivityDetector] = None,
    ) -> None:
        self.speaker_id = speaker_id
        self.speaker_name = speaker_name
        self.vad = vad or VoiceActivityDetector(mode=settings.whisper_vad_mode)
        self._pending = bytearray()
        self._speech_frames: list[bytes] = []
        self._active_segment_id: Optional[str] = None
        self._segment_start_ts: float = 0.0
        self._captured_at_ms: int = 0
        self._silence_frames = 0
        self._last_partial_ms = 0
        self._stream_cursor_s = 0.0
        self.dropped_frames = 0
        self.frames_received = 0
        self.last_rms = 0.0

    def push_pcm16_16khz(self, pcm16: np.ndarray, captured_at_ms: Optional[int] = None) -> list[UtteranceChunk]:
        now_ms = captured_at_ms or int(time.time() * 1000)
        self._pending.extend(pcm16.tobytes())
        emitted: list[UtteranceChunk] = []

        hangover_frames = 14  # ~420 ms silence ends utterance
        max_utterance_frames = max(30, int(settings.whisper_chunk_seconds * 1000 / 30) * 3)
        partial_interval_ms = max(300, int(settings.whisper_update_interval_ms))

        while len(self._pending) >= self.FRAME_BYTES:
            frame = bytes(self._pending[: self.FRAME_BYTES])
            del self._pending[: self.FRAME_BYTES]
            self.frames_received += 1
            self._stream_cursor_s += 0.03

            samples = np.frombuffer(frame, dtype=np.int16).astype(np.float32)
            self.last_rms = min(1.0, float(np.sqrt(np.mean(samples * samples))) / 8000.0)

            speech = self.vad.is_speech(frame, 16000)
            if speech:
                if self._active_segment_id is None:
                    self._active_segment_id = f"seg-{uuid.uuid4().hex[:8]}"
                    self._segment_start_ts = round(self._stream_cursor_s, 2)
                    self._captured_at_ms = now_ms
                    self._last_partial_ms = now_ms
                self._speech_frames.append(frame)
                self._silence_frames = 0

                if len(self._speech_frames) >= 16 and (now_ms - self._last_partial_ms) >= partial_interval_ms:
                    self._last_partial_ms = now_ms
                    emitted.append(
                        UtteranceChunk(
                            segment_id=self._active_segment_id,
                            speaker_id=self.speaker_id,
                            speaker_name=self.speaker_name,
                            pcm16_bytes=b"".join(self._speech_frames),
                            is_final=False,
                            start_ts=self._segment_start_ts,
                            end_ts=round(self._stream_cursor_s, 2),
                            audio_captured_at_ms=self._captured_at_ms,
                        )
                    )
            elif self._active_segment_id is not None:
                self._speech_frames.append(frame)
                self._silence_frames += 1

                if self._silence_frames >= hangover_frames or len(self._speech_frames) >= max_utterance_frames:
                    chunk = self._finalize_current()
                    if chunk:
                        emitted.append(chunk)
        return emitted

    def _finalize_current(self) -> Optional[UtteranceChunk]:
        if not self._active_segment_id or len(self._speech_frames) < 5:
            self._reset_active()
            return None
        chunk = UtteranceChunk(
            segment_id=self._active_segment_id,
            speaker_id=self.speaker_id,
            speaker_name=self.speaker_name,
            pcm16_bytes=b"".join(self._speech_frames),
            is_final=True,
            start_ts=self._segment_start_ts,
            end_ts=round(self._stream_cursor_s, 2),
            audio_captured_at_ms=self._captured_at_ms,
        )
        self._reset_active()
        return chunk

    def flush_pending(self) -> Optional[UtteranceChunk]:
        return self._finalize_current()

    def _reset_active(self) -> None:
        self._speech_frames.clear()
        self._active_segment_id = None
        self._silence_frames = 0


class AudioStreamManager:
    """Registry of active per-participant audio stream buffers across meetings."""

    def __init__(self) -> None:
        self._buffers: dict[str, dict[str, SpeakerAudioBuffer]] = {}

    def get_or_create_buffer(self, meeting_id: str, speaker_id: str, speaker_name: str) -> SpeakerAudioBuffer:
        room = self._buffers.setdefault(meeting_id, {})
        if speaker_id not in room:
            room[speaker_id] = SpeakerAudioBuffer(speaker_id=speaker_id, speaker_name=speaker_name)
        return room[speaker_id]

    def remove_meeting(self, meeting_id: str) -> None:
        self._buffers.pop(meeting_id, None)

    def active_stream_count(self) -> int:
        return sum(len(room) for room in self._buffers.values())

    def snapshot(self) -> list[dict[str, object]]:
        items: list[dict[str, object]] = []
        for mid, room in self._buffers.items():
            for sid, buf in room.items():
                items.append(
                    {
                        "meeting_id": mid,
                        "speaker_id": sid,
                        "speaker_name": buf.speaker_name,
                        "frames_received": buf.frames_received,
                        "dropped_frames": buf.dropped_frames,
                        "audio_level": round(buf.last_rms, 3),
                    }
                )
        return items


audio_stream_manager = AudioStreamManager()
