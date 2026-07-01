"""M0.5 reference slice: ``GET /api/v1/status`` (Phase 4).

The living template P5/P6 repeat per resource domain (Deep Review D5 / RT11):

1. **Drive the schema from a live service-func call** — invoke the real
   ``status_data.refresh_light()`` + ``ribbon_view()`` and assert the Pydantic
   contract accepts the dict it returns. The parity oracle is the running
   handler, not an inferred literal.
2. **Assert the JWT gate** — ``/api/v1/status`` lives on the protected router, so
   it is 401 without a token and 200 with one (RT5).
3. **Assert the contract** — the JSON response parses as ``StatusResponse`` with
   the deterministic headline/groups the stubbed checks produce.

The status-check layer is stubbed to fixed ``CheckResult`` objects so the live
call is fast and stable. The real checks touch network/subprocess — those are
external-gated integration behaviors, split OUT of this shape contract (RT11 /
``docs/api-parity-report.md``).
"""

from __future__ import annotations

import httpx
import pytest

from row_bot.ui.status_checks import CheckResult
from row_bot.web import status_data

from row_bot.api.v1.schemas.status import StatusResponse

from tests.api.conftest import async_client, make_api_app, run


def _stub_checks(monkeypatch) -> list[CheckResult]:
    """Replace the check layer with deterministic results + clear the cache.

    One pill per area (models-providers / channels / system) so the ribbon rolls
    up to a deterministic headline (``degraded`` — the single Channels warn).
    ``settings_tab`` must be set because ``ribbon_view`` groups by it (the real
    ``run_light_checks`` sets it; this stub mirrors that, not the check name).
    """
    checks = [
        CheckResult("Models", "ok", detail="Model configured", settings_tab="Models"),
        CheckResult("Channels", "warn", detail="Telegram not linked", settings_tab="Channels"),
        CheckResult("System", "ok", detail="All checks passed", settings_tab="System"),
    ]
    monkeypatch.setattr(status_data, "run_light_checks", lambda: list(checks))
    # Drop module-global cache + in-flight task so each test re-runs cleanly.
    status_data._cache = {}
    status_data._cache_time = 0.0
    status_data._refresh_task = None
    return checks


# ── RT11: schema promoted from a live handler call ────────────────────────────


def test_live_ribbon_shape_promotes_to_the_contract(monkeypatch):
    _stub_checks(monkeypatch)
    pills = run(status_data.refresh_light())
    view = status_data.ribbon_view(pills)
    # The Pydantic contract must accept the live shape verbatim.
    parsed = StatusResponse(**view)
    assert parsed.headline.level == "degraded"  # the one Channels warn wins
    assert parsed.headline.degraded == 1
    assert {g.area for g in parsed.groups} == {"models-providers", "channels", "system"}
    channels = next(g for g in parsed.groups if g.area == "channels")
    assert channels.worst == "warn"
    assert channels.pills[0].status == "warn"


# ── RT5: the status route is JWT-gated ────────────────────────────────────────


def test_status_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/status")

    resp = run(go())
    assert resp.status_code == 401
    assert resp.headers["www-authenticate"] == "Bearer"


def test_status_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub_checks(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/status", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/json")
    parsed = StatusResponse(**resp.json())
    # Same deterministic roll-up as the live-call promotion test.
    assert parsed.headline.level == "degraded"
    assert parsed.headline.degraded == 1
    channels = next(g for g in parsed.groups if g.area == "channels")
    assert channels.worst == "warn"
    assert channels.pills[0].status == "warn"


def test_status_openapi_lists_the_route(api_app):
    """The contract route is published in the versioned OpenAPI spec."""
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    assert "/api/v1/status" in spec["paths"]
    assert "get" in spec["paths"]["/api/v1/status"]
