"""Tests for the prod-safety config guards.

These assertions encode the core rule from CLAUDE.md: the backend
must refuse to boot in prod with any dangerous combination.
"""
from __future__ import annotations

import pytest

from app.config import Settings


def _prod(**overrides: object) -> Settings:
    base = {
        "app_env": "prod",
        "disable_auth": False,
        "gemini_api_key": "real-key",
        "database_url": "postgresql+asyncpg://x:y@h/db",
        "sentry_dsn": "https://sentry.test/123",
        "cors_origins": "https://dressr.app",
        "gcs_bucket": "dressr-prod",
    }
    base.update(overrides)
    return Settings(**base)


def test_prod_safe_with_all_good() -> None:
    _prod().assert_prod_safe()  # should not raise


def test_prod_refuses_disable_auth() -> None:
    with pytest.raises(RuntimeError, match="DISABLE_AUTH"):
        _prod(disable_auth=True).assert_prod_safe()


def test_prod_refuses_wildcard_cors() -> None:
    with pytest.raises(RuntimeError, match="CORS_ORIGINS='\\*'"):
        _prod(cors_origins="*").assert_prod_safe()


def test_prod_refuses_missing_gemini() -> None:
    with pytest.raises(RuntimeError, match="GEMINI_API_KEY"):
        _prod(gemini_api_key="").assert_prod_safe()


def test_prod_refuses_missing_db_url() -> None:
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        _prod(database_url="").assert_prod_safe()


def test_prod_refuses_missing_sentry() -> None:
    with pytest.raises(RuntimeError, match="SENTRY_DSN"):
        _prod(sentry_dsn="").assert_prod_safe()


def test_prod_refuses_missing_cors() -> None:
    with pytest.raises(RuntimeError, match="CORS_ORIGINS must be set"):
        _prod(cors_origins="").assert_prod_safe()


def test_dev_ignores_all_guards() -> None:
    dev = Settings(
        app_env="dev",
        disable_auth=True,
        cors_origins="*",
        database_url="",
        gemini_api_key="",
        sentry_dsn="",
    )
    dev.assert_prod_safe()  # no-op in dev
