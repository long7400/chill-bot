"""Phase 5 read slice: ``GET /api/v1/overview``.

Schema-from-live-call discipline (RT11): stub ``readiness`` on the module (the
router resolves it at call time, so the stub propagates), invoke the real
gather, and assert the Pydantic contract accepts the board state. Also covers
the timeout → cached/degraded fallback (red-team F5 parity) by shrinking the
board timeout and stalling ``area_cards``.
"""

from __future__ import annotations

import time

from row_bot.api.v1.routers import overview as overview_router
from row_bot.api.v1.schemas.overview import OverviewResponse
from row_bot.web import readiness

from tests.api.conftest import async_client, make_api_app, run


def _card(area="models-providers", worst="ok", label="Ready", color="#3fb950"):
    return {
        "area": area, "title": area.title(), "worst": worst,
        "worst_label": label, "worst_color": color,
        "checks": [
            {"name": "Models", "status": worst, "label": label, "detail": "ok",
             "tab": "Models", "color": color},
        ],
    }


def _stub_board(monkeypatch, *, cards=None, events=None, steps=None) -> None:
    readiness._cards_cache = None
    monkeypatch.setattr(readiness, "area_cards", lambda: cards if cards is not None
                        else [_card()])
    monkeypatch.setattr(readiness, "recent_events",
                        lambda limit=15: events if events is not None else [])
    monkeypatch.setattr(readiness, "next_steps",
                        lambda: steps if steps is not None else {
                            "done": 1, "total": 9, "percent": 11,
                            "complete": False,
                            "steps": [{"key": "channels", "title": "Channels",
                                       "description": "Link a channel",
                                       "route": "/area/channels"}],
                        })


# ── RT11: schema promoted from live readiness calls ──────────────────────────


def test_live_board_promotes_to_contract(monkeypatch):
    _stub_board(monkeypatch, events=[
        {"ts": "2026-06-24 01:00:00.000", "level": "WARNING", "logger": "row_bot.x",
         "msg": "slow query", "tool": "shell"},
    ])
    # Drive the handler's gather directly (no HTTP) to promote the live shape.
    async def go():
        return await overview_router.overview()

    parsed = run(go())
    assert isinstance(parsed, OverviewResponse)
    [card] = parsed.cards
    assert card.area == "models-providers"
    assert card.worst == "ok"
    assert card.checks[0].status == "ok"
    [event] = parsed.events
    assert event.level == "WARNING"
    assert event.msg == "slow query"
    assert event.tool == "shell"          # structured extra preserved (extra=allow)
    assert parsed.steps.done == 1 and parsed.steps.total == 9
    assert parsed.steps.steps[0].key == "channels"


# ── RT5: the overview route is JWT-gated ──────────────────────────────────────


def test_overview_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/overview")

    assert run(go()).status_code == 401


# ── Contract over HTTP (authed) ───────────────────────────────────────────────


def test_overview_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub_board(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/overview", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/json")
    parsed = OverviewResponse(**resp.json())
    assert parsed.cards[0].area == "models-providers"
    assert parsed.steps.total == 9


def test_overview_falls_back_to_degraded_on_timeout(monkeypatch, api_app, auth_headers):
    """A hung board refresh degrades instead of hanging (red-team F5 parity)."""
    monkeypatch.setattr(overview_router, "_BOARD_TIMEOUT", 0.01)
    # area_cards stalls past the timeout; the others resolve fast.
    monkeypatch.setattr(readiness, "area_cards", lambda: time.sleep(0.2) or [])
    monkeypatch.setattr(readiness, "recent_events", lambda limit=15: [])
    monkeypatch.setattr(readiness, "next_steps", lambda: {
        "done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    readiness._cards_cache = None              # force degraded_cards() fallback

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/overview", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = OverviewResponse(**resp.json())
    assert parsed.cards                       # degraded_cards() yields the 6 areas
    assert all(c.worst == "inactive" for c in parsed.cards)
    assert parsed.events == []


# ── OpenAPI publishes the route ───────────────────────────────────────────────


def test_openapi_lists_overview_route(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    assert "/api/v1/overview" in spec["paths"]
    assert "get" in spec["paths"]["/api/v1/overview"]
