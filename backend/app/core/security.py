from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from collections import defaultdict, deque
from typing import Any, Optional

from fastapi import Depends, HTTPException, Request, status

from .config import settings


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt_val = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_val.encode("utf-8"), 120_000)
    return f"{salt_val}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    if "$" not in stored_hash:
        return False
    salt_val, expected_hex = stored_hash.split("$", 1)
    candidate = hash_password(password, salt=salt_val)
    return hmac.compare_digest(candidate, f"{salt_val}${expected_hex}")


def create_access_token(payload: dict[str, Any], expires_seconds: int = 86_400) -> str:
    body = {**payload, "exp": int(time.time()) + expires_seconds}
    raw = json.dumps(body, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(settings.secret_key.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{b64}.{sig_b64}"


def decode_access_token(token: str) -> Optional[dict[str, Any]]:
    try:
        if "." not in token:
            return None
        b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            settings.secret_key.encode("utf-8"), b64.encode("ascii"), hashlib.sha256
        ).digest()
        expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
        if not hmac.compare_digest(sig_b64, expected_b64):
            return None
        padded = b64 + "=" * (-len(b64) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        return data
    except Exception:
        return None


async def get_optional_user(request: Request) -> Optional[dict[str, Any]]:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    token = auth.split(" ", 1)[1].strip()
    return decode_access_token(token)


async def require_authenticated_user(
    user: Optional[dict[str, Any]] = Depends(get_optional_user),
) -> dict[str, Any]:
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return user


class SlidingWindowRateLimiter:
    """Lightweight per-IP request rate limiter."""

    def __init__(self, max_requests_per_minute: int = 600) -> None:
        self.limit = max_requests_per_minute
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, client_key: str) -> bool:
        now = time.time()
        window = self._hits[client_key]
        while window and now - window[0] > 60.0:
            window.popleft()
        if len(window) >= self.limit:
            return False
        window.append(now)
        return True


rate_limiter = SlidingWindowRateLimiter(settings.rate_limit_rpm)
