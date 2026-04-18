"""baseline — outfits + saved_outfits

This is the schema frozen at the start of the hardening phase
(replaces create_all on boot). Apply to a fresh database with
`alembic upgrade head`; for the existing dev DB that already has
these tables, run `alembic stamp head` to mark it current.

Revision ID: 5dd07ebb10ee
Revises:
Create Date: 2026-04-17 18:31:58.935609
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "5dd07ebb10ee"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "outfits",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("is_curated", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("user_id", sa.String(length=128), nullable=True),
        sa.Column("creator_handle", sa.String(length=64), nullable=True),
        sa.Column("image_url", sa.Text(), nullable=False),
        sa.Column("source_photo_url", sa.Text(), nullable=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("tags", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("outfit_details", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("event", sa.String(length=32), nullable=False),
        sa.Column("style", sa.String(length=32), nullable=False),
        sa.Column("user_attributes", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_outfits_user_id", "outfits", ["user_id"])
    op.create_index("ix_outfits_event", "outfits", ["event"])
    op.create_index("ix_outfits_curated_event", "outfits", ["is_curated", "event"])
    op.create_index("ix_outfits_user_created", "outfits", ["user_id", "created_at"])

    op.create_table(
        "saved_outfits",
        sa.Column("user_id", sa.String(length=128), primary_key=True),
        sa.Column(
            "outfit_id",
            sa.String(length=64),
            sa.ForeignKey("outfits.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "saved_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "ix_saved_user_saved_at", "saved_outfits", ["user_id", "saved_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_saved_user_saved_at", table_name="saved_outfits")
    op.drop_table("saved_outfits")
    op.drop_index("ix_outfits_user_created", table_name="outfits")
    op.drop_index("ix_outfits_curated_event", table_name="outfits")
    op.drop_index("ix_outfits_event", table_name="outfits")
    op.drop_index("ix_outfits_user_id", table_name="outfits")
    op.drop_table("outfits")
