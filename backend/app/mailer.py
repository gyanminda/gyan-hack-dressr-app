"""Transactional email abstraction.

Implementations:
- `StubMailer` — logs the message; used in dev + tests so no real email
  is sent. The verification URL ends up in stdout, which is fine for
  local testing.
- `SendGridMailer` — POSTs to SendGrid v3 API when SENDGRID_API_KEY is
  set. Other providers (SES, Mailgun) slot in behind the same interface.

Startup picks the implementation once, based on env. In prod we fail
fast if no real mailer is configured *and* an endpoint tries to send.
"""
from __future__ import annotations

import logging
import os
from abc import ABC, abstractmethod
from functools import lru_cache

import httpx

from app.config import get_settings

log = logging.getLogger(__name__)


class Mailer(ABC):
    @abstractmethod
    async def send(
        self, *, to: str, subject: str, html_body: str, text_body: str
    ) -> None: ...


class StubMailer(Mailer):
    async def send(
        self, *, to: str, subject: str, html_body: str, text_body: str
    ) -> None:
        log.info(
            "[stub mailer] to=%s subject=%s preview=%r",
            to,
            subject,
            text_body[:200],
        )


class SendGridMailer(Mailer):
    def __init__(self, api_key: str, from_addr: str, from_name: str) -> None:
        self._api_key = api_key
        self._from_addr = from_addr
        self._from_name = from_name

    async def send(
        self, *, to: str, subject: str, html_body: str, text_body: str
    ) -> None:
        payload = {
            "personalizations": [{"to": [{"email": to}]}],
            "from": {"email": self._from_addr, "name": self._from_name},
            "subject": subject,
            "content": [
                {"type": "text/plain", "value": text_body},
                {"type": "text/html", "value": html_body},
            ],
        }
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                "https://api.sendgrid.com/v3/mail/send",
                json=payload,
                headers=headers,
            )
        if resp.status_code >= 300:
            log.error(
                "sendgrid send failed status=%s body=%s",
                resp.status_code,
                resp.text[:400],
            )
            resp.raise_for_status()


@lru_cache(maxsize=1)
def get_mailer() -> Mailer:
    settings = get_settings()
    api_key = os.getenv("SENDGRID_API_KEY", "").strip()
    from_addr = os.getenv("EMAIL_FROM_ADDRESS", "noreply@dressr.app").strip()
    from_name = os.getenv("EMAIL_FROM_NAME", "Dressr").strip()

    if api_key:
        log.info("mailer: SendGrid enabled from=%s", from_addr)
        return SendGridMailer(api_key=api_key, from_addr=from_addr, from_name=from_name)

    if settings.is_prod:
        # Staging uses the stub happily; prod must have a real sender.
        raise RuntimeError(
            "No email provider configured in prod. Set SENDGRID_API_KEY."
        )

    log.info("mailer: stub (dev/test) — verification URLs log to stdout")
    return StubMailer()
