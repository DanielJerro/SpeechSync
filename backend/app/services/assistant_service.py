from __future__ import annotations

import logging
import re
from typing import Any

import httpx

from ..core.config import settings
from ..core.database import db

logger = logging.getLogger("speechsync.assistant")


def _format_ts(seconds: float) -> str:
    s = max(0, int(seconds))
    return f"{s // 60:02d}:{s % 60:02d}"


def _local_transcript_fallback(prompt: str, segments: list[dict[str, Any]], meeting: dict[str, Any]) -> dict[str, Any]:
    """
    Deterministic transcript-grounded assistant fallback when no external LLM key is configured.
    Never fabricates meeting content; derives answers strictly from recorded transcript segments.
    """
    if not segments:
        return {
            "reply": (
                f"No finalized transcript segments have been recorded yet for meeting '{meeting['title']}' ({meeting['id']}). "
                "Start speech transcription or enable Demo Mode in the meeting room to capture transcript context."
            ),
            "mode": "local_transcript_fallback",
            "citations": [],
            "segment_count": 0,
        }

    q = prompt.lower().strip()
    speakers = sorted({s["speaker_name"] for s in segments})

    # 1. Last 5 minutes request
    if "last 5" in q or "recent" in q:
        latest_created = max(s["created_at"] for s in segments)
        recent = [s for s in segments if (latest_created - s["created_at"]) <= 300.0]
        bullets = [f"- [{_format_ts(s['start_ts'])}] **{s['speaker_name']}**: {s['text']}" for s in recent[-10:]]
        return {
            "reply": f"**Recent Transcript Summary ({len(recent)} segments in last 5 minutes):**\n" + "\n".join(bullets),
            "mode": "local_transcript_fallback",
            "citations": [s["segment_id"] for s in recent[-10:]],
            "segment_count": len(segments),
        }

    # 2. Speaker-specific query (e.g., "What did Participant 02 discuss?" or speaker name match)
    for spk in speakers:
        if spk.lower() in q or spk.lower().replace(" (demo)", "") in q:
            spk_segs = [s for s in segments if s["speaker_name"] == spk]
            lines = [f"- [{_format_ts(s['start_ts'])}] {s['text']}" for s in spk_segs]
            return {
                "reply": f"**Contributions from {spk} ({len(spk_segs)} segments):**\n" + "\n".join(lines),
                "mode": "local_transcript_fallback",
                "citations": [s["segment_id"] for s in spk_segs],
                "segment_count": len(segments),
            }

    # 3. Action items / decisions
    if "action" in q or "decision" in q or "todo" in q or "next step" in q:
        action_kw = ("will", "should", "need to", "let's", "action", "decide", "agreed", "verify", "measure", "test")
        matches = [s for s in segments if any(kw in s["text"].lower() for kw in action_kw)]
        chosen = matches or segments[-5:]
        lines = [f"- **{s['speaker_name']}** [{_format_ts(s['start_ts'])}]: {s['text']}" for s in chosen]
        header = "**Identified Action Items & Decisions:**" if matches else "**No explicit action keywords found; showing latest statements:**"
        return {
            "reply": f"{header}\n" + "\n".join(lines),
            "mode": "local_transcript_fallback",
            "citations": [s["segment_id"] for s in chosen],
            "segment_count": len(segments),
        }

    # 4. Keyword search ("search ... for X")
    search_match = re.search(r"(?:search|find|about|for)\s+(.+)$", q)
    if ("search" in q or "find" in q) and search_match:
        terms = [t for t in re.findall(r"\w+", search_match.group(1)) if len(t) > 2 and t not in ("the", "transcript", "for", "topic")]
        hits = [s for s in segments if any(t in s["text"].lower() for t in terms)] if terms else []
        if not hits:
            return {
                "reply": f"No transcript segments matched keywords `{', '.join(terms) or prompt}`.",
                "mode": "local_transcript_fallback",
                "citations": [],
                "segment_count": len(segments),
            }
        lines = [f"- [{_format_ts(s['start_ts'])}] **{s['speaker_name']}**: {s['text']}" for s in hits[:10]]
        return {
            "reply": f"**Transcript Matches ({len(hits)} found):**\n" + "\n".join(lines),
            "mode": "local_transcript_fallback",
            "citations": [s["segment_id"] for s in hits[:10]],
            "segment_count": len(segments),
        }

    # 5. Summary / Meeting minutes / Main points
    speaker_counts = {spk: sum(1 for s in segments if s["speaker_name"] == spk) for spk in speakers}
    highlights = segments[:3] + (segments[-3:] if len(segments) > 3 else [])
    seen_ids = set()
    unique_highlights = []
    for h in highlights:
        if h["segment_id"] not in seen_ids:
            seen_ids.add(h["segment_id"])
            unique_highlights.append(h)

    lines = [
        f"**Meeting Summary — {meeting['title']}** (`{meeting['id']}`)",
        f"- **Participants Detected:** {', '.join(f'{k} ({v} turns)' for k, v in speaker_counts.items())}",
        f"- **Total Recorded Segments:** {len(segments)}",
        "",
        "**Key Discussion Points:**",
    ]
    for s in unique_highlights:
        lines.append(f"- [{_format_ts(s['start_ts'])}] **{s['speaker_name']}**: {s['text']}")

    return {
        "reply": "\n".join(lines),
        "mode": "local_transcript_fallback",
        "citations": [s["segment_id"] for s in unique_highlights],
        "segment_count": len(segments),
    }


async def answer_meeting_question(meeting_id: str, prompt: str) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise ValueError(f"Meeting '{meeting_id}' not found")
    segments = db.list_transcript_segments(meeting_id=meeting_id, final_only=True, limit=400)

    if settings.openai_api_key and segments:
        transcript_block = "\n".join(
            f"[{_format_ts(s['start_ts'])}] {s['speaker_name']}: {s['text']}" for s in segments[-120:]
        )
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"{settings.openai_base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": settings.openai_model,
                        "temperature": 0.2,
                        "messages": [
                            {
                                "role": "system",
                                "content": (
                                    "You are SpeechSync AI Meeting Assistant. Answer strictly using ONLY the provided meeting transcript. "
                                    "Do not fabricate facts or speakers not present in the transcript."
                                ),
                            },
                            {
                                "role": "user",
                                "content": f"Meeting: {meeting['title']} ({meeting_id})\n\nTranscript:\n{transcript_block}\n\nQuestion: {prompt}",
                            },
                        ],
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    content = data["choices"][0]["message"]["content"]
                    return {
                        "reply": content,
                        "mode": "llm",
                        "citations": [s["segment_id"] for s in segments[-5:]],
                        "segment_count": len(segments),
                    }
        except Exception as exc:
            logger.warning("LLM request failed, using local transcript fallback: %s", exc)

    return _local_transcript_fallback(prompt, segments, meeting)
