from __future__ import annotations

import asyncio
import logging
import time
import uuid
from typing import Awaitable, Callable

logger = logging.getLogger("speechsync.demo")

DEMO_UTTERANCES = [
    ("Participant 01 (Demo)", "Good morning everyone. Let's begin today's evaluation of the Galène WebRTC SFU."),
    ("Participant 02 (Demo)", "Today we are evaluating real-time Faster-Whisper speech recognition across ten audio streams."),
    ("Participant 03 (Demo)", "We should measure end-to-end transcription latency, word error rate, and packet loss."),
    ("Participant 04 (Demo)", "Audio frames are arriving cleanly at forty-eight kilohertz and resampling down to sixteen kilohertz mono."),
    ("Participant 05 (Demo)", "Let's verify speaker attribution remains intact when multiple participants speak sequentially."),
]


class DemoSessionRunner:
    """Explicitly opt-in Demo Mode generator. Never active in Live Mode."""

    def __init__(self) -> None:
        self._tasks: dict[str, asyncio.Task[None]] = {}

    def is_running(self, meeting_id: str) -> bool:
        task = self._tasks.get(meeting_id)
        return task is not None and not task.done()

    async def start(
        self,
        meeting_id: str,
        emit_transcript: Callable[[dict], Awaitable[None]],
        emit_metric: Callable[[dict], Awaitable[None]],
    ) -> None:
        if self.is_running(meeting_id):
            return

        async def _loop() -> None:
            idx = 0
            try:
                while True:
                    speaker, full_text = DEMO_UTTERANCES[idx % len(DEMO_UTTERANCES)]
                    seg_id = f"demo-{uuid.uuid4().hex[:8]}"
                    captured_ms = int(time.time() * 1000)
                    words = full_text.split()
                    midpoint = max(3, len(words) // 2)
                    partial_text = " ".join(words[:midpoint])

                    await emit_transcript(
                        {
                            "meeting_id": meeting_id,
                            "segment_id": seg_id,
                            "speaker_id": f"demo-p{(idx % len(DEMO_UTTERANCES)) + 1}",
                            "speaker_name": speaker,
                            "text": partial_text,
                            "is_final": False,
                            "start_ts": round(idx * 4.5, 2),
                            "end_ts": round(idx * 4.5 + 1.8, 2),
                            "audio_captured_at_ms": captured_ms,
                            "transcript_displayed_at_ms": int(time.time() * 1000),
                            "processing_time_ms": 135.0,
                            "latency_ms": 340.0,
                            "confidence": 0.89,
                            "language": "en",
                            "source": "demo",
                        }
                    )
                    await asyncio.sleep(1.0)
                    now_ms = int(time.time() * 1000)
                    await emit_transcript(
                        {
                            "meeting_id": meeting_id,
                            "segment_id": seg_id,
                            "speaker_id": f"demo-p{(idx % len(DEMO_UTTERANCES)) + 1}",
                            "speaker_name": speaker,
                            "text": full_text,
                            "is_final": True,
                            "start_ts": round(idx * 4.5, 2),
                            "end_ts": round(idx * 4.5 + 3.9, 2),
                            "audio_captured_at_ms": captured_ms,
                            "transcript_displayed_at_ms": now_ms,
                            "processing_time_ms": 215.0,
                            "latency_ms": float(now_ms - captured_ms),
                            "confidence": 0.96,
                            "language": "en",
                            "source": "demo",
                        }
                    )
                    await emit_metric(
                        {
                            "meeting_id": meeting_id,
                            "connected_participants": 5,
                            "audio_streaming_active": True,
                            "avg_latency_ms": 410.0,
                            "processing_time_ms": 215.0,
                            "wer_percent": 4.2,
                            "packet_loss_percent": 0.08,
                            "jitter_ms": 3.4,
                            "bitrate_kbps": 48.0,
                            "source": "demo",
                        }
                    )
                    idx += 1
                    await asyncio.sleep(2.8)
            except asyncio.CancelledError:
                logger.info("Stopped demo runner for meeting %s", meeting_id)

        self._tasks[meeting_id] = asyncio.create_task(_loop())

    async def stop(self, meeting_id: str) -> None:
        task = self._tasks.pop(meeting_id, None)
        if task and not task.done():
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


demo_runner = DemoSessionRunner()
