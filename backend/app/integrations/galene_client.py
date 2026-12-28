from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Optional

import httpx

from ..core.config import settings
from .sfu_base import SFUProbeResult

logger = logging.getLogger("speechsync.galene_client")


class GaleneClient:
    """
    Low-level Galène HTTP/group provisioning and .status discovery client
    compliant with Galène's documented HTTP + WebSocket signaling protocol.
    """

    def __init__(self, base_url: Optional[str] = None, groups_dir: Optional[Path] = None) -> None:
        self.base_url = (base_url or settings.galene_url).rstrip("/")
        self.groups_dir = groups_dir or settings.galene_groups_dir

    def provision_group_file(
        self,
        group_name: str,
        description: str,
        max_participants: int,
        room_password: Optional[str] = None,
        privacy: str = "public",
    ) -> Path:
        self.groups_dir.mkdir(parents=True, exist_ok=True)
        group_file = self.groups_dir / f"{group_name}.json"
        payload: dict[str, Any] = {
            "description": description,
            "public": privacy == "public",
            "max-clients": max(12, max_participants + 2),
            "allow-recording": True,
            "codecs": ["opus"],
            "users": {
                "speechsync-admin": {
                    "password": {"type": "plain", "key": "admin-secret"},
                    "permissions": "op",
                },
                settings.galene_stt_username: {
                    "password": {"type": "plain", "key": settings.galene_stt_password},
                    "permissions": "present",
                },
            },
        }
        if room_password:
            payload["users"]["participant"] = {
                "password": {"type": "plain", "key": room_password},
                "permissions": "present",
            }
        elif privacy == "public":
            payload["wildcard-user"] = {
                "password": {"type": "wildcard"},
                "permissions": "present",
            }
        group_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        logger.info("Provisioned Galène group config at %s", group_file)
        return group_file

    async def probe_status(self, group_name: Optional[str] = None) -> SFUProbeResult:
        target_group = group_name or "speechsync-default"
        url = f"{self.base_url}/group/{target_group}/.status"
        try:
            async with httpx.AsyncClient(timeout=2.0, verify=False) as client:
                resp = await client.get(url)
                if resp.status_code == 200:
                    data = resp.json()
                    return SFUProbeResult(
                        connected=True,
                        provider="galene",
                        url=self.base_url,
                        group=target_group,
                        endpoint=data.get("endpoint"),
                        client_count=data.get("clientCount"),
                    )
                if resp.status_code == 404:
                    root_resp = await client.get(f"{self.base_url}/")
                    return SFUProbeResult(
                        connected=root_resp.status_code < 500,
                        provider="galene",
                        url=self.base_url,
                        group=target_group,
                        error=f"Galène reachable, but group '{target_group}' returned HTTP 404",
                    )
                return SFUProbeResult(
                    connected=False,
                    provider="galene",
                    url=self.base_url,
                    group=target_group,
                    error=f"Galène returned HTTP {resp.status_code}",
                )
        except Exception as exc:
            return SFUProbeResult(
                connected=False,
                provider="galene",
                url=self.base_url,
                group=target_group,
                error=f"Galène unreachable at {self.base_url}: {exc}",
            )


galene_client = GaleneClient()
