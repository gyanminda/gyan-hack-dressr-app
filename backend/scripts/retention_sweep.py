"""Retention sweep — purges stale photos and finalises pending deletions.

Run nightly via Cloud Scheduler → Cloud Run jobs (P2 infra task), or
manually during dev:

    python scripts/retention_sweep.py

What it does:
1. Hard-deletes outfits with is_curated=false that the creator never
   saved and that are older than RETENTION_GENERATED_DAYS (default 7).
   This applies the rule in CLAUDE.md § Security, privacy, compliance.
2. Finalises accounts whose pending_deletions.scheduled_for has passed:
   deletes their outfits, saved_outfits, user_consents rows; keeps the
   audit_events row for legal retention; writes an `account.deleted`
   audit event.

GCS objects:
- Uploaded source photos (gs://<bucket>/uploads/) are auto-expired by
  the bucket lifecycle rule (P2 infra task). This script does not chase
  them directly.
- Generated outfit images (gs://<bucket>/generated/<uid>/<id>.jpg) are
  deleted alongside their DB row below.
"""
from __future__ import annotations

import asyncio
import logging
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sqlalchemy import and_, delete, select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import get_sessionmaker  # noqa: E402
from app.models import (  # noqa: E402
    AuditEvent,
    Outfit,
    PendingDeletion,
    SavedOutfit,
    UserConsent,
)

log = logging.getLogger("dressr.retention")

RETENTION_GENERATED_DAYS = int(
    os.getenv("RETENTION_GENERATED_DAYS", "7")
)


def _gcs_delete(image_url: str) -> None:
    """Best-effort delete of a generated image from GCS.

    Never fails the sweep — missing objects are fine (we may have
    re-run after a partial sweep). Network errors log + continue.
    """
    settings = get_settings()
    if not settings.gcs_bucket:
        return
    prefix = f"https://storage.googleapis.com/{settings.gcs_bucket}/"
    if not image_url.startswith(prefix):
        return
    object_path = image_url[len(prefix) :]
    try:
        from google.cloud import storage as gcs  # type: ignore

        client = gcs.Client(project=settings.gcp_project_id or None)
        client.bucket(settings.gcs_bucket).blob(object_path).delete()
    except Exception as e:  # noqa: BLE001
        log.warning("gcs delete failed for %s: %s", object_path, e)


async def _purge_stale_generated(session) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(
        days=RETENTION_GENERATED_DAYS
    )
    # Find own-outfits older than cutoff that the creator hasn't saved.
    saved_subq = select(SavedOutfit.outfit_id).where(
        SavedOutfit.user_id == Outfit.user_id,
        SavedOutfit.outfit_id == Outfit.id,
    )
    stmt = select(Outfit).where(
        and_(
            Outfit.is_curated.is_(False),
            Outfit.created_at < cutoff,
            ~saved_subq.exists(),
        )
    )
    result = await session.execute(stmt)
    stale = list(result.scalars().all())

    for o in stale:
        _gcs_delete(o.image_url)
        await session.delete(o)

    if stale:
        log.info("purged %d stale generated outfits", len(stale))
    return len(stale)


async def _finalise_deletions(session) -> int:
    now = datetime.now(timezone.utc)
    stmt = select(PendingDeletion).where(
        PendingDeletion.scheduled_for <= now,
        PendingDeletion.completed_at.is_(None),
    )
    result = await session.execute(stmt)
    due = list(result.scalars().all())

    for row in due:
        uid = row.user_id

        # Gather all of the user's generated outfits so we can delete
        # their GCS objects before removing the DB rows.
        outfit_stmt = select(Outfit).where(
            Outfit.user_id == uid, Outfit.is_curated.is_(False)
        )
        out_result = await session.execute(outfit_stmt)
        user_outfits = list(out_result.scalars().all())
        for o in user_outfits:
            _gcs_delete(o.image_url)

        # DB rows — outfits cascades to saved_outfits via FK ondelete.
        await session.execute(
            delete(SavedOutfit).where(SavedOutfit.user_id == uid)
        )
        await session.execute(
            delete(Outfit).where(
                Outfit.user_id == uid, Outfit.is_curated.is_(False)
            )
        )
        await session.execute(
            delete(UserConsent).where(UserConsent.user_id == uid)
        )

        row.completed_at = now
        session.add(
            AuditEvent(
                user_id=uid,
                event_type="account.deleted",
                metadata_={
                    "outfit_count": len(user_outfits),
                    "scheduled_for": row.scheduled_for.isoformat(),
                },
            )
        )

    if due:
        log.info("finalised %d pending deletions", len(due))
    return len(due)


async def run() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    settings = get_settings()
    SessionLocal = get_sessionmaker()
    async with SessionLocal() as session:
        if settings.retention_purge_unsaved:
            purged = await _purge_stale_generated(session)
        else:
            # Default product policy: every generated outfit is
            # auto-saved, so there is nothing to purge here. The
            # account-deletion finaliser below still runs.
            log.info(
                "skipping stale-generated purge (retention_purge_unsaved=false)"
            )
            purged = 0
        finalised = await _finalise_deletions(session)
        await session.commit()
    log.info(
        "retention sweep done: purged_outfits=%d finalised_deletions=%d",
        purged,
        finalised,
    )


if __name__ == "__main__":
    asyncio.run(run())
