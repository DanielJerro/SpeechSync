from __future__ import annotations

import csv
import io
from typing import Any

from fastapi import APIRouter
from fastapi.responses import Response

from ..core.database import db
from ..schemas.schemas import PerformanceTestRunRequest, WerEvalRequest
from ..services.performance_service import performance_runner
from ..services.wer_service import compute_wer_and_cer

router = APIRouter(prefix="/api/performance", tags=["performance"])


@router.get("")
async def list_performance() -> dict[str, Any]:
    runs = db.list_performance_tests(limit=100)
    active = performance_runner.get_active()
    # Aggregate comparison by participant_count & test_mode
    buckets: dict[tuple[int, str], list[dict[str, Any]]] = {}
    for r in runs:
        buckets.setdefault((r["participant_count"], r["test_mode"]), []).append(r)

    comparison = []
    for (pcount, mode), items in sorted(buckets.items()):
        wers = [i["wer_percent"] for i in items if i["wer_percent"] is not None]
        cers = [i["cer_percent"] for i in items if i["cer_percent"] is not None]
        gpus = [i["gpu_percent"] for i in items if i["gpu_percent"] is not None]
        comparison.append(
            {
                "participant_count": pcount,
                "test_mode": mode,
                "run_count": len(items),
                "avg_latency_ms": round(sum(i["avg_latency_ms"] for i in items) / len(items), 1),
                "p95_latency_ms": round(sum(i["p95_latency_ms"] for i in items) / len(items), 1),
                "avg_wer_percent": round(sum(wers) / len(wers), 2) if wers else None,
                "avg_cer_percent": round(sum(cers) / len(cers), 2) if cers else None,
                "avg_cpu_percent": round(sum(i["cpu_percent"] for i in items) / len(items), 1),
                "avg_gpu_percent": round(sum(gpus) / len(gpus), 1) if gpus else None,
                "avg_ram_mb": round(sum(i["ram_mb"] for i in items) / len(items), 1),
                "avg_packet_loss_percent": round(sum(i["packet_loss_percent"] for i in items) / len(items), 2),
                "avg_jitter_ms": round(sum(i["jitter_ms"] for i in items) / len(items), 2),
            }
        )

    # Model accuracy comparison
    model_buckets: dict[str, list[dict[str, Any]]] = {}
    for r in runs:
        model_buckets.setdefault(r["whisper_model"], []).append(r)
    by_model = []
    for mname, items in model_buckets.items():
        wers = [i["wer_percent"] for i in items if i["wer_percent"] is not None]
        by_model.append(
            {
                "whisper_model": mname,
                "runs": len(items),
                "avg_latency_ms": round(sum(i["avg_latency_ms"] for i in items) / len(items), 1),
                "avg_accuracy_percent": round(100.0 - (sum(wers) / len(wers)), 2) if wers else None,
            }
        )

    return {
        "runs": runs,
        "active": active,
        "comparison": comparison,
        "by_model": by_model,
    }


@router.post("/run", status_code=202)
async def run_performance_test(body: PerformanceTestRunRequest) -> dict[str, Any]:
    state = await performance_runner.start_test(body)
    return {"started": True, "run": state}


@router.post("/stop/{run_id}")
async def stop_performance_test(run_id: str) -> dict[str, Any]:
    stopped = await performance_runner.stop_test(run_id)
    return {"stopped": stopped, "run_id": run_id}


@router.post("/wer")
async def evaluate_wer_cer(body: WerEvalRequest) -> dict[str, Any]:
    res = compute_wer_and_cer(body.reference_text, body.hypothesis_text)
    return {
        "substitutions": res.substitutions,
        "deletions": res.deletions,
        "insertions": res.insertions,
        "reference_words": res.reference_words,
        "wer_percent": res.wer_percent,
        "cer_percent": res.cer_percent,
    }


@router.get("/export")
async def export_performance_csv() -> Response:
    runs = db.list_performance_tests(limit=500)
    buf = io.StringIO()
    cols = [
        "id",
        "test_name",
        "test_mode",
        "whisper_model",
        "compute_device",
        "participant_count",
        "avg_latency_ms",
        "partial_latency_ms",
        "p95_latency_ms",
        "wer_percent",
        "cer_percent",
        "cpu_percent",
        "gpu_percent",
        "ram_mb",
        "bandwidth_kbps",
        "packet_loss_percent",
        "jitter_ms",
        "duration_seconds",
        "created_at",
    ]
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(runs)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="speechsync-performance-results.csv"'},
    )
