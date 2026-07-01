"""Shared harness for ``/api/v1`` contract tests (Phase 4).

Centralizes the app + transport + auth setup that ``test_auth.py`` and
``test_app_fastapi_root.py`` each inlined, so per-resource contract tests under
``tests/api/contracts/`` can assert endpoint shape, the JWT gate, and the
response Pydantic schema without re-deriving it. This is the harness P5/P6
vertical slices reuse; the M0.5 ``GET /api/v1/status`` slice is the living
template (Deep Review D5 / RT11 — no all-96-tests waterfall).

Transport mirrors the existing api tests: ``httpx.ASGITransport`` without
lifespan, ``base_url`` https so a Secure cookie round-trips in the jar.

Fixtures here are **non-autouse** so they never collide with the test-local
``_isolated_auth`` autouse fixture in ``test_auth.py``.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator

import httpx
import pytest
from fastapi import FastAPI

from row_bot.api import auth as api_auth
from row_bot.api import mount as mount_api
from row_bot.api import rate_limit as api_rate_limit

# Deterministic test signing secret + CORS origin. The app decodes with the same
# env secret, so a token minted here validates against require_api_auth.
TEST_SECRET = "test-signing-secret-not-for-production-0123456789"
TEST_ORIGIN = "https://testserver"


def run(coro):
    """Drive an async coroutine to completion (mirrors the inline ``_run``)."""
    return asyncio.run(coro)


def make_api_app() -> FastAPI:
    """A bare FastAPI root with the ``/api/v1`` surface mounted (no /docs).

    Mirrors the production root (``app.py``): OpenAPI served at
    ``/api/v1/openapi.json`` so contract tests can assert a route is published;
    ``/docs`` + ``/redoc`` stay off so no API browser leaks.
    """
    app = FastAPI(openapi_url="/api/v1/openapi.json", docs_url=None, redoc_url=None)
    mount_api(app)
    return app


def async_client(app: FastAPI, host: str = "127.0.0.1") -> httpx.AsyncClient:
    """An httpx client over the app via ASGITransport (loopback peer by default)."""
    transport = httpx.ASGITransport(app=app, client=(host, 0))
    return httpx.AsyncClient(transport=transport, base_url=TEST_ORIGIN)


@pytest.fixture
def api_env(monkeypatch, tmp_path) -> Iterator[None]:
    """Isolated JWT secret + token DB + rate limiter for one test.

    Sets the same env the production auth layer reads, and resets the in-process
    auth/rate-limit caches before and after so tests cannot leak state. The token
    store lazy-creates its schema on first write (``_open`` runs CREATE TABLE IF
    NOT EXISTS), so pointing ``ROW_BOT_DATA_DIR`` at ``tmp_path`` is sufficient.
    """
    monkeypatch.setenv("ROW_BOT_JWT_SECRET", TEST_SECRET)
    monkeypatch.setenv("ROW_BOT_API_CORS_ORIGINS", TEST_ORIGIN)
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("ROW_BOT_AUTH_RATE_LIMIT", "1000/3600")  # effectively off
    api_auth.reset_for_tests()
    api_rate_limit.reset_for_tests()
    yield
    api_auth.reset_for_tests()
    api_rate_limit.reset_for_tests()


@pytest.fixture
def api_app(api_env) -> FastAPI:
    """A mounted ``/api/v1`` app with isolated auth env (one per test)."""
    return make_api_app()


@pytest.fixture
def auth_headers(api_env) -> dict[str, str]:
    """``Authorization: Bearer <jwt>`` for a freshly minted access token.

    Mints in-process (no HTTP round-trip) — the token is signed with the same
    ``TEST_SECRET`` the app decodes with, so ``require_api_auth`` accepts it.
    """
    pair = api_auth.mint_token_pair()
    return {"Authorization": f"Bearer {pair['access_token']}"}
