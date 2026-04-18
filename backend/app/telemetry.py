"""Sentry initialization.

Init runs exactly once per process, inside the FastAPI lifespan. If
SENTRY_DSN isn't set we skip entirely — the app still boots (dev
parity) but the prod-safety guard in config.assert_prod_safe() refuses
to start in APP_ENV=prod without a DSN.

Config knobs:
- SENTRY_DSN: the DSN URL
- SENTRY_RELEASE: release tag (set by CI to the git sha)
- SENTRY_TRACES_SAMPLE_RATE: float 0..1 (default 0.1 in prod, 1.0 in dev)
"""
from __future__ import annotations

import logging
import os

import sentry_sdk
from sentry_sdk.integrations.asyncio import AsyncioIntegration
from sentry_sdk.integrations.logging import LoggingIntegration
from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration
from sentry_sdk.integrations.starlette import StarletteIntegration

from app.config import get_settings

log = logging.getLogger(__name__)

_initialized = False

_SCRUB_KEYS = {"authorization", "cookie", "password", "token", "photo_url"}


def _scrub_event(event: dict, hint: dict) -> dict | None:  # noqa: ARG001
    """Redact obvious secrets before events leave the process."""
    request = event.get("request") or {}
    headers = request.get("headers") or {}
    if isinstance(headers, dict):
        for k in list(headers.keys()):
            if k.lower() in _SCRUB_KEYS:
                headers[k] = "[REDACTED]"
    data = request.get("data")
    if isinstance(data, dict):
        for k in list(data.keys()):
            if k.lower() in _SCRUB_KEYS:
                data[k] = "[REDACTED]"
    return event


def init_sentry() -> None:
    global _initialized
    if _initialized:
        return

    settings = get_settings()
    dsn = settings.sentry_dsn.strip()
    if not dsn:
        log.info("Sentry DSN not set — skipping init")
        _initialized = True
        return

    release = os.getenv("SENTRY_RELEASE") or settings.app_version
    traces_rate_env = os.getenv("SENTRY_TRACES_SAMPLE_RATE")
    if traces_rate_env:
        try:
            traces_rate = float(traces_rate_env)
        except ValueError:
            traces_rate = 0.1
    else:
        traces_rate = 1.0 if settings.is_dev else 0.1

    sentry_sdk.init(
        dsn=dsn,
        release=release,
        environment=settings.app_env,
        traces_sample_rate=traces_rate,
        profiles_sample_rate=0.0,  # enable post-launch if we need CPU profiles
        send_default_pii=False,
        integrations=[
            StarletteIntegration(transaction_style="endpoint"),
            AsyncioIntegration(),
            SqlalchemyIntegration(),
            LoggingIntegration(level=logging.INFO, event_level=logging.ERROR),
        ],
        before_send=_scrub_event,
    )
    log.info("sentry initialized (env=%s, release=%s)", settings.app_env, release)
    _initialized = True
