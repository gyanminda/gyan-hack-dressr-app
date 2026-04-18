"""Consent, age-gate, and account-deletion primitives.

- `require_consent` is a FastAPI dependency that rejects a request if the
  user has no active consent. Used on /v1/analyze-user and
  /v1/generate-outfits (anything that processes the face photo).
- `write_audit` appends a row to audit_events with the current
  request_id; called from every consent / export / delete handler.
- `check_account_active` rejects requests for users in the soft-delete
  queue.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import CurrentUser
from app.db import get_session
from app.errors import DressrError, ErrorCode
from app.middleware import current_request_id
from app.models import AuditEvent, PendingDeletion, UserConsent

CURRENT_CONSENT_VERSION = "1.0"

# Age thresholds, in years.
MIN_AGE_WITHOUT_PARENT = 18
MIN_AGE_WITH_PARENT = 13

SOFT_DELETE_GRACE_DAYS = 30


def calculate_age(dob: date, today: date | None = None) -> int:
    today = today or date.today()
    years = today.year - dob.year
    if (today.month, today.day) < (dob.month, dob.day):
        years -= 1
    return years


async def write_audit(
    session: AsyncSession,
    *,
    user_id: str,
    event_type: str,
    metadata: dict | None = None,
    request: Request | None = None,
) -> None:
    session.add(
        AuditEvent(
            user_id=user_id,
            event_type=event_type,
            metadata_=metadata or {},
            request_id=current_request_id(),
            ip_address=(request.client.host if request and request.client else None),
        )
    )


async def get_consent(
    session: AsyncSession, user_id: str
) -> UserConsent | None:
    return await session.get(UserConsent, user_id)


async def get_pending_deletion(
    session: AsyncSession, user_id: str
) -> PendingDeletion | None:
    return await session.get(PendingDeletion, user_id)


def schedule_deletion_at(now: datetime | None = None) -> datetime:
    now = now or datetime.now(timezone.utc)
    return now + timedelta(days=SOFT_DELETE_GRACE_DAYS)


async def _require_active_account(
    session: AsyncSession, user_id: str
) -> None:
    pending = await get_pending_deletion(session, user_id)
    if pending and pending.completed_at is None:
        raise DressrError(
            ErrorCode.UNAUTHORIZED,
            "Account is pending deletion. Contact support to recover.",
            status_code=410,
        )


async def require_consent(
    user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> UserConsent:
    """FastAPI dep that gates face/photo-processing endpoints.

    Returns the consent row on success; raises CONSENT_REQUIRED otherwise.
    """
    await _require_active_account(session, user.uid)

    consent = await get_consent(session, user.uid)
    if consent is None or consent.revoked_at is not None:
        raise DressrError(
            ErrorCode.CONSENT_REQUIRED,
            "Consent required before generating or analyzing photos. "
            "POST /v1/me/consent first.",
            status_code=403,
        )

    # Age gate: reject under-13 outright; 13–17 require parental verification.
    if consent.date_of_birth is not None:
        age = calculate_age(consent.date_of_birth)
        if age < MIN_AGE_WITH_PARENT:
            raise DressrError(
                ErrorCode.AGE_RESTRICTED,
                "Dressr is not available for users under 13.",
                status_code=403,
            )
        if (
            age < MIN_AGE_WITHOUT_PARENT
            and not consent.parental_consent_verified
        ):
            raise DressrError(
                ErrorCode.AGE_RESTRICTED,
                "Parental consent is required for users under 18.",
                status_code=403,
            )

    return consent


ConsentedUser = Annotated[UserConsent, Depends(require_consent)]
