from __future__ import annotations

import json
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from ..core.database import db
from ..schemas.schemas import TranscriptEventIn
from .routes_ws import handle_transcript_event

router = APIRouter(tags=["transcription"])


def _fmt_srt_time(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    h = ms_total // 3_600_000
    m = (ms_total % 3_600_000) // 60_000
    s = (ms_total % 60_000) // 1000
    ms = ms_total % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


@router.get("/api/transcription")
async def list_recent_transcriptions(
    meeting_id: Optional[str] = None,
    search: Optional[str] = None,
    speaker: Optional[str] = None,
    final_only: bool = False,
    limit: int = 200,
) -> dict[str, Any]:
    items = db.list_transcript_segments(
        meeting_id=meeting_id,
        final_only=final_only,
        search=search,
        speaker=speaker,
        limit=limit,
    )
    return {"segments": items}


@router.get("/api/transcription/history")
async def transcription_history(
    search: Optional[str] = None,
    limit: int = 100,
) -> dict[str, Any]:
    meetings = db.list_meetings()
    if search:
        q = search.lower()
        meetings = [m for m in meetings if q in m["title"].lower() or q in m["id"].lower() or q in m["host_name"].lower()]
    segments = db.list_transcript_segments(final_only=True, search=search, limit=limit)
    return {"meetings": meetings, "segments": segments}


@router.post("/api/transcription", status_code=201)
async def ingest_transcript(body: TranscriptEventIn) -> dict[str, Any]:
    saved = await handle_transcript_event(body.model_dump())
    return {"segment": saved}


@router.get("/api/meetings/{meeting_id}/transcripts")
async def get_meeting_transcripts(
    meeting_id: str,
    final_only: bool = False,
    search: Optional[str] = None,
    speaker: Optional[str] = None,
) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    items = db.list_transcript_segments(
        meeting_id=meeting_id, final_only=final_only, search=search, speaker=speaker, limit=500
    )
    return {"meeting_id": meeting_id, "transcripts": items}


@router.get("/api/meetings/{meeting_id}/transcripts/export")
async def export_meeting_transcripts(
    meeting_id: str,
    format: str = Query(default="txt", pattern="^(txt|json|srt)$"),
) -> Response:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    items = db.list_transcript_segments(meeting_id=meeting_id, final_only=True, limit=2000)

    if format == "json":
        content = json.dumps({"meeting": meeting, "transcripts": items}, indent=2)
        return Response(
            content=content,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{meeting_id}-transcript.json"'},
        )
    if format == "srt":
        blocks = []
        for idx, seg in enumerate(items, start=1):
            blocks.append(
                f"{idx}\n{_fmt_srt_time(seg['start_ts'])} --> {_fmt_srt_time(max(seg['end_ts'], seg['start_ts'] + 0.5))}\n"
                f"[{seg['speaker_name']}] {seg['text']}\n"
            )
        return Response(
            content="\n".join(blocks),
            media_type="application/x-subrip",
            headers={"Content-Disposition": f'attachment; filename="{meeting_id}-transcript.srt"'},
        )
    lines = [
        f"SpeechSync AI Transcript — {meeting['title']} ({meeting_id})",
        f"Host: {meeting['host_name']} | Mode: {meeting['mode']} | Language: {meeting['language']}",
        "-" * 64,
    ]
    for seg in items:
        lines.append(f"[{seg['start_ts']:06.2f}s] {seg['speaker_name']}: {seg['text']}")
    return Response(
        content="\n".join(lines),
        media_type="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{meeting_id}-transcript.txt"'},
    )
