"""Rate limiting via slowapi.

Keys by a SHA-256 hash of the bearer token (so per-user limits work
without verifying the token during the limit check — verification
happens inside the route via the CurrentUser dependency). Falls back
to client IP for unauthed calls.

Storage is in-memory by default (fine for local dev + single-instance
staging). Production must point LIMITER_STORAGE_URI at Redis or
Memcached; without shared state, limits don't aggregate across Cloud
Run instances.
"""
from __future__ import annotations

import hashlib
import os

from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.config import get_settings


def _rate_limit_key(request: Request) -> str:
    auth = request.headers.get("authorization", "") or request.headers.get(
        "Authorization", ""
    )
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
        if token:
            # Hash prevents the raw token touching any log / metrics path.
            # We take the last 32 chars — Firebase ID tokens are ~1 KB with
            # stable signature bytes at the end.
            h = hashlib.sha256(token[-32:].encode("utf-8")).hexdigest()
            return f"u:{h[:16]}"
    return f"ip:{get_remote_address(request)}"


def _storage_uri() -> str:
    # Explicit env override wins (points at Redis in prod).
    uri = os.getenv("LIMITER_STORAGE_URI", "").strip()
    if uri:
        return uri
    return "memory://"


settings = get_settings()

limiter = Limiter(
    key_func=_rate_limit_key,
    storage_uri=_storage_uri(),
    default_limits=[f"{settings.rate_limit_default_per_minute}/minute"],
    headers_enabled=True,  # adds X-RateLimit-* headers to responses
)


ANALYZE_LIMIT = f"{settings.rate_limit_analyze_user}/hour"
GENERATE_LIMIT = f"{settings.rate_limit_generate_outfits}/hour"
UPLOAD_LIMIT = f"{settings.rate_limit_upload_url}/hour"
CHAT_LIMIT = f"{settings.rate_limit_chat}/hour"
