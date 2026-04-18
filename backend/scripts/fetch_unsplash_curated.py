"""Populate the Explore tab with real fashion inspiration from Unsplash.

Run from the backend/ directory:

    # Needs UNSPLASH_ACCESS_KEY in backend/.env
    python scripts/fetch_unsplash_curated.py

What it does:
- For each (event, style, query) in QUERY_MAP, searches Unsplash for
  portrait-orientation photos.
- Downloads the regular-sized JPEG, uploads to
  gs://<GCS_BUCKET>/curated/<event>_<style>_<photo_id>.jpg.
- Upserts an `outfits` row per photo with is_curated=true, the stored
  GCS URL as image_url, and photographer attribution in
  outfit_details. The DB id is `curated_unsplash_<photo_id>`, so
  re-running the script is idempotent and refreshing a query doesn't
  orphan anything.

It's safe to re-run. Runs take ~1 minute on the demo-tier 50 req/hr
Unsplash limit — the current QUERY_MAP issues ~20 searches and an
equivalent number of attribution pings. Image downloads don't count
against the API rate limit (they hit images.unsplash.com CDN).

If UNSPLASH_ACCESS_KEY isn't set, the script aborts cleanly.
"""
from __future__ import annotations

import asyncio
import logging
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sqlalchemy.dialects.postgresql import insert as pg_insert  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import get_sessionmaker, init_db  # noqa: E402
from app.errors import DressrError  # noqa: E402
from app.models import Outfit  # noqa: E402
from app.storage import build_curated_object_path, public_url, upload_bytes  # noqa: E402
from app.unsplash import UnsplashClient, UnsplashPhoto  # noqa: E402

log = logging.getLogger("dressr.unsplash_ingest")


# (event, style, query) — each tuple drives one Unsplash search and
# pins every photo it returns to the given event+style enum values.
#
# Events: wedding, reception, office, traditional, festival, party, date, casual
# Styles: traditional, modern, fusion
# Queries are tuned to return actual fashion portraits — each includes
# a persona keyword (woman / man / groom / bride / boy / girl / kid)
# AND an outfit keyword (saree / sherwani / kurta / etc.). Generic
# queries like "traditional" were returning buildings, which is why
# Explore had random skyline photos in the wedding filter.
#
# Persona coverage is intentional: ~40% women, 30% men, 15% kids,
# 15% mixed. Edit here when you want to re-balance.
QUERY_MAP: list[tuple[str, str, str]] = [
    # Wedding
    ("wedding", "traditional", "indian bride saree wedding portrait"),
    ("wedding", "modern", "indian bride lehenga wedding woman"),
    ("wedding", "fusion", "indian bride gown wedding fashion"),
    ("wedding", "traditional", "indian groom sherwani wedding portrait"),
    ("wedding", "modern", "indian groom bandhgala wedding man"),

    # Reception
    ("reception", "traditional", "indian saree reception woman portrait"),
    ("reception", "modern", "indian cocktail gown reception woman"),
    ("reception", "fusion", "indian groom suit reception man"),

    # Office
    ("office", "modern", "indian woman office kurti professional"),
    ("office", "modern", "indian man office shirt professional"),
    ("office", "traditional", "indian woman office saree professional"),

    # Traditional
    ("traditional", "traditional", "indian woman saree portrait fashion"),
    ("traditional", "traditional", "indian man kurta portrait fashion"),
    ("traditional", "traditional", "indian girl lehenga kid portrait"),
    ("traditional", "traditional", "indian boy kurta kid portrait"),

    # Festival
    ("festival", "traditional", "indian woman saree diwali festival"),
    ("festival", "fusion", "indian woman lehenga festival portrait"),
    ("festival", "modern", "indian man kurta festival portrait"),
    ("festival", "traditional", "indian boy sherwani festival kid"),

    # Party
    ("party", "modern", "woman cocktail dress party portrait"),
    ("party", "fusion", "indian man bandhgala party portrait"),
    ("party", "modern", "indian woman party dress evening"),

    # Date
    ("date", "modern", "woman midi dress date portrait"),
    ("date", "modern", "man shirt chinos date portrait"),

    # Casual
    ("casual", "modern", "woman casual outfit portrait fashion"),
    ("casual", "modern", "man casual outfit portrait fashion"),
    ("casual", "fusion", "indian woman kurti casual portrait"),
    ("casual", "modern", "kid casual outfit portrait"),
]

PER_QUERY = 2  # photos per query — 2 × 28 = 56 outfits when rate allows
UPSERT_BATCH_LOG_EVERY = 5


