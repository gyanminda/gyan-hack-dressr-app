"""Parental-verification flow primitives.

Token lifecycle:
- raw token = 32-byte URL-safe base64 string (Python secrets)
- we hash with SHA-256 and store only the hash in the DB row
- parent clicks the link, we re-hash the incoming token, look up by
  hash; one-shot — `verified_at` set, row effectively consumed

The verification endpoint is PUBLIC (the parent doesn't have a Dressr
account). It's rate-limited by IP in main.py.
"""
from __future__ import annotations

import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone

TOKEN_BYTES = 32
TOKEN_TTL = timedelta(hours=24)

# Simple email check — good enough for the parent-email field. Real
# deliverability is proved when the email actually gets clicked.
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def is_valid_email(value: str) -> bool:
    return bool(value) and bool(_EMAIL_RE.match(value)) and len(value) <= 254


def new_token() -> tuple[str, str]:
    """Generate (raw, sha256_hex). Store the hash, email the raw."""
    raw = secrets.token_urlsafe(TOKEN_BYTES)
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return raw, digest


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def expires_at(now: datetime | None = None) -> datetime:
    return (now or datetime.now(timezone.utc)) + TOKEN_TTL


def verification_url(base_url: str, raw_token: str) -> str:
    base = base_url.rstrip("/")
    return f"{base}/v1/public/parental-verification/{raw_token}"


def render_email(child_name: str | None, url: str) -> tuple[str, str]:
    """Returns (text_body, html_body)."""
    who = child_name or "your child"
    text = (
        f"Hello,\n\n"
        f"{who} has requested to use Dressr, an AI-styling app for outfit generation.\n"
        f"Because they are under 18, we need your consent before they can capture photos.\n\n"
        f"To grant consent, open this link in a browser:\n\n"
        f"  {url}\n\n"
        f"This link expires in 24 hours and can only be used once.\n"
        f"If you did not expect this email, you can ignore it — no action is taken without your click.\n\n"
        f"Questions? Reply to privacy@dressr.app.\n\n"
        f"— The Dressr team\n"
    )
    html = (
        "<!doctype html>"
        "<html><body style=\"font:15px/1.6 -apple-system,sans-serif;color:#1A1A1A\">"
        f"<p>Hello,</p>"
        f"<p><strong>{who}</strong> has requested to use Dressr, an AI-styling app for outfit generation.</p>"
        f"<p>Because they are under 18, we need your consent before they can capture photos.</p>"
        f"<p><a href=\"{url}\" "
        "style=\"display:inline-block;background:#185FA5;color:#fff;padding:10px 18px;"
        "border-radius:10px;text-decoration:none;font-weight:500\">Grant consent</a></p>"
        f"<p style=\"font-size:12px;color:#666\">Or open this URL: {url}</p>"
        "<p style=\"font-size:12px;color:#666\">Link expires in 24 hours. One-time use.</p>"
        "<p>If you did not expect this email, ignore it — we take no action without your click.</p>"
        "<p>Questions? privacy@dressr.app</p>"
        "</body></html>"
    )
    return text, html
