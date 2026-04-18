from __future__ import annotations

import contextvars
import json
import logging
import sys
from typing import Any

from app.config import get_settings


# Per-request context propagated into every log line from the middleware.
request_id_var: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "request_id", default=None
)
user_id_var: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "user_id", default=None
)
route_var: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "route", default=None
)


_SECRET_HEADERS = {"authorization", "cookie", "x-api-key", "x-firebase-appcheck"}


class JsonFormatter(logging.Formatter):
    """Emit one JSON object per log line. Cloud Logging auto-parses.

    Never logs full tokens, cookies, or passwords.
    """

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": self.formatTime(record, datefmt="%Y-%m-%dT%H:%M:%S%z"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exc_info"] = self.formatException(record.exc_info)

        request_id = request_id_var.get()
        if request_id:
            payload["request_id"] = request_id

        user_id = user_id_var.get()
        if user_id:
            payload["user_id"] = user_id

        route = route_var.get()
        if route:
            payload["route"] = route

        # Allow callers to attach extra structured fields via `extra={...}`.
        for k, v in record.__dict__.items():
            if k in payload:
                continue
            if k in (
                "name",
                "msg",
                "args",
                "levelname",
                "levelno",
                "pathname",
                "filename",
                "module",
                "exc_info",
                "exc_text",
                "stack_info",
                "lineno",
                "funcName",
                "created",
                "msecs",
                "relativeCreated",
                "thread",
                "threadName",
                "processName",
                "process",
                "taskName",
            ):
                continue
            payload[k] = v

        return json.dumps(payload, default=str)


def redact_headers(headers: dict[str, str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for k, v in headers.items():
        if k.lower() in _SECRET_HEADERS:
            out[k] = "[REDACTED]"
        else:
            out[k] = v
    return out


def configure_logging() -> None:
    settings = get_settings()
    level = getattr(logging, settings.log_level.upper(), logging.INFO)

    root = logging.getLogger()
    root.setLevel(level)
    # Remove default handlers to avoid duplicate plain-text output.
    for h in list(root.handlers):
        root.removeHandler(h)

    handler = logging.StreamHandler(stream=sys.stdout)
    if settings.is_dev:
        # Human-readable in dev, JSON in staging/prod.
        fmt = logging.Formatter(
            "%(asctime)s %(levelname)s %(name)s: %(message)s"
        )
        handler.setFormatter(fmt)
    else:
        handler.setFormatter(JsonFormatter())

    root.addHandler(handler)

    # Quiet verbose libraries unless we're debugging.
    for noisy in ("uvicorn.access", "httpx"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
