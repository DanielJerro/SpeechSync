from __future__ import annotations

import ctypes
import logging
import platform
import threading
import time
from dataclasses import dataclass
from typing import Any, Optional

import numpy as np

from ..core.config import settings

logger = logging.getLogger("speechsync.whisper_service")

try:
    from faster_whisper import WhisperModel  # type: ignore
except ImportError:  # pragma: no cover
    WhisperModel = None


def _cuda_runtime_available() -> bool:
    try:
        import ctranslate2  # type: ignore

        if ctranslate2.get_cuda_device_count() <= 0:
            return False
    except Exception:
        return False

    if platform.system() == "Windows":
        try:
            ctypes.WinDLL("cublas64_12.dll")
        except OSError:
            return False
    return True


@dataclass
class TranscriptionResult:
    text: str
    confidence: float
    processing_time_ms: float
    language: str


class FasterWhisperService:
    """
    Thread-safe Faster-Whisper service supporting tiny/base/small/medium models,
    CUDA with automatic CPU fallback, and dynamic runtime reconfiguration.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._model = None
        self.load_error: Optional[str] = None
        self.model_name: str = settings.whisper_model
        self.active_device: str = "cpu"
        self.active_compute_type: str = "int8"
        self.beam_size: int = settings.whisper_beam_size
        self.processing_count: int = 0
        self.last_processing_ms: float = 0.0
        self.status: str = "initializing"
        self._try_load()

    def _resolve_device(self, req_dev: str, req_compute: str) -> tuple[str, str]:
        if req_dev == "cuda":
            if _cuda_runtime_available():
                return "cuda", "float16" if req_compute in ("auto", "") else req_compute
            logger.warning("Requested CUDA but cuBLAS/CUDA runtime unavailable; falling back to CPU int8")
            return "cpu", "int8"
        if req_dev == "cpu":
            return "cpu", "int8" if req_compute in ("auto", "") else req_compute
        if _cuda_runtime_available():
            return "cuda", "float16" if req_compute in ("auto", "") else req_compute
        return "cpu", "int8"

    def _load_model(self, model_name: str, device: str, compute_type: str) -> None:
        assert WhisperModel is not None
        self.status = "loading"
        try:
            # Fast-path from local cache avoids network timeouts on startup
            self._model = WhisperModel(model_name, device=device, compute_type=compute_type, local_files_only=True)
        except Exception:
            self._model = WhisperModel(model_name, device=device, compute_type=compute_type, local_files_only=False)
        self.model_name = model_name
        self.active_device = device
        self.active_compute_type = compute_type
        self.load_error = None
        self.status = "ready"
        logger.info("Loaded Faster-Whisper model=%s device=%s compute=%s", model_name, device, compute_type)

    def _try_load(self) -> None:
        if WhisperModel is None:
            self.load_error = "faster-whisper package is not installed."
            self.status = "unavailable"
            logger.warning(self.load_error)
            return
        device, compute_type = self._resolve_device(settings.whisper_device, settings.whisper_compute_type)
        try:
            self._load_model(self.model_name, device, compute_type)
        except Exception as exc:
            if device == "cuda":
                try:
                    self._load_model(self.model_name, "cpu", "int8")
                    return
                except Exception as cpu_exc:
                    exc = cpu_exc
            self.load_error = f"Failed to load Faster-Whisper model '{self.model_name}': {exc}"
            self.status = "error"
            logger.error(self.load_error)

    def configure(
        self,
        *,
        model_name: Optional[str] = None,
        device: Optional[str] = None,
        compute_type: Optional[str] = None,
        beam_size: Optional[int] = None,
    ) -> dict[str, Any]:
        with self._lock:
            target_model = model_name or self.model_name
            target_dev = device or settings.whisper_device
            target_comp = compute_type or settings.whisper_compute_type
            if beam_size is not None:
                self.beam_size = max(1, min(5, int(beam_size)))
            resolved_dev, resolved_comp = self._resolve_device(target_dev, target_comp)
            if (
                target_model != self.model_name
                or resolved_dev != self.active_device
                or resolved_comp != self.active_compute_type
                or not self.is_ready
            ):
                if WhisperModel is not None:
                    self._load_model(target_model, resolved_dev, resolved_comp)
            return self.status_snapshot()

    @property
    def is_ready(self) -> bool:
        return self._model is not None and self.load_error is None

    def status_snapshot(self) -> dict[str, Any]:
        return {
            "ready": self.is_ready,
            "status": self.status,
            "model": self.model_name,
            "device": self.active_device,
            "compute_type": self.active_compute_type,
            "beam_size": self.beam_size,
            "cuda_available": _cuda_runtime_available(),
            "processed_chunks": self.processing_count,
            "last_processing_ms": self.last_processing_ms,
            "error": self.load_error,
        }

    def transcribe_pcm16(self, pcm16_bytes: bytes, language: str = "en") -> TranscriptionResult:
        if not self.is_ready or self._model is None:
            raise RuntimeError(self.load_error or "Faster-Whisper model is not loaded")

        audio_f32 = np.frombuffer(pcm16_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        t0 = time.perf_counter()
        with self._lock:
            self.status = "transcribing"
            try:
                segments, info = self._model.transcribe(
                    audio_f32,
                    language=language or settings.whisper_language,
                    beam_size=self.beam_size,
                    vad_filter=False,
                    condition_on_previous_text=False,
                )
                seg_list = list(segments)
            except RuntimeError as exc:
                if self.active_device == "cuda" and ("cublas" in str(exc).lower() or "cudnn" in str(exc).lower()):
                    self._load_model(self.model_name, "cpu", "int8")
                    segments, info = self._model.transcribe(
                        audio_f32,
                        language=language or settings.whisper_language,
                        beam_size=self.beam_size,
                        vad_filter=False,
                        condition_on_previous_text=False,
                    )
                    seg_list = list(segments)
                else:
                    self.status = "error"
                    raise
            finally:
                if self.is_ready:
                    self.status = "ready"

            texts: list[str] = []
            probs: list[float] = []
            for seg in seg_list:
                t = seg.text.strip()
                if t:
                    texts.append(t)
                    probs.append(float(np.exp(seg.avg_logprob)) if hasattr(seg, "avg_logprob") else 0.9)

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        self.processing_count += 1
        self.last_processing_ms = elapsed_ms
        joined = " ".join(texts).strip()
        avg_conf = round(sum(probs) / len(probs), 3) if probs else 0.0
        return TranscriptionResult(
            text=joined,
            confidence=min(1.0, max(0.0, avg_conf)),
            processing_time_ms=elapsed_ms,
            language=getattr(info, "language", language or "en"),
        )


whisper_service = FasterWhisperService()
