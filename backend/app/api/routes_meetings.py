from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, HTTPException

from ..core.config import settings
from ..core.database import db
from ..integrations.galene_adapter import galene_adapter
from ..integrations.participant_manager import participant_manager
from ..schemas.schemas import (
    MeetingCreateRequest,
    MeetingJoinRequest,
    MeetingLeaveRequest,
    ParticipantStatusUpdate,
)
from ..services.demo_service import demo_runner
from ..websocket.manager import ws_manager
from .routes_ws import handle_metric_event, handle_transcript_event

router = APIRouter(prefix="/api/meetings", tags=["meetings"])


@router.post("", status_code=201)
async def create_meeting(body: MeetingCreateRequest) -> dict[str, Any]:
    meeting = db.create_meeting(
        title=body.title,
        description=body.description,
        host_name=body.host_name,
        max_participants=body.max_participants,
        language=body.language,
        privacy=body.privacy,
        mode=body.mode,
        invited_emails=body.invited_emails,
        recording_consent=body.recording_consent,
    )
    galene_adapter.provision_room(
        room_id=meeting["galene_group"],
        description=meeting["title"],
        max_participants=meeting["max_participants"],
        room_password=body.room_password,
        privacy=body.privacy,
    )
    probe = await galene_adapter.probe(meeting["galene_group"])
    db.add_log("INFO", "meetings", f"Created meeting {meeting['id']} ({body.mode} mode)")
    return {
        "meeting": meeting,
        "galene": {
            "connected": probe.connected,
            "url": probe.url,
            "group": probe.group,
            "endpoint": probe.endpoint,
            "client_count": probe.client_count,
            "error": probe.error,
        },
    }


@router.get("")
async def list_meetings(status: Optional[str] = None) -> dict[str, Any]:
    return {"meetings": db.list_meetings(status=status)}


@router.get("/participants/all")
async def list_all_participants(limit: int = 100) -> dict[str, Any]:
    return {"participants": db.list_all_participants(limit=limit)}


@router.get("/galene/status/{group_name}")
async def galene_group_status_proxy(group_name: str) -> dict[str, Any]:
    probe = await galene_adapter.probe(group_name)
    if not probe.connected or not probe.endpoint:
        raise HTTPException(
            status_code=503,
            detail=probe.error or f"Galène group '{group_name}' unavailable",
        )
    endpoint = str(probe.endpoint)
    public_ws = settings.galene_public_url.replace("https://", "wss://").replace("http://", "ws://")
    if endpoint.startswith("/"):
        endpoint = f"{public_ws}{endpoint}"
    elif settings.galene_url != settings.galene_public_url:
        internal_ws = settings.galene_url.replace("https://", "wss://").replace("http://", "ws://")
        endpoint = endpoint.replace(internal_ws, public_ws, 1)
    return {
        "name": probe.group,
        "endpoint": endpoint,
        "clientCount": probe.client_count or 0,
    }


@router.get("/{meeting_id}")
async def get_meeting(meeting_id: str) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    probe = await galene_adapter.probe(meeting["galene_group"])
    return {
        "meeting": meeting,
        "galene": {
            "connected": probe.connected,
            "url": probe.url,
            "group": probe.group,
            "endpoint": probe.endpoint,
            "client_count": probe.client_count,
            "error": probe.error,
        },
    }


@router.get("/{meeting_id}/participants")
async def get_meeting_participants(meeting_id: str) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    return {"meeting_id": meeting_id, "participants": meeting["participants"]}


@router.post("/{meeting_id}/join")
async def join_meeting(meeting_id: str, body: MeetingJoinRequest) -> dict[str, Any]:
    try:
        participant, meeting = await participant_manager.join(
            meeting_id=meeting_id,
            participant_name=body.participant_name,
            client_id=body.client_id,
            role=body.role,
        )
    except OverflowError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    probe = await galene_adapter.probe(meeting["galene_group"])
    return {
        "participant": participant,
        "meeting": meeting,
        "galene": {"connected": probe.connected, "url": probe.url, "error": probe.error},
    }


@router.post("/{meeting_id}/leave")
async def leave_meeting(meeting_id: str, body: MeetingLeaveRequest) -> dict[str, Any]:
    res = await participant_manager.leave(meeting_id, body.participant_id)
    if not res:
        raise HTTPException(status_code=404, detail="Participant not found")
    participant, meeting = res
    return {"participant": participant, "meeting": meeting}


@router.patch("/{meeting_id}/participants/{participant_id}")
async def update_participant(
    meeting_id: str, participant_id: str, body: ParticipantStatusUpdate
) -> dict[str, Any]:
    res = await participant_manager.update_status(
        meeting_id,
        participant_id,
        connection_status=body.connection_status,
        connection_quality=body.connection_quality,
        is_muted=body.is_muted,
        audio_level=body.audio_level,
        is_speaking=body.is_speaking,
    )
    if not res:
        raise HTTPException(status_code=404, detail="Participant not found")
    participant, meeting = res
    return {"participant": participant, "meeting": meeting}


