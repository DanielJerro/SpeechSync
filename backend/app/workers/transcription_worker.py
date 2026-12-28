from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass
from typing import Any, Optional

from ..core.config import settings
from ..core.database import db
from ..integrations.audio_stream_manager import LightweightSpeakerDiarizer, UtteranceChunk
from ..integrations.whisper_service import whisper_service
from ..websocket.manager import ws_manager

logger = logging.getLogger("speechsync.workers.transcription")


@dataclass
class TranscriptionJob:
    meeting_id: str
    chunk: UtteranceChunk
    language: str
    source: str
    use_diarization: bool = False


class TranscriptionWorkerPool:
    """
    Non-blocking asynchronous worker queue for Faster-Whisper transcription.
    Audio ingestion enqueues UtteranceChunks immediately without blocking WebRTC or WebSocket frames.
    """

    def __init__(self, max_queue_size: int = 256) -> None:
        self._queue: asyncio.Queue[TranscriptionJob] = asyncio.Queue(maxsize=max_queue_size)
        self._worker_task: Optional[asyncio.Task[None]] = None
        self._diarizers: dict[str, LightweightSpeakerDiarizer] = {}
        self.jobs_completed = 0
        self.jobs_dropped = 0

    def ensure_started(self) -> None:
        if self._worker_task is None or self._worker_task.done():
            self._worker_task = asyncio.create_task(self._run_loop())

    async def stop(self) -> None:
        if self._worker_task and not self._worker_task.done():
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass

    def enqueue(self, job: TranscriptionJob) -> bool:
        self.ensure_started()
        try:
            self._queue.put_nowait(job)
            return True
        except asyncio.QueueFull:
            self.jobs_dropped += 1
            logger.warning("Transcription queue full; dropping chunk for meeting %s", job.meeting_id)
            return False

    def status_snapshot(self) -> dict[str, Any]:
        return {
            "running": self._worker_task is not None and not self._worker_task.done(),
            "queue_depth": self._queue.qsize(),
            "jobs_completed": self.jobs_completed,
            "jobs_dropped": self.jobs_dropped,
        }

    async def _run_loop(self) -> None:
        loop = asyncio.get_running_loop()
        while True:
            job = await self._queue.get()
            try:
                if not whisper_service.is_ready:
                    continue
                res = await loop.run_in_executor(
                    None,
                    whisper_service.transcribe_pcm16,
                    job.chunk.pcm16_bytes,
                    job.language,
                )
                if not res.text:
                    continue

                speaker_name = job.chunk.speaker_name
                if job.use_diarization or settings.enable_diarization:
                    diarizer = self._diarizers.setdefault(job.meeting_id, LightweightSpeakerDiarizer())
                    speaker_name = diarizer.identify(job.chunk.pcm16_bytes)

                displayed_ms = int(time.time() * 1000)
                latency_ms = max(0.0, float(displayed_ms - job.chunk.audio_captured_at_ms))
                saved = db.upsert_transcript_segment(
                    {
                        "meeting_id": job.meeting_id,
                        "segment_id": job.chunk.segment_id,
                        "speaker_id": job.chunk.speaker_id,
                        "speaker_name": speaker_name,
                        "text": res.text,
                        "is_final": job.chunk.is_final,
                        "start_ts": job.chunk.start_ts,
                        "end_ts": job.chunk.end_ts,
                        "audio_captured_at_ms": job.chunk.audio_captured_at_ms,
                        "transcript_displayed_at_ms": displayed_ms,
                        "processing_time_ms": res.processing_time_ms,
                        "latency_ms": latency_ms,
                        "confidence": res.confidence,
                        "language": res.language,
                        "source": job.source,
                    }
                )
                event_type = "transcript.final" if saved["is_final"] else "transcript.partial"
                await ws_manager.broadcast(job.meeting_id, {"type": event_type, "data": saved})
                self.jobs_completed += 1
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.exception("Transcription worker error: %s", exc)
                db.add_log("ERROR", "stt", f"Transcription error in {job.meeting_id}", str(exc))
            finally:
                self._queue.task_done()


transcription_worker = TranscriptionWorkerPool()
