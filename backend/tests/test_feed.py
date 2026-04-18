"""Route tests for /v1/home-feed, /v1/explore, save/unsave."""
from __future__ import annotations

from datetime import datetime, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Outfit


async def _seed_curated(session: AsyncSession) -> None:
    for i, event in enumerate(["wedding", "office", "party"]):
        session.add(
            Outfit(
                id=f"curated_{i:02d}",
                is_curated=True,
                user_id=None,
                creator_handle=f"user{i}",
                image_url=f"https://cdn.test/{i}.jpg",
                source_photo_url=None,
                title=f"Look {i}",
                description=None,
                tags=[],
                outfit_details={},
                event=event,
                style="traditional",
                user_attributes=None,
                created_at=datetime.now(timezone.utc),
            )
        )
    await session.commit()


@pytest.mark.asyncio
async def test_home_feed_returns_curated(
    client: AsyncClient, db_session: AsyncSession, auth_headers: dict[str, str]
) -> None:
    await _seed_curated(db_session)
    resp = await client.get("/v1/home-feed", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["outfits"]) == 3
    assert all(o["is_curated"] for o in body["outfits"])


@pytest.mark.asyncio
async def test_explore_filter_wedding(
    client: AsyncClient, db_session: AsyncSession, auth_headers: dict[str, str]
) -> None:
    await _seed_curated(db_session)
    resp = await client.get("/v1/explore?filter=wedding", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["outfits"]) == 1
    assert body["outfits"][0]["event"] == "wedding"


@pytest.mark.asyncio
async def test_save_and_unsave_round_trip(
    client: AsyncClient, db_session: AsyncSession, auth_headers: dict[str, str]
) -> None:
    await _seed_curated(db_session)
    save = await client.post(
        "/v1/save-outfit",
        headers=auth_headers,
        json={"outfit_id": "curated_00"},
    )
    assert save.status_code == 200
    assert save.json()["success"]

    saved = await client.get("/v1/saved-outfits", headers=auth_headers)
    assert saved.status_code == 200
    assert any(o["id"] == "curated_00" for o in saved.json()["outfits"])

    unsave = await client.delete(
        "/v1/saved-outfits/curated_00", headers=auth_headers
    )
    assert unsave.status_code == 200

    saved_after = await client.get("/v1/saved-outfits", headers=auth_headers)
    assert all(o["id"] != "curated_00" for o in saved_after.json()["outfits"])


@pytest.mark.asyncio
async def test_save_unknown_outfit_is_404(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    resp = await client.post(
        "/v1/save-outfit",
        headers=auth_headers,
        json={"outfit_id": "nonexistent"},
    )
    assert resp.status_code == 404
    body = resp.json()
    assert body["error"]["code"] == "NOT_FOUND"


async def _seed_user_outfits(
    session: AsyncSession, user_id: str, by_event: dict[str, int]
) -> None:
    seq = 0
    for event, count in by_event.items():
        for _ in range(count):
            seq += 1
            session.add(
                Outfit(
                    id=f"own_{user_id}_{seq:03d}",
                    is_curated=False,
                    user_id=user_id,
                    creator_handle=None,
                    image_url=f"https://cdn.test/own/{seq}.jpg",
                    source_photo_url=None,
                    title=f"Look {seq}",
                    description=None,
                    tags=[],
                    outfit_details={},
                    event=event,
                    style="modern",
                    user_attributes=None,
                    created_at=datetime(
                        2026, 4, 1, 12, seq % 60, 0, tzinfo=timezone.utc
                    ),
                )
            )
    await session.commit()


@pytest.mark.asyncio
async def test_my_outfits_filter_narrows_by_event(
    client: AsyncClient, db_session: AsyncSession, auth_headers: dict[str, str]
) -> None:
    await _seed_user_outfits(
        db_session, "dev-user", {"wedding": 2, "office": 3, "party": 1}
    )
    resp = await client.get("/v1/my-outfits?filter=office", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["outfits"]) == 3
    assert all(o["event"] == "office" for o in body["outfits"])


@pytest.mark.asyncio
async def test_my_outfits_pagination(
    client: AsyncClient, db_session: AsyncSession, auth_headers: dict[str, str]
) -> None:
    await _seed_user_outfits(db_session, "dev-user", {"wedding": 5})
    page1 = await client.get(
        "/v1/my-outfits?limit=2", headers=auth_headers
    )
    assert page1.status_code == 200
    body1 = page1.json()
    assert len(body1["outfits"]) == 2
    assert body1["next_cursor"]

    page2 = await client.get(
        f"/v1/my-outfits?limit=2&cursor={body1['next_cursor']}",
        headers=auth_headers,
    )
    assert page2.status_code == 200
    body2 = page2.json()
    assert len(body2["outfits"]) == 2
    # No overlap between pages.
    assert set(o["id"] for o in body1["outfits"]).isdisjoint(
        o["id"] for o in body2["outfits"]
    )


@pytest.mark.asyncio
async def test_my_outfit_counts(
    client: AsyncClient, db_session: AsyncSession, auth_headers: dict[str, str]
) -> None:
    await _seed_user_outfits(
        db_session, "dev-user", {"wedding": 2, "office": 3, "festival": 1}
    )
    resp = await client.get("/v1/my-outfits/counts", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["all"] == 6
    assert body["wedding"] == 2
    assert body["office"] == 3
    assert body["festival"] == 1
    assert "party" not in body  # omitted when zero


@pytest.mark.asyncio
async def test_generate_autosaves_every_outfit(
    client: AsyncClient,
    db_session: AsyncSession,
    auth_headers: dict[str, str],
) -> None:
    # Give consent first (generate-outfits requires it).
    await client.post(
        "/v1/me/consent",
        headers=auth_headers,
        json={"consent_version": "1.0", "date_of_birth": "1995-01-01"},
    )

    # Need a photo URL in our bucket for the SSRF guard.
    from app.config import get_settings

    bucket = get_settings().gcs_bucket
    photo_url = f"https://storage.googleapis.com/{bucket}/uploads/dev-user/x.jpg"

    resp = await client.post(
        "/v1/generate-outfits",
        headers=auth_headers,
        json={
            "photo_url": photo_url,
            "user_attributes": {
                "gender": "female",
                "age_bracket": "adult",
                "skin_tone": "medium",
            },
            "event": "wedding",
            "style": "modern",
            "count": 1,
        },
    )
    assert resp.status_code == 200
    generated_ids = [o["id"] for o in resp.json()["outfits"]]
    assert len(generated_ids) >= 1

    # Every generated outfit should now appear in saved_outfits.
    from app.models import SavedOutfit
    from sqlalchemy import select

    saved = await db_session.execute(select(SavedOutfit.outfit_id))
    saved_ids = {row[0] for row in saved.all()}
    assert set(generated_ids).issubset(saved_ids)
