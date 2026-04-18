"""Resolve settings from Google Secret Manager in prod.

Cloud Run can inject Secret Manager values as environment variables
natively via `--set-secrets VAR=secret:latest`, so this module is not
strictly required. But it lets us:

1. Resolve secrets at app startup without re-deploying the service to
   rotate them (useful for DB URL rotations on Aiven).
2. Reference secrets by a `sm://<secret-name>` URI inside .env values,
   so the same config layer works locally, in staging (plain values),
   and in prod (Secret Manager refs) — the env file stays environment-
   agnostic and the resolution happens once per boot.

Usage:
    .env / Cloud Run env:
        DATABASE_URL=sm://dressr-db-url
        GEMINI_API_KEY=sm://gemini-api-key

    app/config.py calls `resolve_secret_refs(settings)` before
    assert_prod_safe() runs.
"""
from __future__ import annotations

import logging
import os
from functools import lru_cache

log = logging.getLogger(__name__)

SECRET_URI_SCHEME = "sm://"

_SECRET_FIELDS = (
    "database_url",
    "gemini_api_key",
    "sentry_dsn",
)


@lru_cache(maxsize=1)
def _client():
    try:
        from google.cloud import secretmanager  # type: ignore
    except ImportError as e:
        raise RuntimeError(
            "google-cloud-secret-manager is not installed. "
            "Add it to requirements.txt before using sm:// references."
        ) from e
    return secretmanager.SecretManagerServiceClient()


def _resolve_one(reference: str, project_id: str) -> str:
    """Given `sm://secret-name` (optionally `secret-name/version`), return
    the payload. `version` defaults to `latest`.
    """
    assert reference.startswith(SECRET_URI_SCHEME), reference
    name = reference[len(SECRET_URI_SCHEME) :]
    if "/" in name:
        secret_id, version = name.split("/", 1)
    else:
        secret_id, version = name, "latest"

    full = f"projects/{project_id}/secrets/{secret_id}/versions/{version}"
    resp = _client().access_secret_version(name=full)
    return resp.payload.data.decode("utf-8").strip()


def resolve_secret_refs(settings) -> None:
    """Mutates `settings` in place, replacing any `sm://` value with the
    resolved secret.

    Must be called after Settings() is constructed and before
    `assert_prod_safe()`. No-op if no field uses the scheme.
    """
    project_id = settings.gcp_project_id or os.getenv("GCP_PROJECT_ID", "")

    for field in _SECRET_FIELDS:
        raw = getattr(settings, field, "")
        if not isinstance(raw, str) or not raw.startswith(SECRET_URI_SCHEME):
            continue
        if not project_id:
            raise RuntimeError(
                f"Cannot resolve {raw} — GCP_PROJECT_ID is empty. "
                "Set it in env before using sm:// references."
            )
        try:
            value = _resolve_one(raw, project_id)
        except Exception as e:
            # Never log the attempted reference in case it reveals a
            # secret name; log only the field + project.
            log.error(
                "secret manager lookup failed for field=%s project=%s: %s",
                field,
                project_id,
                e,
            )
            raise
        setattr(settings, field, value)
        log.info("resolved secret for field=%s", field)
