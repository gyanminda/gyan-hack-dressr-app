"""Parental consent verification flow."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ParentalConsentRequest, UserConsent


def _teen_dob() -> str:
    return date.today().replace(year=date.today().year - 15).isoformat()


@pytest.mark.asyncio
async def test_adult_cannot_start_parental_verification(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": "2000-01-01"},
    )
    resp = await client.post(
        "/v1/me/parental-verification/start",
        headers=auth_headers,
        json={"parent_email": "parent@example.com"},
    )
    assert resp.status_code == 400
    body = resp.json()
    assert body["error"]["code"] == "INVALID_INPUT"


@pytest.mark.asyncio
async def test_teen_can_start_parental_verification(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": _teen_dob()},
    )
    resp = await client.post(
        "/v1/me/parental-verification/start",
        headers=auth_headers,
        json={"parent_email": "Parent@Example.com"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    # Email normalised to lowercase.
    assert body["parent_email"] == "parent@example.com"

    rows = (await db_session.execute(select(ParentalConsentRequest))).scalars().all()
    assert len(list(rows)) == 1


@pytest.mark.asyncio
async def test_parental_email_validation(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": _teen_dob()},
    )
    resp = await client.post(
        "/v1/me/parental-verification/start",
        headers=auth_headers,
        json={"parent_email": "not-an-email"},
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_complete_verification_flips_flag(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": _teen_dob()},
    )
    # Start — but we can't sniff the raw token from the stub mailer log.
    # So seed the row directly with a known token.
    from app.parental import hash_token

    raw = "test-token-raw-123"
    db_session.add(
        ParentalConsentRequest(
            user_id="dev-user",
            parent_email="p@example.com",
            token_hash=hash_token(raw),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
        )
    )
    await db_session.commit()

    resp = await client.get(f"/v1/public/parental-verification/{raw}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["user_id"] == "dev-user"

    consent = await db_session.get(UserConsent, "dev-user")
    assert consent is not None
    assert consent.parental_consent_verified is True


@pytest.mark.asyncio
async def test_complete_with_invalid_token_is_404(client: AsyncClient) -> None:
    resp = await client.get("/v1/public/parental-verification/does-not-exist")
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_complete_with_expired_token_is_400(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": _teen_dob()},
    )
    from app.parental import hash_token

    raw = "expired-token-123"
    db_session.add(
        ParentalConsentRequest(
            user_id="dev-user",
            parent_email="p@example.com",
            token_hash=hash_token(raw),
            expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
        )
    )
    await db_session.commit()

    resp = await client.get(f"/v1/public/parental-verification/{raw}")
    assert resp.status_code == 400
    assert resp.json()["error"]["code"] == "INVALID_INPUT"


@pytest.mark.asyncio
async def test_complete_is_idempotent(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": _teen_dob()},
    )
    from app.parental import hash_token

    raw = "idem-token-999"
    db_session.add(
        ParentalConsentRequest(
            user_id="dev-user",
            parent_email="p@example.com",
            token_hash=hash_token(raw),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
        )
    )
    await db_session.commit()

    r1 = await client.get(f"/v1/public/parental-verification/{raw}")
    r2 = await client.get(f"/v1/public/parental-verification/{raw}")
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["user_id"] == r2.json()["user_id"]
