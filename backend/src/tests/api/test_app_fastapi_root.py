"""Phase 2 — FastAPI root + ``/api/v1`` skeleton (TDD contract).

Verifies the drop-in root swap ``Starlette() -> FastAPI()``, an empty
versioned JSON surface (``/api/v1/health`` + OpenAPI), the Phase-2 auth stub
that keeps ``/api/v1`` closed until Phase 3 (RT5), scoped JSON error handling
(console stays byte-identical), and the RT17 behavior test: the HTMX console
still renders and round-trips a CSRF-gated POST on the FastAPI root.

Transport uses ``httpx.ASGITransport`` WITHOUT lifespan, mirroring
``tests/test_web_console_shell.py``; ``base_url`` is https so the Secure
session cookie round-trips in the jar.
"""

from __future__ import annotations

import asyncio
import re

import httpx
import pytest
from fastapi import FastAPI
from starlette.applications import Starlette  # noqa: F401  (documents the pre-swap root)
from starlette.testclient import TestClient

from row_bot.api import mount as mount_api
from row_bot.web import readiness, register

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


@pytest.fixture(autouse=True)
def _stub_readiness(monkeypatch):
    # GET / renders the Overview board, which would run the real readiness
    # checks and populate the module-global card cache — leaking into
    # test_web_overview's timeout-fallback test. Stub the board inputs (mirrors
    # tests/test_web_console_shell.py) so the cache stays untouched.
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(
        readiness,
        "next_steps",
        lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []},
    )


def _run(coro):
    return asyncio.run(coro)


def _client(app, host: str = "127.0.0.1") -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=app, client=(host, 0))
    return httpx.AsyncClient(transport=transport, base_url="https://testserver")


# ── Root swap + /api/v1 surface on the production app ───────────────────────


def test_production_root_app_is_fastapi():
    """The root ASGI app swapped Starlette -> FastAPI (drop-in subclass)."""
    import row_bot.app as A

    assert isinstance(A.app, FastAPI)


def test_api_v1_health_returns_ok():
    import row_bot.app as A

    async def go():
        async with _client(A.app) as c:
            return await c.get("/api/v1/health")

    resp = _run(go())
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}
    assert resp.headers["content-type"].startswith("application/json")


def test_api_v1_openapi_lists_health_without_root_docs():
    """OpenAPI served at /api/v1/openapi.json lists /health; no stray /docs."""
    import row_bot.app as A

    async def go():
        async with _client(A.app) as c:
            spec = await c.get("/api/v1/openapi.json")
            docs = await c.get("/docs")
            redoc = await c.get("/redoc")
            return spec, docs, redoc

    spec, docs, redoc = _run(go())
    assert spec.status_code == 200
    assert "/api/v1/health" in spec.json()["paths"]
    # /docs and /redoc disabled so no unauthenticated API browser leaks at root.
    assert docs.status_code == 404
    assert redoc.status_code == 404


# ── RT5: /api/v1 gate is real JWT auth (Phase 3) ─────────────────────────────
# The Phase 2 stub dependency is gone; every protected /api/v1/* route is now
# JWT-gated. The full 401/expired/revoked/malformed contract lives in
# tests/api/test_auth.py (Phase 3).


# ── Errors: console 500 byte-identical (RT17); /api/v1 JSON via built-ins ────


def test_console_unhandled_exception_is_byte_identical():
    """RT17: an unhandled console exception returns the SAME 500 the pre-swap
    Starlette root did — ``text/plain "Internal Server Error"`` — not an empty
    body. A global ``add_exception_handler(Exception, ...)`` hijacks
    ``ServerErrorMiddleware`` (it claims any handler keyed under ``Exception``/
    ``500`` and routes the re-raise away from SEM's default renderer), which
    would break this invariant; P2 installs no such handler, so SEM renders the
    default. (Scoped JSON-5xx deferred to P5/P6 — see ``api/__init__.py``.)
    """
    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    mount_api(app)

    async def _console_boom(_request):  # noqa: ANN202
        raise RuntimeError("console boom")

    app.add_route("/boom-console", _console_boom, methods=["GET"])

    # raise_server_exceptions=False surfaces the emitted 500 instead of letting
    # SEM's test-mode re-raise propagate to the client.
    resp = TestClient(app, raise_server_exceptions=False).get("/boom-console")
    assert resp.status_code == 500
    assert resp.headers["content-type"] == "text/plain; charset=utf-8"
    assert resp.text == "Internal Server Error"


def test_api_v1_returns_json_for_builtin_errors():
    """FastAPI built-ins return JSON for 4xx on ``/api/v1`` (an unmatched route
    -> JSON 404), independent of any custom 5xx handler. This is the load-bearing
    JSON error handling for the API surface."""
    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    mount_api(app)

    resp = TestClient(app).get("/api/v1/does-not-exist")
    assert resp.status_code == 404
    assert resp.headers["content-type"].startswith("application/json")
    assert resp.json() == {"detail": "Not Found"}


# ── RT17: HTMX console still byte-identical on the FastAPI root ──────────────


@pytest.fixture
def console_app():
    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    register(app)
    return app


def test_console_root_renders_on_fastapi(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    resp = _run(go())
    assert resp.status_code == 200
    assert 'id="rail"' in resp.text
    assert 'name="rb-csrf-token"' in resp.text
    assert any(c.name == "session" for c in resp.cookies.jar)


def test_console_unsafe_post_round_trips_csrf_on_fastapi(console_app):
    """RT17: a real CSRF-gated console POST succeeds on the FastAPI root."""
    async def go():
        async with _client(console_app) as c:
            home = await c.get("/")
            token = _CSRF_RE.search(home.text).group(1)
            return await c.post(
                "/onboarding/mark",
                data={"step": "model", "skipped": "1"},
                headers={
                    "X-CSRFToken": token,
                    "Origin": "https://testserver",
                    "Referer": "https://testserver/",
                },
            )

    resp = _run(go())
    # 200 = the CSRF gate accepted the request (a rejection is 403). The handler
    # always re-renders 200, valid step or not.
    assert resp.status_code == 200
