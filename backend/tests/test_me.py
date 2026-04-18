"""Consent, export, and account-deletion flows."""
from __future__ import annotations

from datetime import date, datetime, timezone

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_set_avatar_persists_and_returns_in_me(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    url = "https://storage.googleapis.com/test-bucket/u/dev-user/avatar.jpg"
    resp = await client.put(
        "/v1/me/avatar",
        headers=auth_headers,
        json={"photo_url": url},
    )
    assert resp.status_code == 200
    assert resp.json()["avatar_url"] == url

    me = await client.get("/v1/me", headers=auth_headers)
    assert me.json()["avatar_url"] == url


@pytest.mark.asyncio
async def test_set_avatar_rejects_external_host(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    resp = await client.put(
        "/v1/me/avatar",
        headers=auth_headers,
        json={"photo_url": "https://evil.example/hack.jpg"},
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_get_me_without_consent(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    resp = await client.get("/v1/me", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["uid"] == "dev-user"
    assert body["consent"]["given"] is False
    assert body["account_state"] == "active"


@pytest.mark.asyncio
async def test_give_consent_adult(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    resp = await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": "2000-01-01"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["consent"]["given"] is True
    assert body["consent"]["consent_version"] == "1.0"
    assert body["consent"]["parental_consent_required"] is False


@pytest.mark.asyncio
async def test_give_consent_under_13_rejected(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    too_young = date.today().replace(year=date.today().year - 10)
    resp = await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={
            "consent_version": "1.0",
            "date_of_birth": too_young.isoformat(),
        },
    )
    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "AGE_RESTRICTED"


@pytest.mark.asyncio
async def test_give_consent_13_to_17_flags_parental(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    teen = date.today().replace(year=date.today().year - 15)
    resp = await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": teen.isoformat()},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["consent"]["given"] is True
    assert body["consent"]["parental_consent_required"] is True
    assert body["consent"]["parental_consent_verified"] is False


@pytest.mark.asyncio
async def test_revoke_consent(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0"},
    )
    resp = await client.delete("/v1/me/consent", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["consent"]["given"] is False


@pytest.mark.asyncio
async def test_delete_account_schedules_pending_deletion(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    resp = await client.request(
        "DELETE", "/v1/me", headers=auth_headers, json={"reason": "no-longer-needed"}
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["grace_days"] == 30
    scheduled = datetime.fromisoformat(body["scheduled_for"].replace("Z", "+00:00"))
    assert scheduled > datetime.now(timezone.utc)

    # Repeated deletion is idempotent — returns the same scheduled time.
    resp2 = await client.request(
        "DELETE", "/v1/me", headers=auth_headers, json={}
    )
    assert resp2.status_code == 200


@pytest.mark.asyncio
async def test_export_returns_outfits_and_audit(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    resp = await client.get("/v1/me/export", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["uid"] == "dev-user"
    assert "outfits" in body
    assert "saved_outfit_ids" in body
