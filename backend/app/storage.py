from __future__ import annotations

import logging
import mimetypes
import os
import uuid
from datetime import timedelta
from functools import lru_cache
from typing import Final

from app.config import get_settings
from app.errors import DressrError, ErrorCode

log = logging.getLogger("dressr.storage")

UPLOAD_PREFIX: Final[str] = "uploads"
GENERATED_PREFIX: Final[str] = "generated"


@lru_cache(maxsize=1)
def _client():
    try:
        from google.cloud import storage as gcs  # type: ignore
    except ImportError:  # pragma: no cover
        raise DressrError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "google-cloud-storage not installed",
            status_code=503,
        )
    settings = get_settings()
    if not settings.gcs_bucket:
        raise DressrError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "GCS not configured — set GCS_BUCKET in env",
            status_code=503,
        )
    project = settings.gcp_project_id or None
    return gcs.Client(project=project)


def _bucket():
    settings = get_settings()
    return _client().bucket(settings.gcs_bucket)


def public_url(object_path: str) -> str:
    settings = get_settings()
    return f"https://storage.googleapis.com/{settings.gcs_bucket}/{object_path}"


def build_upload_object_path(user_id: str, filename: str) -> str:
    ext = os.path.splitext(filename)[1].lower() or ".jpg"
    ext = ext if ext in {".jpg", ".jpeg", ".png", ".webp"} else ".jpg"
    return f"{UPLOAD_PREFIX}/{user_id}/{uuid.uuid4().hex}{ext}"


def build_generated_object_path(user_id: str, outfit_id: str) -> str:
    return f"{GENERATED_PREFIX}/{user_id}/{outfit_id}.jpg"


def build_curated_object_path(*, event: str, style: str, photo_id: str) -> str:
    """Curated inspiration images — e.g. Unsplash ingestion. Path is
    stable and content-addressable so re-ingesting the same photo
    overwrites in place.
    """
    safe_photo = "".join(c for c in photo_id if c.isalnum() or c in "-_")
    return f"curated/{event}_{style}_{safe_photo}.jpg"


def generate_upload_signed_url(
    object_path: str, content_type: str
) -> tuple[str, int]:
    settings = get_settings()
    blob = _bucket().blob(object_path)
    ttl = settings.gcs_signed_url_ttl
    try:
        url = blob.generate_signed_url(
            version="v4",
            expiration=timedelta(seconds=ttl),
            method="PUT",
            content_type=content_type,
        )
    except Exception as e:
        log.exception("signed URL generation failed")
        raise DressrError(
            ErrorCode.INTERNAL_ERROR,
            f"Could not generate upload URL: {e}",
            status_code=500,
        )
    return url, ttl


def upload_bytes(
    object_path: str,
    data: bytes,
    content_type: str | None = None,
) -> str:
    if content_type is None:
        content_type = mimetypes.guess_type(object_path)[0] or "image/jpeg"
    blob = _bucket().blob(object_path)
    try:
        blob.upload_from_string(data, content_type=content_type)
    except Exception as e:
        log.exception("GCS upload failed")
        raise DressrError(
            ErrorCode.INTERNAL_ERROR,
            f"Failed to upload image: {e}",
            status_code=500,
        )
    return public_url(object_path)


def object_path_from_url(url: str) -> str | None:
    """Extract the object path from a URL that lives in our bucket.

    Returns None when the URL points somewhere else (e.g. picsum for
    curated dev seeds, or an external reference). Strips any query
    string so signed-URL round-trips are idempotent.
    """
    settings = get_settings()
    if not settings.gcs_bucket:
        return None
    prefix = f"https://storage.googleapis.com/{settings.gcs_bucket}/"
    if not url.startswith(prefix):
        return None
    tail = url[len(prefix) :]
    return tail.split("?", 1)[0]


def download_bytes(object_path: str) -> tuple[bytes, str]:
    """Read an object from the bucket using the service-account auth path.

    Used by the Gemini wrappers to feed photos into analysis /
    generation without relying on the object being publicly readable.
    Public GETs on GCS objects with uniform bucket access return 403 by
    default, so backend-to-backend downloads always go this way.
    """
    blob = _bucket().blob(object_path)
    try:
        blob.reload()  # fetches metadata including content_type
        data = blob.download_as_bytes()
    except Exception as e:
        log.exception("GCS download failed for %s", object_path)
        raise DressrError(
            ErrorCode.INVALID_INPUT,
            f"Could not fetch source photo: {e}",
            status_code=400,
        )
    return data, blob.content_type or "image/jpeg"


def generate_download_signed_url(
    object_path: str, ttl: int | None = None
) -> str:
    """Short-lived signed GET URL for a private bucket object.

    Used when returning image_urls to clients — the raw public URL
    returns 403 because uploaded objects inherit bucket-default
    (private) access.
    """
    settings = get_settings()
    seconds = ttl or settings.gcs_signed_url_ttl
    blob = _bucket().blob(object_path)
    return blob.generate_signed_url(
        version="v4",
        expiration=timedelta(seconds=seconds),
        method="GET",
    )


def sign_url_for_display(url: str) -> str:
    """Convert a bucket-hosted URL into a signed GET URL; pass-through otherwise.

    Curated outfits sometimes point at external hosts (picsum.photos
    in dev), which are already public — those come back unchanged.
    Anything under our GCS bucket gets re-signed with a 1-hour TTL so
    <Image> on the client can actually display it.
    """
    path = object_path_from_url(url)
    if path is None:
        return url
    try:
        return generate_download_signed_url(path)
    except Exception as e:
        log.warning("sign_url_for_display failed for %s: %s", path, e)
        return url
