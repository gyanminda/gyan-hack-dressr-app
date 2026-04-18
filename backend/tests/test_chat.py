"""Route tests for /v1/chat."""
from __future__ import annotations

from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient

from app.errors import DressrError, ErrorCode


@pytest.mark.asyncio
async def test_chat_happy_path(
    client: AsyncClient, auth_headers: dict[str, str], monkeypatch
) -> None:
    stub = AsyncMock(return_value="Try a pastel linen kurta with tan loafers.")
    from app import main as main_mod

    monkeypatch.setattr(main_mod, "chat_reply", stub)

    resp = await client.post(
        "/v1/chat",
        headers=auth_headers,
        json={
            "messages": [
                {"role": "user", "content": "What should I wear to a beach wedding?"},
            ],
        },
    )
    assert resp.status_code == 200
    assert resp.json() == {"reply": "Try a pastel linen kurta with tan loafers."}
    stub.assert_awaited_once()


@pytest.mark.asyncio
async def test_chat_rejects_empty_messages(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    resp = await client.post(
        "/v1/chat", headers=auth_headers, json={"messages": []}
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_chat_last_message_must_be_user(
    client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    resp = await client.post(
        "/v1/chat",
        headers=auth_headers,
        json={
            "messages": [
                {"role": "user", "content": "hi"},
                {"role": "assistant", "content": "hello"},
            ],
        },
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_chat_surfaces_gemini_failure(
    client: AsyncClient, auth_headers: dict[str, str], monkeypatch
) -> None:
    async def _boom(*_args, **_kwargs):
        raise DressrError(ErrorCode.GENERATION_FAILED, "Empty response from Gemini", 502)

    from app import main as main_mod

    monkeypatch.setattr(main_mod, "chat_reply", _boom)

    resp = await client.post(
        "/v1/chat",
        headers=auth_headers,
        json={"messages": [{"role": "user", "content": "hi"}]},
    )
    assert resp.status_code == 502
    assert resp.json()["error"]["code"] == str(ErrorCode.GENERATION_FAILED)
