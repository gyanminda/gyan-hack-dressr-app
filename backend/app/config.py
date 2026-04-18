from __future__ import annotations

import logging
from functools import lru_cache
from typing import Literal

from pydantic import Field, ValidationError, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


Environment = Literal["dev", "staging", "prod"]

log = logging.getLogger(__name__)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", case_sensitive=False, extra="ignore"
    )

    app_env: Environment = "dev"
    app_version: str = "1.0.0"
    port: int = 8080
    log_level: str = "info"

    database_url: str = ""

    gcp_project_id: str = ""
    gcs_bucket: str = ""
    gcs_signed_url_ttl: int = Field(default=3600, ge=60, le=3600 * 24)

    gemini_api_key: str = ""

    google_application_credentials: str = ""
    disable_auth: bool = False

    cors_origins: str = ""

    sentry_dsn: str = ""

    # Rate limits (req / hour / user unless noted)
    rate_limit_analyze_user: int = 10
    rate_limit_generate_outfits: int = 5
    rate_limit_upload_url: int = 30
    rate_limit_chat: int = 60
    rate_limit_default_per_minute: int = 120

    # Upload guardrails
    max_upload_bytes: int = 5 * 1024 * 1024

    # Retention: default false because the product auto-saves every
    # generation. Flip to true to re-enable the 7-day unsaved purge.
    retention_purge_unsaved: bool = False
    retention_generated_days: int = 7

    # Unsplash (Explore ingestion). Only required when running
    # scripts/fetch_unsplash_curated.py; the serving path doesn't need it.
    unsplash_access_key: str = ""

    @field_validator("cors_origins")
    @classmethod
    def _strip_trailing_comma(cls, v: str) -> str:
        return v.strip().rstrip(",")

    @property
    def cors_origin_list(self) -> list[str]:
        raw = self.cors_origins.strip()
        if not raw:
            return []
        if raw == "*":
            return ["*"]
        return [o.strip() for o in raw.split(",") if o.strip()]

    @property
    def is_prod(self) -> bool:
        return self.app_env == "prod"

    @property
    def is_dev(self) -> bool:
        return self.app_env == "dev"

    def assert_prod_safe(self) -> None:
        """Refuse to boot in prod with any dangerous combination.

        Called once at app startup from main.py. Raises RuntimeError with a
        concatenated list of every violation so ops sees all fixes at once.
        """
        if not self.is_prod:
            return

        violations: list[str] = []

        if self.disable_auth:
            violations.append("DISABLE_AUTH=true is forbidden in prod")

        if not self.gemini_api_key:
            violations.append("GEMINI_API_KEY is required in prod")

        if not self.database_url:
            violations.append("DATABASE_URL is required in prod")

        if not self.sentry_dsn:
            violations.append("SENTRY_DSN is required in prod")

        if self.cors_origin_list == ["*"]:
            violations.append(
                "CORS_ORIGINS='*' is forbidden in prod — use an explicit allowlist"
            )

        if not self.cors_origin_list:
            violations.append("CORS_ORIGINS must be set in prod")

        if not self.gcs_bucket:
            violations.append("GCS_BUCKET is required in prod")

        if violations:
            msg = "Refusing to start: " + "; ".join(violations)
            raise RuntimeError(msg)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    try:
        s = Settings()
    except ValidationError as e:
        log.error("Invalid configuration: %s", e)
        raise

    # Resolve any `sm://<secret-name>` references. No-op if none present.
    try:
        from app.secrets_loader import resolve_secret_refs

        resolve_secret_refs(s)
    except Exception:
        # Surface the real error to stderr; callers decide whether to
        # keep booting (staging maybe, prod never).
        log.exception("secret resolution failed")
        if s.app_env == "prod":
            raise

    return s
