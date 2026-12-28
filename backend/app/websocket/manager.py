from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger("speechsync.ws.manager")


class RoomConnectionManager:
    """Manages active WebSocket connections for meeting rooms and system monitoring."""

    def __init__(self) -> None:
        self._rooms: dict[str, set[WebSocket]] = defaultdict(set)
        self._monitoring: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, meeting_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._rooms[meeting_id].add(websocket)
        logger.info("WS client connected to room %s (total=%d)", meeting_id, len(self._rooms[meeting_id]))

    async def disconnect(self, meeting_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            self._rooms[meeting_id].discard(websocket)
            if not self._rooms[meeting_id]:
                self._rooms.pop(meeting_id, None)

    async def connect_monitoring(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._monitoring.add(websocket)

    async def disconnect_monitoring(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._monitoring.discard(websocket)

    def active_ws_count(self) -> int:
        return sum(len(clients) for clients in self._rooms.values()) + len(self._monitoring)

    async def broadcast(self, meeting_id: str, event: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._rooms.get(meeting_id, ()))
        if not targets:
            return
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(event)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._rooms[meeting_id].discard(ws)

    async def broadcast_monitoring(self, event: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._monitoring)
        if not targets:
            return
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(event)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._monitoring.discard(ws)


ws_manager = RoomConnectionManager()
