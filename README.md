# SpeechSync AI — Real-Time Multi-Participant Speech Intelligence Platform

**SpeechSync AI** is a full-stack real-time speech intelligence platform built to evaluate **Galène WebRTC SFU** for 5–10 simultaneous participant audio rooms with asynchronous **Faster-Whisper** transcription, speaker attribution, an AI meeting assistant, participant messaging, and multi-participant scalability benchmarking.

> See [docs/GALENE_SETUP.md](docs/GALENE_SETUP.md) for Galène SFU setup and [docs/API_REFERENCE.md](docs/API_REFERENCE.md) for REST & WebSocket specifications.

---

## Key Capabilities
- **11-Module Dark-First SaaS UI** (Next.js 14, React, TypeScript, Tailwind CSS, Framer Motion, Recharts, Lucide React) with collapsible sidebar and dark/light theme switcher.
- **Galène SFU + Provider-Independent Adapter** (`backend/app/integrations/sfu_base.py`, `galene_client.py`, `galene_adapter.py`, `participant_manager.py`, `audio_stream_manager.py`).
- **Asynchronous Faster-Whisper Pipeline** (`tiny`, `base`, `small`, `medium` models, CUDA with CPU `int8` fallback, 16 kHz mono resampling, WebRTC VAD + adaptive energy fallback, non-blocking AsyncIO worker queue, partial & final WebSocket updates).
- **Live Meeting Room**: 5–10 participant cards with audio activity bars, real-time animated waveform, live transcript panel (search, speaker filter, pause/resume, TXT/JSON/SRT export), grounded AI Assistant, separate Meeting Chatbox, screen sharing, recording consent, and Demo Mode.
- **Performance & Scalability Testing**: Run 5/6/8/10 participant benchmarks, compute exact WER & CER (`WER = (S+D+I)/N`), monitor CPU/RAM/GPU/packet loss/jitter, and export CSV reports.

---

## Quick Start (Local Development)

### 1. Backend API & Faster-Whisper Worker (`:8000`)
```powershell
cd speechsync-ai\backend
pip install -r requirements.txt
copy .env.example .env
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend Web App (`:3000`)
```powershell
cd speechsync-ai\frontend
npm install
copy .env.example .env.local
npm run dev
```

### 3. Galène SFU (`:8443`, Optional for Live SFU Mode)
See [docs/GALENE_SETUP.md](docs/GALENE_SETUP.md) or start the full stack with Docker Compose:
```bash
cp .env.example .env
docker compose up --build
```
If Galène is not running locally, SpeechSync AI honestly reports `Disconnected` in System Monitoring and allows **Direct Mic -> Faster-Whisper** or **Demo Mode** inside any meeting room.

---

## Verification & Tests

```powershell
# Run Backend API, WER/CER, Audio Pipeline, Faster-Whisper, and WebSocket tests
cd speechsync-ai\backend
python -m pytest -v tests

# Build Frontend Production Bundle
cd ..\frontend
npm run build
```
