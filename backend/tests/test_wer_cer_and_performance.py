from fastapi.testclient import TestClient
from app.main import app
from app.services.wer_service import compute_wer_and_cer

client = TestClient(app)


def test_wer_and_cer_exact_math() -> None:
    # Ref: 5 words, Hyp: 1 substitution ("cat" -> "dog") => WER = 1/5 = 20%
    res = compute_wer_and_cer("the quick brown cat jumps", "the quick brown dog jumps")
    assert res.reference_words == 5
    assert res.substitutions == 1
    assert res.deletions == 0
    assert res.insertions == 0
    assert res.wer_percent == 20.0
    assert res.cer_percent > 0.0

    # Pure deletion (1/3 = 33.33%)
    res_del = compute_wer_and_cer("hello world today", "hello world")
    assert res_del.reference_words == 3
    assert res_del.deletions == 1
    assert res_del.wer_percent == 33.33

    # Pure insertion (1/2 = 50.0%)
    res_ins = compute_wer_and_cer("hello world", "hello big world")
    assert res_ins.reference_words == 2
    assert res_ins.insertions == 1
    assert res_ins.wer_percent == 50.0


def test_performance_wer_endpoint_and_export() -> None:
    wer_res = client.post(
        "/api/performance/wer",
        json={
            "reference_text": "galene forwards audio frames",
            "hypothesis_text": "galene forwards audio",
        },
    )
    assert wer_res.status_code == 200
    body = wer_res.json()
    assert body["deletions"] == 1
    assert body["wer_percent"] == 25.0

    list_res = client.get("/api/performance")
    assert list_res.status_code == 200
    assert "runs" in list_res.json()

    csv_res = client.get("/api/performance/export")
    assert csv_res.status_code == 200
    assert "participant_count" in csv_res.text
