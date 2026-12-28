from __future__ import annotations

import csv
import io
from typing import Any, Optional

from fastapi import APIRouter, Query
from fastapi.responses import Response

from ..core.database import db
from ..schemas.schemas import MetricSampleIn
from ..services.metrics_collector import collect_host_metrics
from .routes_ws import handle_metric_event

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.post("/metrics", status_code=201)
async def ingest_metric(body: MetricSampleIn) -> dict[str, Any]:
    saved = await handle_metric_event(body.model_dump())
    return {"metric": saved}


@router.get("")
async def analytics_overview(meeting_id: Optional[str] = None) -> dict[str, Any]:
    overview = db.dashboard_overview_stats()
    series = db.list_metrics(meeting_id=meeting_id, limit=120)
    host = collect_host_metrics()
    meetings = db.list_meetings()
    perf = db.list_performance_tests(limit=50)

    lat_values = [m["avg_latency_ms"] for m in series if m["avg_latency_ms"] is not None]
    if lat_values:
        sorted_lat = sorted(lat_values)
        avg_lat = round(sum(sorted_lat) / len(sorted_lat), 1)
        p95_lat = round(sorted_lat[min(len(sorted_lat) - 1, int(0.95 * len(sorted_lat)))], 1)
    else:
        avg_lat = overview["avg_end_to_end_latency_ms"]
        p95_lat = None

    loss_vals = [m["packet_loss_percent"] for m in series if m["packet_loss_percent"] is not None]
    jitter_vals = [m["jitter_ms"] for m in series if m["jitter_ms"] is not None]

    return {
        "kpis": {
            **overview,
            "avg_latency_ms": avg_lat,
            "p95_latency_ms": p95_lat,
            "cpu_percent": host["cpu_percent"],
            "ram_percent": host["ram_percent"],
            "ram_mb": host["ram_mb"],
            "gpu_percent": host["gpu_percent"],
            "gpu_info": host["gpu"],
            "packet_loss_percent": round(loss_vals[-1], 2) if loss_vals else None,
            "jitter_ms": round(jitter_vals[-1], 2) if jitter_vals else None,
        },
        "series": series,
        "recent_meetings": meetings[:10],
        "performance_runs": perf,
    }


@router.get("/export")
async def export_csv(
    dataset: str = Query(default="meetings", pattern="^(meetings|transcripts|metrics|performance)$"),
) -> Response:
    buf = io.StringIO()
    if dataset == "meetings":
        rows = db.list_meetings()
        cols = ["id", "title", "host_name", "mode", "status", "max_participants", "active_participants", "transcript_count", "duration_seconds", "created_at"]
    elif dataset == "transcripts":
        rows = db.list_transcript_segments(final_only=True, limit=5000)
        cols = ["id", "meeting_id", "speaker_name", "text", "start_ts", "end_ts", "processing_time_ms", "latency_ms", "confidence", "source", "created_at"]
    elif dataset == "metrics":
        rows = db.list_metrics(limit=5000)
        cols = ["id", "meeting_id", "timestamp", "connected_participants", "avg_latency_ms", "cpu_percent", "gpu_percent", "ram_mb", "packet_loss_percent", "jitter_ms", "bitrate_kbps", "source"]
    else:
        rows = db.list_performance_tests(limit=1000)
        cols = ["id", "test_name", "test_mode", "whisper_model", "participant_count", "avg_latency_ms", "p95_latency_ms", "wer_percent", "cer_percent", "cpu_percent", "gpu_percent", "ram_mb", "created_at"]

    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="speechsync-{dataset}.csv"'},
    )
