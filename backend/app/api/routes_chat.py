from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from ..core.database import db
from ..schemas.schemas import AssistantQueryRequest, ChatMessageCreate
from ..services.assistant_service import answer_meeting_question
from ..websocket.manager import ws_manager

router = APIRouter(tags=["chat", "assistant"])


@router.post("/api/chat")
async def ai_assistant_query(body: AssistantQueryRequest) -> dict[str, Any]:
    try:
        return await answer_meeting_question(body.meeting_id, body.prompt)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/api/meetings/{meeting_id}/chat")
async def list_meeting_chat(meeting_id: str) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    return {"messages": db.list_chat_messages(meeting_id)}


@router.post("/api/meetings/{meeting_id}/chat", status_code=201)
async def send_meeting_chat(meeting_id: str, body: ChatMessageCreate) -> dict[str, Any]:
    meeting = db.get_meeting(meeting_id)
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    saved = db.insert_chat_message(
        meeting_id=meeting_id,
        sender_id=body.sender_id,
        sender_name=body.sender_name,
        sender_avatar=body.sender_avatar,
        message=body.message.strip(),
    )
    await ws_manager.broadcast(meeting_id, {"type": "chat.message", "data": saved})
    return {"message": saved}
