"""Health + request-id smoke tests."""
from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_root_health_returns_ok(client: AsyncClient) -> None:
    resp = await client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["version"]


@pytest.mark.asyncio
async def test_v1_health_returns_ok(client: AsyncClient) -> None:
    resp = await client.get("/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


@pytest.mark.asyncio
async def test_response_has_request_id_header(client: AsyncClient) -> None:
    resp = await client.get("/v1/health")
    assert "x-request-id" in {k.lower() for k in resp.headers.keys()}
    rid = resp.headers.get("X-Request-ID") or resp.headers.get("x-request-id")
    assert rid
    assert rid.startswith("req_")


@pytest.mark.asyncio
async def test_incoming_request_id_is_echoed(client: AsyncClient) -> None:
    incoming = "req_test123abc"
    resp = await client.get("/v1/health", headers={"X-Request-ID": incoming})
    assert resp.headers.get("X-Request-ID") == incoming


@pytest.mark.asyncio
async def test_unknown_route_returns_404_envelope(client: AsyncClient) -> None:
    resp = await client.get("/v1/does-not-exist")
    assert resp.status_code == 404
    body = resp.json()
    assert body["error"]["code"] == "NOT_FOUND"
    assert body["error"]["request_id"].startswith("req_")
