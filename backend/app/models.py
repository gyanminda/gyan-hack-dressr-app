from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class Outfit(Base):
    __tablename__ = "outfits"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)

    is_curated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    user_id: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    creator_handle: Mapped[str | None] = mapped_column(String(64), nullable=True)

    image_url: Mapped[str] = mapped_column(Text, nullable=False)
    source_photo_url: Mapped[str | None] = mapped_column(Text, nullable=True)

    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    tags: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    outfit_details: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)

    event: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    style: Mapped[str] = mapped_column(String(32), nullable=False)

    user_attributes: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    saves: Mapped[list["SavedOutfit"]] = relationship(
        back_populates="outfit", cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_outfits_curated_event", "is_curated", "event"),
        Index("ix_outfits_user_created", "user_id", "created_at"),
    )


class SavedOutfit(Base):
    __tablename__ = "saved_outfits"

    user_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    outfit_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("outfits.id", ondelete="CASCADE"),
        primary_key=True,
    )
    saved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    outfit: Mapped[Outfit] = relationship(back_populates="saves")

    __table_args__ = (
        Index("ix_saved_user_saved_at", "user_id", "saved_at"),
    )


class UserProfile(Base):
    """App-level per-user settings (avatar, display overrides, future prefs).

    Firebase is the source of truth for identity (uid, email, name). This
    table holds only the things the app owns — today just the avatar_url
    the user picked in-app. Row is created on first write, not at signup.
    """

    __tablename__ = "user_profiles"

    user_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class UserConsent(Base):
    """Explicit consent to process the user's face photos + generate likenesses.

    Captured on the consent screen before first photo capture. Required
    for /v1/analyze-user and /v1/generate-outfits. Revocation clears
    `revoked_at` and blocks future generation (but doesn't auto-delete
    already-generated content — the user triggers that via
    DELETE /v1/me).
    """

    __tablename__ = "user_consents"

    user_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    consented_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    consent_version: Mapped[str] = mapped_column(String(16), nullable=False)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    parental_consent_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(Text, nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class AuditEvent(Base):
    """Append-only audit log for consent changes, exports, deletions, and admin actions.

    Required for DPDP / GDPR / BIPA compliance. Retained indefinitely
    even after the related user_id is hard-deleted (id is kept as an
    opaque string; no PII stored in `metadata` by default).
    """

    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(128), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    # Python-side default=dict is the primary default for ORM inserts.
    # The Postgres migration also carries `'{}'::jsonb` as a server-side
    # default for belt-and-braces and for raw SQL writers; we don't
    # declare it at the ORM level so SQLite tests can create the table
    # without hitting the Postgres-only `::jsonb` cast.
    metadata_: Mapped[dict] = mapped_column(
        "metadata",
        JSONB,
        nullable=False,
        default=dict,
    )
    request_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        Index("ix_audit_user_time", "user_id", "created_at"),
        Index("ix_audit_event_time", "event_type", "created_at"),
    )


class ParentalConsentRequest(Base):
    """Parental consent verification row.

    Lifecycle:
    1. Child (age 13–17) submits their parent's email via POST
       /v1/me/parental-verification/start. We insert a row with a 24h
       TTL and email the parent a link with the raw token.
    2. Parent clicks the link → GET /v1/public/parental-verification/{token}
       marks `verified_at` on the row AND sets
       user_consents.parental_consent_verified=true.
    3. Requests past their `expires_at` are deleted by the nightly
       retention sweep.

    We store only a SHA-256 hash of the token; the raw token lives only
    in the email and the parent's clipboard.
    """

    __tablename__ = "parental_consent_requests"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    parent_email: Mapped[str] = mapped_column(String(255), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    sent_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    verified_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)


class PendingDeletion(Base):
    """Soft-delete queue. Account is purged after `scheduled_for` elapses.

    Gives a 30-day grace window for users to change their mind (App
    Store guideline + GDPR best practice). During the grace window:
      - login is blocked
      - all endpoints return 410 Gone for the user
      - a nightly job purges rows whose `scheduled_for` is in the past
        and writes an `account.deleted` audit event.
    """

    __tablename__ = "pending_deletions"

    user_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    scheduled_for: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    reason: Mapped[str | None] = mapped_column(String(64), nullable=True)
