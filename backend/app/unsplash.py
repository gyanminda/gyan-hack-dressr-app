"""Thin Unsplash API client.

We use exactly one endpoint — /search/photos — and only in batch
ingestion (scripts/fetch_unsplash_curated.py). The serving path never
talks to Unsplash. Keep this small.

Rate limits (as of publication): 50 requests/hour on the demo tier,
5000/hour once approved for production. The ingestion script caches
photo downloads on GCS so re-runs don't re-fetch.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

import httpx

from app.config import get_settings
from app.errors import DressrError, ErrorCode

log = logging.getLogger(__name__)

API_BASE = "https://api.unsplash.com"
USER_AGENT = "dressr-ingestion/1.0"


@dataclass(frozen=True)
class UnsplashPhoto:
    """Minimal, typed view over the Unsplash /photos record."""

    id: str
    download_url: str
    alt_description: str | None
    description: str | None
    photographer_name: str
    photographer_username: str
    photographer_url: str
    html_url: str

    @classmethod
    def from_api(cls, raw: dict[str, Any]) -> "UnsplashPhoto":
        user = raw.get("user") or {}
        urls = raw.get("urls") or {}
        links = raw.get("links") or {}
        return cls(
            id=raw["id"],
            # 'regular' is ~1080 px wide which is plenty for our
            # portrait tiles; 'full' pulls multi-megabyte originals.
            download_url=urls.get("regular") or urls.get("small") or urls["raw"],
            alt_description=raw.get("alt_description"),
            description=raw.get("description"),
            photographer_name=user.get("name") or "Unknown",
            photographer_username=user.get("username") or "unknown",
            photographer_url=(user.get("links") or {}).get("html") or "",
            html_url=links.get("html") or "",
        )


class UnsplashClient:
    def __init__(self, access_key: str | None = None, timeout: float = 15.0) -> None:
        key = access_key or get_settings().unsplash_access_key
        if not key:
            raise DressrError(
                ErrorCode.SERVICE_UNAVAILABLE,
                "UNSPLASH_ACCESS_KEY is not set — cannot reach Unsplash.",
                status_code=503,
            )
        self._headers = {
            "Authorization": f"Client-ID {key}",
            "Accept-Version": "v1",
            "User-Agent": USER_AGENT,
        }
        self._timeout = timeout

    def search(
        self,
        query: str,
        *,
        per_page: int = 5,
        orientation: str = "portrait",
        content_filter: str = "high",
    ) -> list[UnsplashPhoto]:
        """Synchronous search — this runs in a script, not a request handler."""
        with httpx.Client(timeout=self._timeout, headers=self._headers) as http:
            resp = http.get(
                f"{API_BASE}/search/photos",
                params={
                    "query": query,
                    "per_page": per_page,
                    "orientation": orientation,
                    "content_filter": content_filter,
                },
            )
        if resp.status_code == 403 and "Rate Limit" in resp.text:
            raise DressrError(
                ErrorCode.RATE_LIMIT,
                "Unsplash rate limit hit — wait an hour and retry.",
                status_code=429,
            )
        if resp.status_code != 200:
            log.error(
                "unsplash search failed status=%s body=%s",
                resp.status_code,
                resp.text[:200],
            )
            raise DressrError(
                ErrorCode.SERVICE_UNAVAILABLE,
                f"Unsplash returned HTTP {resp.status_code}",
                status_code=503,
            )
        payload = resp.json()
        return [UnsplashPhoto.from_api(p) for p in payload.get("results", [])]

    def download_bytes(self, photo: UnsplashPhoto) -> bytes:
        """Download the regular-sized JPEG for a photo.

        Unsplash asks API users to call /photos/{id}/download before
        using an image — it's an attribution signal, not an auth step.
        We fire-and-forget the ping and proceed with the actual image
        fetch from images.unsplash.com. Failing the ping is non-fatal.
        """
        with httpx.Client(timeout=self._timeout, headers=self._headers) as http:
            # Best-effort attribution ping.
            try:
                http.get(f"{API_BASE}/photos/{photo.id}/download")
            except httpx.HTTPError as e:
                log.debug("unsplash download ping failed for %s: %s", photo.id, e)

            resp = http.get(photo.download_url)
        if resp.status_code != 200:
            raise DressrError(
                ErrorCode.SERVICE_UNAVAILABLE,
                f"Could not download Unsplash photo {photo.id}: HTTP {resp.status_code}",
                status_code=503,
            )
        return resp.content