class IngestError(Exception):
    pass


def _photo_id(photo: UnsplashPhoto) -> str:
    return f"curated_unsplash_{photo.id}"


def _title_from(photo: UnsplashPhoto, event: str, style: str) -> str:
    base = photo.alt_description or photo.description or f"{style.title()} {event} look"
    # Trim long descriptions — tiles render best at a short headline.
    if len(base) > 60:
        base = base[:57].rstrip() + "…"
    # Title-case first character — Unsplash descriptions are often lowercased.
    return base[:1].upper() + base[1:]


def _tags_for(event: str, style: str) -> list[str]:
    """A small, deterministic tag set — we don't have Unsplash's AI
    tags on the demo tier, so derive tags from our own taxonomy.
    """
    return [event.title(), style.title(), "Inspiration"]


def _outfit_details_for(photo: UnsplashPhoto) -> dict:
    return {
        "source": "unsplash",
        "photographer": photo.photographer_name,
        "photographer_username": photo.photographer_username,
        "photographer_url": photo.photographer_url,
        "unsplash_url": photo.html_url,
        "license": "Unsplash License",
    }


async def _upsert(session, row: dict) -> None:
    stmt = pg_insert(Outfit).values(**row).on_conflict_do_update(
        index_elements=[Outfit.id],
        set_={
            "image_url": row["image_url"],
            "title": row["title"],
            "description": row["description"],
            "tags": row["tags"],
            "outfit_details": row["outfit_details"],
            "event": row["event"],
            "style": row["style"],
            "creator_handle": row["creator_handle"],
        },
    )
    await session.execute(stmt)


async def run() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    settings = get_settings()

    if not settings.unsplash_access_key:
        raise IngestError(
            "UNSPLASH_ACCESS_KEY is not set. Add it to backend/.env before running."
        )
    if not settings.gcs_bucket:
        raise IngestError("GCS_BUCKET is not set.")

    # The FastAPI lifespan normally surfaces GOOGLE_APPLICATION_CREDENTIALS
    # into the process env so google-cloud-storage picks the service
    # account instead of gcloud's user credentials. Scripts bypass the
    # lifespan, so do it manually here.
    if settings.google_application_credentials and not os.environ.get(
        "GOOGLE_APPLICATION_CREDENTIALS"
    ):
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = (
            settings.google_application_credentials
        )

    if settings.is_dev:
        await init_db()

    client = UnsplashClient()
    SessionLocal = get_sessionmaker()

    total_inserted = 0
    async with SessionLocal() as session:
        for idx, (event, style, query) in enumerate(QUERY_MAP, start=1):
            log.info(
                "[%d/%d] search (event=%s style=%s): %s",
                idx,
                len(QUERY_MAP),
                event,
                style,
                query,
            )
            try:
                photos = client.search(query, per_page=PER_QUERY)
            except DressrError as e:
                log.error("search failed: %s — stopping", e.message)
                break
            if not photos:
                log.warning("  no photos returned")
                continue

            for photo in photos:
                outfit_id = _photo_id(photo)
                object_path = build_curated_object_path(
                    event=event, style=style, photo_id=photo.id
                )
                try:
                    data = client.download_bytes(photo)
                except DressrError as e:
                    log.warning("  download failed for %s: %s", photo.id, e.message)
                    continue
                image_url = upload_bytes(object_path, data, "image/jpeg")

                await _upsert(
                    session,
                    {
                        "id": outfit_id,
                        "is_curated": True,
                        "user_id": None,
                        "creator_handle": photo.photographer_username,
                        "image_url": image_url,
                        "source_photo_url": None,
                        "title": _title_from(photo, event, style),
                        "description": photo.description or photo.alt_description,
                        "tags": _tags_for(event, style),
                        "outfit_details": _outfit_details_for(photo),
                        "event": event,
                        "style": style,
                        "user_attributes": None,
                        "created_at": datetime.now(timezone.utc),
                    },
                )
                total_inserted += 1
                log.info(
                    "  +%s by @%s",
                    outfit_id,
                    photo.photographer_username,
                )

                if total_inserted % UPSERT_BATCH_LOG_EVERY == 0:
                    await session.commit()

        await session.commit()

    log.info("ingest complete: %d curated outfits upserted", total_inserted)


if __name__ == "__main__":
    try:
        asyncio.run(run())
    except IngestError as e:
        log.error("aborted: %s", e)
        sys.exit(2)
