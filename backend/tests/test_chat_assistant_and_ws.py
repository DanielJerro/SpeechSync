from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_transcript_ws_chat_and_ai_assistant() -> None:
    mres = client.post(
        "/api/meetings",
        json={"title": "Assistant Grounding Test", "host_name": "Alice", "max_participants": 8},
    )
    assert mres.status_code == 201
    mid = mres.json()["meeting"]["id"]

    with client.websocket_connect(f"/ws/meetings/{mid}") as ws:
        snap = ws.receive_json()
        assert snap["type"] == "snapshot"

        # Send participant chat over REST -> verify WS receives it
        chat_res = client.post(
            f"/api/meetings/{mid}/chat",
            json={"sender_id": "p1", "sender_name": "Alice", "message": "Hello team!"},
        )
        assert chat_res.status_code == 201
        chat_evt = ws.receive_json()
        assert chat_evt["type"] == "chat.message"
        assert chat_evt["data"]["message"] == "Hello team!"

        # Ingest transcript -> verify WS receives transcript.final
        tr_res = client.post(
            "/api/transcription",
            json={
                "meeting_id": mid,
                "segment_id": "seg-test-1",
                "speaker_id": "p2",
                "speaker_name": "Participant 02",
                "text": "We decided to benchmark ten participants with tiny.en.",
                "is_final": True,
                "start_ts": 1.2,
                "end_ts": 4.5,
                "confidence": 0.95,
            },
        )
        assert tr_res.status_code == 201
        tr_evt = ws.receive_json()
        assert tr_evt["type"] == "transcript.final"

    # Query AI Assistant -> must reference Participant 02's actual statement
    ai_res = client.post(
        "/api/chat",
        json={"meeting_id": mid, "prompt": "What did Participant 02 discuss?"},
    )
    assert ai_res.status_code == 200
    body = ai_res.json()
    assert "benchmark ten participants" in body["reply"].lower()
    assert body["segment_count"] == 1

    # Export TXT & JSON
    txt_res = client.get(f"/api/meetings/{mid}/transcripts/export?format=txt")
    assert txt_res.status_code == 200
    assert "Participant 02" in txt_res.text

    client.delete(f"/api/meetings/{mid}")
