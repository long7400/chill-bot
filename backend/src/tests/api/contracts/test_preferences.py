"""Phase 6 slice 3a: ``GET /api/v1/preferences`` + writes.

Mirrors the Phase 6 contract discipline (RT11 — the running core is the parity
oracle):

1. **JWT gate** — every preferences route is 401 without a token (RT5).
2. **Read contract** — ``GET /preferences`` returns the live ``preferences_data``
   shape validated against :class:`PreferencesDataResponse`.
3. **Write contract over HTTP** — each write calls the REAL lifted core
   (``save_identity_from_kwargs`` / ``toggle_self_improvement`` /
   ``save_window_mode_from_kwargs`` / ``toggle_dream`` /
   ``save_dream_window_from_kwargs``) against stubbed stores and returns
   ``ActionResponse{ok,message}``; a core ``ok:False`` (invalid window mode /
   out-of-range dream-window hours) maps to HTTP 400.

The cores live in ``row_bot.services.preference`` (RT6/D4 lift); their deps
(``identity``, ``dream_cycle``, ``ui.helpers``) are stubbed on the services
module so no real config store runs.
"""

from __future__ import annotations

from row_bot.api.v1.schemas.preferences import PreferencesDataResponse
from row_bot.api.v1.schemas.workflows import ActionResponse
from row_bot.services import preference as svc

from tests.api.conftest import async_client, make_api_app, run


def _stub(monkeypatch, rec):
    """Neutral dep stubs on services.preference (where the cores read them)."""
    monkeypatch.setattr(svc.identity, "get_identity_config",
                        lambda: {"name": "Bot", "personality": "calm"})
    monkeypatch.setattr(svc.identity, "is_self_improvement_enabled", lambda: False)
    monkeypatch.setattr(svc.identity, "sanitize_personality", lambda t: t[:200])
    monkeypatch.setattr(svc.identity, "save_identity_config",
                        lambda d: rec.setdefault("identity", d))
    monkeypatch.setattr(svc.identity, "set_self_improvement_enabled",
                        lambda v: rec.setdefault("self_imp", v))
    monkeypatch.setattr(svc.dream_cycle, "get_config",
                        lambda: {"enabled": True, "window_start": 1, "window_end": 5})
    monkeypatch.setattr(svc.dream_cycle, "get_dream_status",
                        lambda: {"last_run": "", "last_summary": ""})
    monkeypatch.setattr(svc.dream_cycle, "set_enabled",
                        lambda v: rec.setdefault("dream_en", v))
    monkeypatch.setattr(svc.dream_cycle, "set_window",
                        lambda s, e: rec.setdefault("dream_win", (s, e)))
    monkeypatch.setattr(svc, "load_app_config", lambda: {"window_mode": "ask"})
    monkeypatch.setattr(svc, "save_app_config", lambda cfg: rec.setdefault("app_cfg", cfg))
    cleared = []
    monkeypatch.setattr(svc, "_clear_agent_cache", lambda: cleared.append(1))
    rec["_cleared"] = cleared


# ── RT5: every preferences route is JWT-gated ─────────────────────────────────


def test_get_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/preferences")

    assert run(go()).status_code == 401


def test_identity_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/preferences:identity", json={"name": "Bot"})

    assert run(go()).status_code == 401


def test_window_mode_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/preferences:window-mode", json={"window_mode": "native"})

    assert run(go()).status_code == 401


def test_dream_window_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/preferences:dream-window",
                                json={"window_start": 2, "window_end": 6})

    assert run(go()).status_code == 401


# ── read contract ─────────────────────────────────────────────────────────────


def test_preferences_read_returns_validated_shape(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, {})

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/preferences", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = PreferencesDataResponse(**resp.json())
    assert parsed.name == "Bot"
    assert parsed.personality == "calm"
    assert parsed.window_mode == "ask"
    assert parsed.dream_enabled is True
    assert parsed.dream_window_start == 1 and parsed.dream_window_end == 5
    assert parsed.window_modes and parsed.window_modes[0] == ("ask", "Ask on Launch")


# ── writes ────────────────────────────────────────────────────────────────────


def test_save_identity_persists_and_clears_cache(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/preferences:identity", headers=auth_headers,
                                json={"name": "Row", "personality": "witty"})

    resp = run(go())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True
    assert rec["identity"] == {"name": "Row", "personality": "witty"}
    assert rec["_cleared"] == [1]  # identity write clears the agent prompt cache


def test_toggle_self_improvement_routes_enabled(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/preferences:self-improvement", headers=auth_headers,
                                json={"enabled": True})

    assert ActionResponse(**run(go()).json()).ok is True
    assert rec["self_imp"] is True
    assert rec["_cleared"] == [1]


def test_save_window_mode_writes_config(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/preferences:window-mode", headers=auth_headers,
                                json={"window_mode": "native"})

    assert ActionResponse(**run(go()).json()).ok is True
    assert rec["app_cfg"]["window_mode"] == "native"


def test_save_window_mode_rejects_invalid_with_400(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, {})

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/preferences:window-mode", headers=auth_headers,
                                json={"window_mode": "kiosk"})

    assert run(go()).status_code == 400


def test_toggle_dream_routes_enabled(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/preferences:dream-toggle", headers=auth_headers,
                                json={"enabled": False})

    assert ActionResponse(**run(go()).json()).ok is True
    assert rec["dream_en"] is False


def test_save_dream_window_writes_window(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/preferences:dream-window", headers=auth_headers,
                                json={"window_start": 2, "window_end": 6})

    assert ActionResponse(**run(go()).json()).ok is True
    assert rec["dream_win"] == (2, 6)


def test_save_dream_window_rejects_out_of_range_with_400(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, {})

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/preferences:dream-window", headers=auth_headers,
                                json={"window_start": 25, "window_end": 5})

    assert run(go()).status_code == 400


# ── OpenAPI publishes the preferences routes ──────────────────────────────────


def test_openapi_lists_preferences_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    paths = run(go())["paths"]
    assert "get" in paths["/api/v1/preferences"]
    for action in (":identity", ":self-improvement", ":window-mode", ":dream-toggle", ":dream-window"):
        assert "post" in paths[f"/api/v1/preferences{action}"]
