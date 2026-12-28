# SpeechSync AI — API Reference

Base URL: `http://127.0.0.1:8000`

## Health & System
- `GET /api/health` — Backend, DB, Redis, Galène SFU, Faster-Whisper, and host CPU/RAM/GPU telemetry.
- `GET /api/system/status` — Detailed status for Galène, WebRTC streams, WebSockets, Faster-Whisper, worker queue, DB, Redis, and logs.
- `GET /api/system/logs?limit=100&level=ERROR` — Query `system_logs`.
- `GET /api/system/settings` & `POST /api/system/settings` — Read/update Whisper model, device, beam size, VAD, chunk duration, Galène URL, and retention settings.

## Authentication
- `POST /api/auth/register` — Register host user `{ username, email, full_name, password }`.
- `POST /api/auth/login` — Authenticate `{ username, password }` -> returns bearer `access_token`.
- `GET /api/auth/me` — Verify token and return user profile.

## Meetings & Participants
- `POST /api/meetings` — Create room `{ title, description, host_name, max_participants (2..10), language, privacy, mode, invited_emails, recording_consent }`.
- `GET /api/meetings` — List all meetings.
- `GET /api/meetings/{id}` — Get meeting details + Galène probe.
- `GET /api/meetings/{id}/participants` — List participants in meeting.
- `POST /api/meetings/{id}/join` — Join room (enforces `max_participants`).
- `POST /api/meetings/{id}/leave` — Leave room.
- `POST /api/meetings/{id}/start` & `POST /api/meetings/{id}/stop` — Start/stop meeting.
- `POST /api/meetings/{id}/stt/start` & `POST /api/meetings/{id}/stt/stop` — Attach/detach Galène `aiortc` Faster-Whisper subscriber.
- `POST /api/meetings/{id}/demo/start` & `POST /api/meetings/{id}/demo/stop` — Toggle isolated Demo Mode.
- `POST /api/meetings/{id}/recording/start` & `POST /api/meetings/{id}/recording/stop` — Toggle recording (requires consent when enforced).

## Transcription, AI Assistant & Chat
- `GET /api/transcription` & `GET /api/transcription/history` — Query & search transcript segments.
- `POST /api/transcription` — Ingest transcript segment `{ meeting_id, segment_id, speaker_id, speaker_name, text, is_final, ... }`.
- `GET /api/meetings/{id}/transcripts/export?format=txt|json|srt` — Download formatted transcript.
- `POST /api/chat` — Query AI Meeting Assistant `{ meeting_id, prompt }` (uses actual meeting transcript context; local fallback when `OPENAI_API_KEY` is unset).
- `GET /api/meetings/{id}/chat` & `POST /api/meetings/{id}/chat` — Participant meeting chat messages.

## Performance Testing & Analytics
- `GET /api/performance` — List benchmark runs, per-count comparisons, and per-model accuracy stats.
- `POST /api/performance/run` — Start multi-stream scalability test (5/6/8/10 participants).
- `POST /api/performance/stop/{run_id}` — Stop active benchmark run.
- `POST /api/performance/wer` — Compute exact WER & CER against ground truth.
- `GET /api/performance/export` — Download CSV performance report.
- `GET /api/analytics` & `POST /api/analytics/metrics` & `GET /api/analytics/export?dataset=...` — Overview KPIs, time-series telemetry, and CSV export.

## WebSockets
- `WS /ws/meetings/{id}` — Real-time room updates (`snapshot`, `transcript.partial`, `transcript.final`, `participants.update`, `chat.message`, `audio.activity`, `metrics.update`).
- `WS /ws/pcm/{id}` — Direct 16 kHz / arbitrary-rate PCM16 binary audio stream into Faster-Whisper.
- `WS /ws/stt/ingest/{id}` — External STT worker ingestion socket.
- `WS /ws/monitoring` — Live system monitoring ticks.
