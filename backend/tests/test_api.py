from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_and_system_status_honest() -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["database"]["connected"] is True
    assert "connected" in data["galene"]
    assert "host" in data

    sys_res = client.get("/api/system/status")
    assert sys_res.status_code == 200
    sdata = sys_res.json()
    assert "faster_whisper" in sdata
    assert "webrtc" in sdata
    assert "logs" in sdata


def test_meeting_lifecycle_and_10_participant_cap() -> None:
    create_res = client.post(
        "/api/meetings",
        json={
            "title": "Architecture Review",
            "description": "10 participant audio stress evaluation",
            "host_name": "Daniel",
            "max_participants": 5,
            "language": "en",
            "privacy": "public",
            "mode": "live",
        },
    )
    assert create_res.status_code == 201
    mid = create_res.json()["meeting"]["id"]

    # Join 5 participants
    pids = []
    for i in range(5):
        jres = client.post(f"/api/meetings/{mid}/join", json={"participant_name": f"User-{i+1}"})
        assert jres.status_code == 200
        pids.append(jres.json()["participant"]["id"])

    # 6th should fail capacity (409)
    over = client.post(f"/api/meetings/{mid}/join", json={"participant_name": "User-6"})
    assert over.status_code == 409

    # Stop & delete
    stop_res = client.post(f"/api/meetings/{mid}/stop")
    assert stop_res.status_code == 200
    assert stop_res.json()["meeting"]["status"] == "ended"

    del_res = client.delete(f"/api/meetings/{mid}")
    assert del_res.status_code == 200


def test_auth_login_and_me() -> None:
    login_res = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "speechsync-admin"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["user"]["role"] == "admin"
