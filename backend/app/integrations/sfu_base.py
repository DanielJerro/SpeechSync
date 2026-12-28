from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Optional


@dataclass
class SFUProbeResult:
    connected: bool
    provider: str
    url: str
    group: Optional[str] = None
    endpoint: Optional[str] = None
    client_count: Optional[int] = None
    error: Optional[str] = None


class SFUAdapterBase(ABC):
    """
    Provider-independent Selective Forwarding Unit (SFU) interface.
    Allows SpeechSync AI to evaluate Galène SFU today and swap/compare
    alternative SFUs (e.g., LiveKit) without changing meeting or STT logic.
    """

    provider_name: str = "abstract-sfu"

    @abstractmethod
    async def probe(self, group_name: Optional[str] = None) -> SFUProbeResult:
        """Check SFU server reachability and optional room/group status."""

    @abstractmethod
    def provision_room(
        self,
        room_id: str,
        description: str,
        max_participants: int,
        room_password: Optional[str] = None,
    ) -> str:
        """Provision room configuration on the SFU."""

    @abstractmethod
    async def start_audio_ingestion(
        self,
        meeting_id: str,
        room_id: str,
        language: str,
    ) -> dict[str, Any]:
        """Connect headless audio subscriber to receive per-participant tracks."""

    @abstractmethod
    async def stop_audio_ingestion(self, meeting_id: str) -> dict[str, Any]:
        """Disconnect headless audio subscriber for a meeting."""

    @abstractmethod
    def active_sessions(self) -> list[dict[str, Any]]:
        """Return status snapshots for active SFU audio ingestion sessions."""
