from __future__ import annotations

import logging
from typing import Any, Optional

from ..core.database import db
from ..websocket.manager import ws_manager

logger = logging.getLogger("speechsync.participant_manager")


class ParticipantManager:
    """
    Manages room participant lifecycle, capacity enforcement (5-10 users),
    mute states, connection quality, and real-time WebSocket broadcasts.
    """

    async def join(
        self,
        meeting_id: str,
        participant_name: str,
        client_id: Optional[str] = None,
        role: str = "participant",
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        participant = db.join_meeting(
            meeting_id=meeting_id,
            participant_name=participant_name.strip(),
            client_id=client_id,
            role=role,
        )
        meeting = db.get_meeting(meeting_id)
        if meeting:
            await ws_manager.broadcast(
                meeting_id, {"type": "participants.update", "data": meeting["participants"]}
            )
        return participant, meeting  # type: ignore[return-value]

    async def leave(self, meeting_id: str, participant_id: str) -> Optional[tuple[dict[str, Any], dict[str, Any]]]:
        updated = db.update_participant(
            meeting_id, participant_id, connection_status="disconnected", is_speaking=False, audio_level=0.0
        )
        if not updated:
            return None
        meeting = db.get_meeting(meeting_id)
        if meeting:
            await ws_manager.broadcast(
                meeting_id, {"type": "participants.update", "data": meeting["participants"]}
            )
        return updated, meeting  # type: ignore[return-value]

    async def update_status(
        self,
        meeting_id: str,
        participant_id: str,
        *,
        connection_status: Optional[str] = None,
        connection_quality: Optional[str] = None,
        is_muted: Optional[bool] = None,
        audio_level: Optional[float] = None,
        is_speaking: Optional[bool] = None,
    ) -> Optional[tuple[dict[str, Any], dict[str, Any]]]:
        updated = db.update_participant(
            meeting_id,
            participant_id,
            connection_status=connection_status,
            connection_quality=connection_quality,
            is_muted=is_muted,
            audio_level=audio_level,
            is_speaking=is_speaking,
        )
        if not updated:
            return None
        meeting = db.get_meeting(meeting_id)
        if meeting:
            await ws_manager.broadcast(
                meeting_id, {"type": "participants.update", "data": meeting["participants"]}
            )
        return updated, meeting  # type: ignore[return-value]


participant_manager = ParticipantManager()
