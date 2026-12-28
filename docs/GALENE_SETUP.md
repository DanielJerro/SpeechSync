# Galène SFU Setup Guide for SpeechSync AI

SpeechSync AI uses **Galène** (`jech/galene`) as its primary WebRTC Selective Forwarding Unit (SFU) to support 5–10 simultaneous audio participants with per-track speaker isolation.

## Protocol Summary (Verified Against `galene-protocol.md`)
1. **Group Discovery**: `GET {GALENE_URL}/group/{room}/.status` returns `{ name, endpoint, authServer, locked, clientCount }`.
2. **WebSocket Signaling**: Connect to `endpoint`, send `{"type": "handshake", "version": ["2"], "id": clientId}`, then `{"type": "join", "kind": "join", "group": room, "username": name, "password": password}`.
3. **Explicit Downstream Subscription**: Send `{"type": "request", "request": {"": ["audio"]}}` so Galène forwards individual remote audio streams tagged with `source` (user ID) and `username`.
4. **Upstream Audio Publishing**: Browser or `aiortc` sends `offer` -> receives `answer` and trickle `ice` candidates.

## Option 1: Docker Compose (Recommended)
```bash
cp .env.example .env
docker compose up --build
```
Docker builds Galène directly from `jech/galene` and mounts `galene/config` and `galene/groups`.

## Option 2: Native Local Build (Windows / macOS / Linux)
1. Install Go 1.21+ (`https://go.dev/dl/`).
2. Clone and build Galène:
   ```bash
   git clone https://github.com/jech/galene.git
   cd galene
   CGO_ENABLED=0 go build -ldflags="-s -w"
   ```
3. Run Galène pointing at SpeechSync AI's configuration:
   ```bash
   ./galene -insecure -http=:8443 -data ../speechsync-ai/galene/config -groups ../speechsync-ai/galene/groups -recordings ../speechsync-ai/galene/recordings
   ```
4. Verify in SpeechSync AI's **System Monitoring** (`/monitoring`) page — the Galène SFU indicator will turn green (`Connected`).

## Disconnected / Adapter Mode
If Galène is not running locally, SpeechSync AI honestly reports `Disconnected` on `/monitoring` and in meeting headers, and never fabricates live SFU connections. You can use **Demo Mode** inside Create Meeting or Live Meeting Room to evaluate the full UI, transcription, AI assistant, and analytics pipeline without Galène.
