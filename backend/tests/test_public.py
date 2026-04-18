"""Public policy endpoints — must be reachable without auth (App/Play review)."""
from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_privacy_html_is_public(client: AsyncClient) -> None:
    resp = await client.get("/v1/public/privacy")
    assert resp.status_code == 200
    assert "text/html" in resp.headers["content-type"]
    body = resp.text
    assert "Dressr Privacy Policy" in body
    assert "<title>" in body


@pytest.mark.asyncio
async def test_terms_html_is_public(client: AsyncClient) -> None:
    resp = await client.get("/v1/public/terms")
    assert resp.status_code == 200
    assert "Dressr Terms of Service" in resp.text


@pytest.mark.asyncio
async def test_privacy_markdown_raw_is_public(client: AsyncClient) -> None:
    resp = await client.get("/v1/public/privacy.md")
    assert resp.status_code == 200
    assert "text/markdown" in resp.headers["content-type"]
    assert "# Dressr Privacy Policy" in resp.text


@pytest.mark.asyncio
async def test_policies_dont_require_auth(client: AsyncClient) -> None:
    # No Authorization header at all
    for path in ("/v1/public/privacy", "/v1/public/terms"):
        resp = await client.get(path)
        assert resp.status_code == 200, path
