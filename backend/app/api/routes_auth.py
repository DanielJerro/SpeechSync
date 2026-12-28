from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from ..core.database import db
from ..core.security import create_access_token, require_authenticated_user, verify_password
from ..schemas.schemas import UserLoginRequest, UserRegisterRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", status_code=201)
async def register(body: UserRegisterRequest) -> dict[str, Any]:
    if db.get_user_by_username(body.username) or db.get_user_by_username(body.email):
        raise HTTPException(status_code=409, detail="Username or email already registered")
    user = db.create_user(
        username=body.username.strip(),
        email=body.email.strip(),
        full_name=body.full_name.strip(),
        password=body.password,
        role="host",
    )
    token = create_access_token({"sub": user["id"], "username": user["username"], "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "user": user}


@router.post("/login")
async def login(body: UserLoginRequest) -> dict[str, Any]:
    user = db.get_user_by_username(body.username.strip())
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    token = create_access_token({"sub": user["id"], "username": user["username"], "role": user["role"]})
    public_user = {k: v for k, v in user.items() if k != "password_hash"}
    return {"access_token": token, "token_type": "bearer", "user": public_user}


@router.get("/me")
async def me(current: dict[str, Any] = Depends(require_authenticated_user)) -> dict[str, Any]:
    user = db.get_user_public(current["sub"])
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {"user": user}
