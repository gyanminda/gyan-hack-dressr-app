from __future__ import annotations

import logging
from typing import Annotated

import firebase_admin
from fastapi import Depends, Header, HTTPException, status
from firebase_admin import auth as fb_auth

from app.config import get_settings
from app.logging_config import user_id_var

log = logging.getLogger(__name__)

_initialized = False


def _ensure_firebase() -> None:
    global _initialized
    if _initialized:
        return
    if not firebase_admin._apps:
        try:
            firebase_admin.initialize_app()
        except Exception as e:  # pragma: no cover
            log.warning("firebase_admin.initialize_app failed: %s", e)
    _initialized = True


class AuthenticatedUser:
    __slots__ = ("uid", "email", "name")

    def __init__(self, uid: str, email: str | None = None, name: str | None = None) -> None:
        self.uid = uid
        self.email = email
        self.name = name

    def __repr__(self) -> str:  # pragma: no cover
        return f"AuthenticatedUser(uid={self.uid!r})"


async def verify_firebase_token(
    authorization: Annotated[str | None, Header()] = None,
) -> AuthenticatedUser:
    settings = get_settings()

    if settings.disable_auth:
        # Prod-safety guard in config.assert_prod_safe() already refuses
        # to boot if this is set in prod. This branch is dev-only.
        user = AuthenticatedUser(uid="dev-user", email="dev@dressr.local", name="Dev User")
        user_id_var.set(user.uid)
        return user

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or malformed Authorization header",
        )

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Empty bearer token")

    _ensure_firebase()
    try:
        decoded = fb_auth.verify_id_token(token)
    except (ValueError, fb_auth.InvalidIdTokenError, fb_auth.ExpiredIdTokenError) as e:
        log.info("token verify failed: %s", e)
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user = AuthenticatedUser(
        uid=decoded["uid"],
        email=decoded.get("email"),
        name=decoded.get("name"),
    )
    user_id_var.set(user.uid)
    return user


CurrentUser = Annotated[AuthenticatedUser, Depends(verify_firebase_token)]
