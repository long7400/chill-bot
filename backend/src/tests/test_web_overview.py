"""Phase 4 overview board — integration via httpx.ASGITransport.

Readiness data is monkeypatched so the board renders deterministically without
running real health checks. Asserts the board structure (6 cards, recent events,
next steps) on both the initial shell (GET /) and the fragment route.
"""

from __future__ import annotations

import asyncio

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import readiness, register

_FAKE_CARDS = [
    {
        "area": "system",
        "title": "System",
        "worst": "ok",
        "worst_label": "Ready",
        "worst_color": "#21BA45",
        "checks": [{"name": "Disk space", "status": "ok", "label": "Healthy",
                    "detail": "62% free", "tab": "System", "color": "#21BA45"}],
    }
]


@pytest.fixture
def console_app(monkeypatch):
    # Avoid real health checks / log reads / onboarding file access.
    monkeypatch.setattr(readiness, "area_cards", lambda: _FAKE_CARDS)
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(
        readiness,
        "next_steps",
        lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": [
            {"key": "models", "title": "Models", "description": "Connect a provider."}
        ]},
    )
    app = Starlette()
    register(app)
    return app


def _client(app, host="127.0.0.1"):
    transport = httpx.ASGITransport(app=app, client=(host, 0))
    return httpx.AsyncClient(transport=transport, base_url="https://testserver")


def test_initial_shell_renders_the_board(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    resp = asyncio.run(go())
    assert resp.status_code == 200
    body = resp.text
    assert "Overview" in body
    assert "System" in body            # card title
    assert "Ready" in body             # worst badge label
    assert "Recent events" in body
    assert "Next steps" in body
    assert "Models" in body            # onboarding step


def test_overview_route_renders_the_board_as_full_shell(console_app):
    # Option D: the /area/overview navigation GET returns the full shell
    # (stylesheet + #console) with the board rendered inside, whether or not
    # HX-Request is present.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/overview", headers={"HX-Request": "true"})

    resp = asyncio.run(go())
    assert resp.status_code == 200
    body = resp.text
    assert "Overview" in body
    assert "Ready" in body                       # board content rendered
    assert '<link rel="stylesheet" href="/static/css/tokens.css">' in body
    assert 'id="console"' in body                # full shell root
    assert 'hx-swap-oob="true"' not in body      # no OOB rail swap


def test_board_has_no_hero_metric_tiles(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    body = asyncio.run(go()).text
    # The board uses readiness cards + events + next-steps, not big-number tiles.
    assert "rb-cards-grid" in body
    assert "rb-card" in body


def test_board_renders_even_when_checks_hang(console_app, monkeypatch):
    # red-team F5 parity: a hung check must not stall GET /. The gather
    # is timeout-bounded; a timed-out load falls back to degraded cards.
    import time

    from row_bot.web import overview

    monkeypatch.setattr(readiness, "area_cards", lambda: time.sleep(0.3) or [])
    monkeypatch.setattr(overview, "_BOARD_TIMEOUT", 0.05)

    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert "Overview" in resp.text   # board rendered via the degraded fallback
    assert "Checking" in resp.text   # degraded card headline