@router.post("/{meeting_id}/start")
async def start_meeting(meeting_id: str) -> dict[str, Any]:
    meeting = db.set_meeting_flags(meeting_id, status="active")
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    await ws_manager.broadcast(meeting_id, {"type": "meeting.updated", "data": meeting})
    return {"meeting": meeting}


@router.post("/{meeting_id}/stop")
@router.post("/{meeting_id}/end")
async def stop_meeting(meeting_id: str) -> dict[str, Any]:
    await demo_runner.stop(meeting_id)
    await galene_adapter.stop_audio_ingestion(meeting_id)
    meeting = db.set_meeting_flags(
        meeting_id, status="ended", stt_active=False, demo_mode=False, recording_active=False
    )
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    await ws_manager.broadcast(meeting_id, {"type": "meeting.ended", "data": meeting})
    return {"meeting": meeting}


@router.delete("/{meeting_id}")
async def delete_meeting(meeting_id: str) -> dict[str, Any]:
    await demo_runner.stop(meeting_id)
    await galene_adapter.stop_audio_ingestion(meeting_id)
    if not db.delete_meeting(meeting_id):
        raise HTTPException(status_code=404, detail="Meeting not found")
    return {"deleted": True, "meeting_id": meeting_id}


@router.post("/{meeting_id}/recording/start")
async def start_recording(meeting_id: str) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    if settings.require_recording_consent and not meeting["recording_consent"]:
        raise HTTPException(status_code=403, detail="Recording consent was not granted for this meeting.")
    updated = db.set_meeting_flags(meeting_id, recording_active=True)
    await ws_manager.broadcast(meeting_id, {"type": "meeting.updated", "data": updated})
    return {"recording_active": True, "meeting": updated}


@router.post("/{meeting_id}/recording/stop")
async def stop_recording(meeting_id: str) -> dict[str, Any]:
    updated = db.set_meeting_flags(meeting_id, recording_active=False)
    if not updated:
        raise HTTPException(status_code=404, detail="Meeting not found")
    await ws_manager.broadcast(meeting_id, {"type": "meeting.updated", "data": updated})
    return {"recording_active": False, "meeting": updated}


@router.post("/{meeting_id}/stt/start")
async def start_stt_session(meeting_id: str) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    probe = await galene_adapter.probe(meeting["galene_group"])
    if not probe.connected:
        raise HTTPException(
            status_code=503,
            detail=probe.error or "Galène SFU is disconnected; use Demo Mode or direct microphone PCM stream.",
        )
    snap = await galene_adapter.start_audio_ingestion(
        meeting_id=meeting_id,
        room_id=meeting["galene_group"],
        language=meeting["language"],
    )
    updated = db.set_meeting_flags(meeting_id, stt_active=True)
    await ws_manager.broadcast(meeting_id, {"type": "meeting.updated", "data": updated})
    return {"status": "started", "stt": snap, "meeting": updated}


@router.post("/{meeting_id}/stt/stop")
async def stop_stt_session(meeting_id: str) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    await galene_adapter.stop_audio_ingestion(meeting_id)
    updated = db.set_meeting_flags(meeting_id, stt_active=False)
    await ws_manager.broadcast(meeting_id, {"type": "meeting.updated", "data": updated})
    return {"status": "stopped", "meeting": updated}


@router.post("/{meeting_id}/demo/start")
async def start_demo_mode(meeting_id: str) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    updated = db.set_meeting_flags(meeting_id, demo_mode=True, mode="demo")
    # Seed 5 demo participants if none active yet
    if updated and updated["active_participants"] < 2:
        for i in range(1, 6):
            try:
                await participant_manager.join(
                    meeting_id,
                    f"Participant 0{i} (Demo)",
                    client_id=f"demo-p{i}-{meeting_id}",
                    role="host" if i == 1 else "participant",
                )
            except Exception:
                pass
    await demo_runner.start(meeting_id, handle_transcript_event, handle_metric_event)
    refreshed = db.get_meeting(meeting_id)
    await ws_manager.broadcast(meeting_id, {"type": "meeting.updated", "data": refreshed})
    return {"demo_mode": True, "meeting": refreshed}


@router.post("/{meeting_id}/demo/stop")
async def stop_demo_mode(meeting_id: str) -> dict[str, Any]:
    await demo_runner.stop(meeting_id)
    updated = db.set_meeting_flags(meeting_id, demo_mode=False)
    await ws_manager.broadcast(meeting_id, {"type": "meeting.updated", "data": updated})
    return {"demo_mode": False, "meeting": updated}
