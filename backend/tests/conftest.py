"""Shared pytest fixtures.

Every test runs against an in-memory SQLite database with all Postgres-
specific column types shimmed to SQLite-compatible ones. Routes never
see the difference — the ORM is the abstraction boundary.

External services (Gemini, GCS, Firebase) are mocked at their module
boundary. Tests never hit the network.
"""
from __future__ import annotations

import os
from collections.abc import AsyncIterator
from typing import Any
from unittest.mock import AsyncMock, MagicMock

# Force dev env and a throwaway DB URL before any app module imports
# settings. SQLite here is only for bootstrapping Settings; the actual
# test engine is built in the fixtures below with JSONB shimmed.
os.environ.setdefault("APP_ENV", "dev")
os.environ.setdefault("DISABLE_AUTH", "true")
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ.setdefault("CORS_ORIGINS", "http://localhost")
os.environ.setdefault("GEMINI_API_KEY", "test-key")
os.environ.setdefault("GCS_BUCKET", "test-bucket")
os.environ.setdefault("GCP_PROJECT_ID", "test-project")

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

# SQLAlchemy Postgres JSONB → SQLite JSON shim. Keep local so we can
# undo if pytest runs in a different order.
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.sqlite.base import SQLiteTypeCompiler
from sqlalchemy import types as satypes


def _compile_jsonb_as_json(self, type_, **kw):  # type: ignore[no-untyped-def]
    return "JSON"


def _compile_bigint_as_integer(self, type_, **kw):  # type: ignore[no-untyped-def]
    # SQLite only aliases rowid (and therefore autoincrements) when the
    # primary key is declared `INTEGER`, not `BIGINT`. Our ORM uses
    # BigInteger for audit_events.id; compile it as INTEGER so tests
    # can insert rows without supplying the id.
    return "INTEGER"


SQLiteTypeCompiler.visit_JSONB = _compile_jsonb_as_json  # type: ignore[attr-defined]
SQLiteTypeCompiler.visit_BIGINT = _compile_bigint_as_integer  # type: ignore[attr-defined]
SQLiteTypeCompiler.visit_big_integer = _compile_bigint_as_integer  # type: ignore[attr-defined]


@pytest.fixture(scope="session")
def anyio_backend() -> str:
    return "asyncio"


@pytest_asyncio.fixture()
async def test_engine():
    from app.db import Base
    from app import models  # noqa: F401

    engine = create_async_engine("sqlite+aiosqlite:///:memory:", future=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest_asyncio.fixture()
async def db_session(test_engine) -> AsyncIterator[AsyncSession]:
    SessionLocal = async_sessionmaker(test_engine, expire_on_commit=False)
    async with SessionLocal() as session:
        yield session


@pytest_asyncio.fixture()
async def client(test_engine, monkeypatch) -> AsyncIterator[AsyncClient]:
    # Override the app's session dependency to use our in-memory engine.
    from app.db import get_session
    from app.main import app

    SessionLocal = async_sessionmaker(test_engine, expire_on_commit=False)

    async def _get_session():
        async with SessionLocal() as s:
            yield s

    app.dependency_overrides[get_session] = _get_session

    # Stub Gemini + GCS so tests never make real calls. main.py
    # imports the gemini symbols with local aliases (gemini_analyze_user,
    # generate_outfit_descriptions, generate_outfit_image), so we have
    # to patch them there — patching app.gemini alone wouldn't reach
    # the bound module-level references.
    from app import gemini as gemini_mod
    from app import main as main_mod
    from app import storage as storage_mod

    analyze_stub = AsyncMock(
        return_value={
            "gender": "female",
            "age_bracket": "adult",
            "skin_tone": "medium",
            "body_type": "average",
            "hair_style": "long",
            "confidence": 0.9,
        }
    )
    descriptions_stub = AsyncMock(
        return_value=[
            {
                "title": "Royal blue Kanjivaram",
                "description": "Classic South Indian",
                "tags": ["Silk", "Gold"],
                "outfit_details": {"apparel": "saree", "jewelry": "choker"},
            },
        ]
    )
    image_stub = AsyncMock(return_value=b"\xff\xd8\xff\xd9")  # tiny JPEG

    monkeypatch.setattr(gemini_mod, "analyze_user", analyze_stub)
    monkeypatch.setattr(gemini_mod, "generate_outfit_descriptions", descriptions_stub)
    monkeypatch.setattr(gemini_mod, "generate_outfit_image", image_stub)

    monkeypatch.setattr(main_mod, "gemini_analyze_user", analyze_stub)
    monkeypatch.setattr(main_mod, "generate_outfit_descriptions", descriptions_stub)
    monkeypatch.setattr(main_mod, "generate_outfit_image", image_stub)
    # Storage stubs — same "patch both modules" dance as Gemini above.
    # main.py imports upload_bytes, generate_upload_signed_url,
    # public_url, and sign_url_for_display by name, so the bound
    # references there won't see a patch on app.storage alone.
    def _upload_stub(path, data, content_type=None):
        return f"https://storage.googleapis.com/test-bucket/{path}"

    def _signed_url_stub(path, content_type):
        return f"https://signed.example/{path}?sig=mock", 3600

    def _sign_display_stub(url):
        return url

    monkeypatch.setattr(storage_mod, "upload_bytes", _upload_stub)
    monkeypatch.setattr(
        storage_mod, "generate_upload_signed_url", _signed_url_stub
    )
    monkeypatch.setattr(storage_mod, "sign_url_for_display", _sign_display_stub)

    monkeypatch.setattr(main_mod, "upload_bytes", _upload_stub)
    monkeypatch.setattr(
        main_mod, "generate_upload_signed_url", _signed_url_stub
    )
    monkeypatch.setattr(main_mod, "sign_url_for_display", _sign_display_stub)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c

    app.dependency_overrides.clear()


@pytest.fixture()
def auth_headers() -> dict[str, str]:
    """Headers that satisfy the DISABLE_AUTH=true dev bypass."""
    return {"Authorization": "Bearer dev-mock-token"}
