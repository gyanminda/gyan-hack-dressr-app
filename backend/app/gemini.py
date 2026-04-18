from __future__ import annotations

import asyncio
import json
import logging
import re
from functools import lru_cache
from typing import Any

import httpx

from app.config import get_settings
from app.errors import DressrError, ErrorCode
from app.prompts import (
    STYLIST_CHAT_SYSTEM_PROMPT,
    USER_ANALYSIS_PROMPT,
    image_generation_prompt,
    outfit_description_prompt,
)

log = logging.getLogger("dressr.gemini")

TEXT_MODEL = "gemini-2.5-flash"
IMAGE_MODEL = "gemini-2.5-flash-image"


def _require_api_key() -> str:
    key = get_settings().gemini_api_key
    if not key:
        raise DressrError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "Gemini not configured — set GEMINI_API_KEY in env",
            status_code=503,
        )
    return key


@lru_cache(maxsize=1)
def _genai_client():
    try:
        from google import genai  # type: ignore
    except ImportError:  # pragma: no cover
        raise DressrError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "google-genai not installed",
            status_code=503,
        )
    return genai.Client(api_key=_require_api_key())


async def _fetch_image(url: str) -> tuple[bytes, str]:
    """Fetch an image we already have, via the right auth path.

    Bucket-hosted URLs (the common case — user uploads land there)
    are downloaded via the GCS client with service-account auth,
    because GCS uniform-access objects return 403 to anonymous GETs.

    External URLs fall through to plain httpx. In prod the SSRF
    validator rejects those before we get here, but keeping the
    fallback lets tests + curated-content flows work.
    """
    from app import storage as storage_mod

    object_path = storage_mod.object_path_from_url(url)
    if object_path is not None:
        return await asyncio.to_thread(storage_mod.download_bytes, object_path)

    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(url)
    if resp.status_code != 200:
        raise DressrError(
            ErrorCode.INVALID_INPUT,
            f"Could not fetch source photo ({resp.status_code})",
            status_code=400,
        )
    content_type = resp.headers.get("content-type", "image/jpeg")
    return resp.content, content_type


def _strip_json_fence(text: str) -> str:
    t = text.strip()
    if t.startswith("```"):
        t = re.sub(r"^```(?:json)?\s*", "", t)
        t = re.sub(r"\s*```$", "", t)
    return t.strip()


def _extract_text(response: Any) -> str:
    if getattr(response, "text", None):
        return response.text
    try:
        parts = response.candidates[0].content.parts  # type: ignore[attr-defined]
        for p in parts:
            t = getattr(p, "text", None)
            if t:
                return t
    except Exception:
        pass
    return ""


async def analyze_user(photo_url: str) -> dict[str, Any]:
    client = _genai_client()
    img_bytes, mime_type = await _fetch_image(photo_url)

    def _run() -> str:
        from google.genai import types  # type: ignore

        response = client.models.generate_content(
            model=TEXT_MODEL,
            contents=[
                types.Part.from_bytes(data=img_bytes, mime_type=mime_type),
                USER_ANALYSIS_PROMPT,
            ],
        )
        return _extract_text(response)

    raw = await asyncio.to_thread(_run)
    raw = _strip_json_fence(raw)
    if not raw:
        raise DressrError(ErrorCode.GENERATION_FAILED, "Empty response from Gemini", 500)

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        log.warning("analyze_user non-JSON response: %s", raw[:200])
        raise DressrError(
            ErrorCode.GENERATION_FAILED, "Gemini did not return valid JSON", 500
        )

    if isinstance(data, dict) and "error" in data:
        err = data["error"]
        if err == "NO_FACE_DETECTED":
            raise DressrError(
                ErrorCode.NO_FACE_DETECTED,
                "We couldn't detect a face. Try again with better lighting.",
                400,
            )
        if err == "MULTIPLE_FACES":
            raise DressrError(
                ErrorCode.MULTIPLE_FACES,
                "We detected multiple people. Upload a solo photo.",
                400,
            )
        raise DressrError(ErrorCode.GENERATION_FAILED, f"Analysis error: {err}", 500)

    return data


async def generate_outfit_descriptions(
    *,
    gender: str,
    age_bracket: str,
    skin_tone: str,
    body_type: str | None,
    event: str,
    style: str,
    count: int,
) -> list[dict[str, Any]]:
    client = _genai_client()
    prompt = outfit_description_prompt(
        gender=gender,
        age_bracket=age_bracket,
        skin_tone=skin_tone,
        body_type=body_type,
        event=event,
        style=style,
        count=count,
    )

    def _run() -> str:
        response = client.models.generate_content(
            model=TEXT_MODEL,
            contents=[prompt],
        )
        return _extract_text(response)

    raw = await asyncio.to_thread(_run)
    raw = _strip_json_fence(raw)
    if not raw:
        raise DressrError(ErrorCode.GENERATION_FAILED, "Empty response from Gemini", 500)

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        log.warning("descriptions non-JSON response: %s", raw[:200])
        raise DressrError(
            ErrorCode.GENERATION_FAILED, "Gemini did not return valid JSON", 500
        )

    if not isinstance(data, list):
        raise DressrError(
            ErrorCode.GENERATION_FAILED, "Expected a JSON array of outfits", 500
        )
    return data[:count]


async def chat_reply(messages: list[dict[str, str]]) -> str:
    """Stateless chat turn: takes the full conversation history and
    returns the assistant's next reply. Client holds the thread.

    Uses Gemini's `system_instruction` for the stylist persona and
    maps our ('user' | 'assistant') roles to Gemini's ('user' |
    'model') role labels.
    """
    client = _genai_client()

    def _run() -> str:
        from google.genai import types  # type: ignore

        contents = [
            types.Content(
                role="model" if m["role"] == "assistant" else "user",
                parts=[types.Part.from_text(text=m["content"])],
            )
            for m in messages
        ]
        response = client.models.generate_content(
            model=TEXT_MODEL,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=STYLIST_CHAT_SYSTEM_PROMPT,
                # Keep replies tight; chat UI doesn't need essays.
                max_output_tokens=600,
                temperature=0.7,
            ),
        )
        return _extract_text(response)

    text = await asyncio.to_thread(_run)
    text = text.strip()
    if not text:
        raise DressrError(
            ErrorCode.GENERATION_FAILED, "Empty response from Gemini", 502
        )
    return text


async def generate_outfit_image(
    *, photo_url: str, outfit_details: dict[str, Any]
) -> bytes:
    client = _genai_client()
    img_bytes, mime_type = await _fetch_image(photo_url)

    prompt = image_generation_prompt(
        apparel=outfit_details.get("apparel", ""),
        jewelry=outfit_details.get("jewelry", "None"),
        footwear=outfit_details.get("footwear", ""),
        accessories=outfit_details.get("accessories", ""),
        setting=outfit_details.get("setting", "clean neutral studio background"),
    )

    def _run() -> bytes:
        from google.genai import types  # type: ignore

        response = client.models.generate_content(
            model=IMAGE_MODEL,
            contents=[
                types.Part.from_bytes(data=img_bytes, mime_type=mime_type),
                prompt,
            ],
        )
        for cand in getattr(response, "candidates", []) or []:
            parts = getattr(getattr(cand, "content", None), "parts", []) or []
            for p in parts:
                inline = getattr(p, "inline_data", None)
                if inline and getattr(inline, "data", None):
                    return inline.data
        raise DressrError(
            ErrorCode.GENERATION_FAILED,
            "No image bytes returned by Gemini",
            500,
        )

    return await asyncio.to_thread(_run)
