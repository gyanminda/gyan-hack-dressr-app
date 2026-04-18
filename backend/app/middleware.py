from __future__ import annotations

import logging
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.logging_config import request_id_var, route_var

log = logging.getLogger(__name__)

REQUEST_ID_HEADER = "X-Request-ID"


def _new_request_id() -> str:
    return f"req_{uuid.uuid4().hex[:12]}"


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Attach a request ID to every request, propagate it into log context,
    echo it back in the response header, and log a single access line.

    Error-case logging happens in the exception handlers; this middleware
    only records the successful-path timing.
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        incoming = request.headers.get(REQUEST_ID_HEADER)
        request_id = incoming or _new_request_id()
        token_rid = request_id_var.set(request_id)
        token_route = route_var.set(f"{request.method} {request.url.path}")

        started = time.perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            return response
        finally:
            latency_ms = int((time.perf_counter() - started) * 1000)
            log.info(
                "request",
                extra={
                    "status": status,
                    "latency_ms": latency_ms,
                    "client": request.client.host if request.client else None,
                },
            )
            request_id_var.reset(token_rid)
            route_var.reset(token_route)
            # Echo the request id on the response so clients can report it
            # back when filing bugs.
            if "response" in locals():
                response.headers[REQUEST_ID_HEADER] = request_id


def current_request_id() -> str:
    """Helper for exception handlers that need the current request id."""
    rid = request_id_var.get()
    return rid or _new_request_id()
