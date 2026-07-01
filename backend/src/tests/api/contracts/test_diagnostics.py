"""Phase 5 read slice: ``GET /api/v1/diagnostics``.

RT11 live-shape promotion: stub the check layer (``run_all_checks``) — the
underlying dependency — and let the REAL ``force_full`` → ``to_pill`` run, so the
``DiagnosticsCheck`` contract is validated against the live pill shape, not an
invented literal. Also covers the check-layer-failure → ``unavailable_pills()``
degradation (parity with the console ``diagnosis_fragment``).
"""

from __future__ import annotations

from row_bot.api.v1.routers import diagnostics as diagnostics_router
from row_bot.api.v1.schemas.diagnostics import DiagnosticsCheck
from row_bot.ui.status_checks import CheckResult
from row_bot.web import status_data

from tests.api.conftest import async_client, make_api_app, run


def _stub_checks(monkeypatch, *results: CheckResult) -> None:
    """Stub the check layer + drop the cache so the real force_full re-runs."""
    status_data._cache = {}
    status_data._cache_time = 0.0
    monkeypatch.setattr(status_data, "run_all_checks", lambda: list(results))


# ── RT11: schema promoted from a live force_full → to_pill call ───────────────


def test_live_diagnostics_promote_to_contract(monkeypatch):
    _stub_checks(
        monkeypatch,
        CheckResult("Models", "ok", detail="ok", settings_tab="Models"),
        CheckResult("Channels", "warn", detail="Telegram not linked", settings_tab="Channels"),
    )

    async def go():
        return await diagnostics_router.diagnostics()   # real force_full → to_pill

    pills = run(go())
    assert len(pills) == 2
    assert all(isinstance(p, DiagnosticsCheck) for p in pills)
    assert pills[0].name == "Models"
    assert pills[0].status == "ok"
    assert pills[1].name == "Channels"
    assert pills[1].status == "warn"
    assert pills[1].detail == "Telegram not linked"


def test_diagnostics_degrade_when_check_layer_raises(monkeypatch):
    def _boom() -> list:
        raise RuntimeError("check layer down")
    _stub_checks(monkeypatch)                             # cache reset only
    monkeypatch.setattr(status_data, "run_all_checks", _boom)

    async def go():
        return await diagnostics_router.diagnostics()

    pills = run(go())
    assert pills                                          # unavailable_pills() fallback
    assert pills[0].name == "System"
    assert pills[0].status == "warn"


# ── RT5: the diagnostics route is JWT-gated ───────────────────────────────────


def test_diagnostics_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/diagnostics")

    assert run(go()).status_code == 401


# ── Contract over HTTP (authed) ───────────────────────────────────────────────


def test_diagnostics_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub_checks(monkeypatch, CheckResult("System", "ok", detail="ok", settings_tab="System"))

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/diagnostics", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/json")
    [check] = [DiagnosticsCheck(**p) for p in resp.json()]
    assert check.name == "System"
    assert check.status == "ok"


# ── M2: an unexpected raise is a JSON 500, not SEM's HTML 500 ─────────────────


def test_diagnostics_unexpected_error_is_json_500(monkeypatch, api_app, auth_headers):
    def _boom() -> list:
        raise RuntimeError("boom")
    monkeypatch.setattr(status_data, "run_all_checks", _boom)
    # Defeat the handler's own try/except by making unavailable_pills raise too,
    # so the ApiException wrapper (not the degrade path) is what produces the 500.
    monkeypatch.setattr(status_data, "unavailable_pills", _boom)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/diagnostics", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 500
    assert resp.headers["content-type"].startswith("application/json")
    assert resp.json() == {"detail": "internal error"}


# ── OpenAPI publishes the route ───────────────────────────────────────────────


def test_openapi_lists_diagnostics_route(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    assert "/api/v1/diagnostics" in spec["paths"]
    assert "get" in spec["paths"]["/api/v1/diagnostics"]
