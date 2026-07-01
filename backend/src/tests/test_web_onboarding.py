"""Phase 8a — Next Steps actions + Verify-on-Telegram probe.

Covers: per-step route map, the getMe probe (success / not-configured / network /
429 / 5xx / backoff suppression / cache reset / token-never-leaks S3), mark
done/skip, and integration (card renders actions; writes CSRF-gated; verify POST
re-renders the badge). Hermetic in-memory config; httpx mocked at the module.
"""

from __future__ import annotations

import asyncio
import re

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.ui import onboarding_state
from row_bot.web import readiness
from row_bot.web import register
from row_bot.web.views import onboarding as onb

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


class _Resp:
    """Minimal stand-in for an httpx.Response (status_code + json)."""

    def __init__(self, status, payload=None):
        self.status_code = status
        self._payload = payload or {}

    def json(self):
        return self._payload


@pytest.fixture(autouse=True)
def _isolation(monkeypatch):
    """In-memory app config so mark_onboarding_step persists without touching
    disk, and a clean probe backoff cache for every test."""
    store: dict = {}

    def _load():
        return dict(store)

    def _save(cfg):
        store.clear()
        store.update(cfg)

    monkeypatch.setattr(onboarding_state, "load_app_config", _load)
    monkeypatch.setattr(onboarding_state, "save_app_config", _save)
    onb._reset_probe_cache()
    return store


# ── Route map ─────────────────────────────────────────────────────────────────

def test_step_routes_all_console_relative():
    for step, route in readiness.STEP_ROUTES.items():
        assert route.startswith("/"), f"{step} -> {route}"


def test_next_steps_attaches_route_per_step():
    ns = readiness.next_steps()
    # Nothing done yet → all 9 effective steps remain (voice excluded).
    assert len(ns["steps"]) == 9
    for s in ns["steps"]:
        assert s["route"] == readiness.STEP_ROUTES[s["key"]]


# ── verify_telegram probe ─────────────────────────────────────────────────────

def test_verify_not_configured(monkeypatch):
    monkeypatch.setattr(onb, "get_channel_secret", lambda *a, **k: "")
    assert onb.verify_telegram() == {"ok": False, "reason": "not_configured"}


def test_verify_success(monkeypatch):
    monkeypatch.setattr(onb, "get_channel_secret", lambda *a, **k: "secret-token-xyz")
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _Resp(200, {"result": {"username": "rowbot"}}))
    r = onb.verify_telegram()
    assert r["ok"] is True and r["username"] == "rowbot"
    assert onb._probe_cache["fails"] == 0                       # success resets cache
    assert "secret-token" not in str(r)                         # S3 — no secret in result


def _raise_network(*a, **k):
    raise httpx.ConnectError("network down")


def test_verify_network_failure_engages_backoff(monkeypatch):
    monkeypatch.setattr(onb, "get_channel_secret", lambda *a, **k: "tok")
    monkeypatch.setattr(httpx, "get", _raise_network)
    r1 = onb.verify_telegram()
    assert r1["ok"] is False and r1["reason"] == "network" and r1["retry_in"] >= 1
    # Second call within the backoff window → cached failure, no fresh probe.
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _Resp(200, {"result": {"username": "b"}}))
    r2 = onb.verify_telegram()
    assert r2["ok"] is False and r2["reason"] == "network"      # still the cached result


def test_verify_rate_limited(monkeypatch):
    monkeypatch.setattr(onb, "get_channel_secret", lambda *a, **k: "tok")
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _Resp(429, {"parameters": {"retry_after": 5}}))
    r = onb.verify_telegram()
    assert r["ok"] is False and r["reason"] == "rate_limited" and r["status"] == 429
    assert r["retry_in"] >= 5


def test_verify_server_error(monkeypatch):
    monkeypatch.setattr(onb, "get_channel_secret", lambda *a, **k: "tok")
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _Resp(503))
    r = onb.verify_telegram()
    assert r["ok"] is False and r["reason"] == "server_error" and r["status"] == 503
    assert r["retry_in"] >= 1


def test_verify_token_never_in_result(monkeypatch):
    monkeypatch.setattr(onb, "get_channel_secret", lambda *a, **k: "SUPERSECRET-TOKEN-XYZ")
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _Resp(200, {"result": {"username": "bot"}}))
    r = onb.verify_telegram()
    assert "SUPERSECRET" not in str(r) and "TOKEN-XYZ" not in str(r)


def test_verify_success_after_backoff(monkeypatch):
    """Once the backoff window elapses, a fresh probe runs and a success resets."""
    monkeypatch.setattr(onb, "get_channel_secret", lambda *a, **k: "tok")
    monkeypatch.setattr(httpx, "get", _raise_network)
    onb.verify_telegram()                                        # fail → fails=1
    # Rewind the cache clock so the window has passed.
    onb._probe_cache["last_ts"] = onb._probe_cache["last_ts"] - 120
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _Resp(200, {"result": {"username": "bot"}}))
    r = onb.verify_telegram()
    assert r["ok"] is True and onb._probe_cache["fails"] == 0


# ── mark_step ─────────────────────────────────────────────────────────────────

def test_mark_step_done(monkeypatch):
    marked: list = []
    monkeypatch.setattr(onb, "mark_onboarding_step", lambda step, *, skipped=False: marked.append((step, skipped)))
    assert onb.mark_step("channels", skipped=False) is True
    assert marked == [("channels", False)]


def test_mark_step_skip(monkeypatch):
    marked: list = []
    monkeypatch.setattr(onb, "mark_onboarding_step", lambda step, *, skipped=False: marked.append((step, skipped)))
    assert onb.mark_step("models", skipped=True) is True
    assert marked == [("models", True)]


def test_mark_step_unknown():
    assert onb.mark_step("nope") is False


# ── Integration via httpx.ASGITransport ────────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def _token(text):
    return _CSRF_RE.search(text).group(1)


def test_card_renders_actions(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")
    body = asyncio.run(go()).text
    assert 'id="next-steps"' in body
    assert "Mark done" in body and "Skip" in body
    assert "Verify on Telegram" in body            # channels step present (nothing done)
    assert "/onboarding/mark" in body
    assert "/onboarding/verify-telegram" in body


def test_mark_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/onboarding/mark", data={"step": "channels"})
    assert asyncio.run(go()).status_code == 403


def test_mark_done_with_csrf(console_app, _isolation):
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            return await c.post("/onboarding/mark", data={"step": "channels"},
                                headers={"X-CSRFToken": _token(shell.text)})
    resp = asyncio.run(go())
    assert resp.status_code == 200 and "marked done" in resp.text
    assert _isolation.get("onboarding_completed_steps") == ["channels"]


def test_mark_unknown_step_flash(console_app, _isolation):
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            return await c.post("/onboarding/mark", data={"step": "ghost"},
                                headers={"X-CSRFToken": _token(shell.text)})
    resp = asyncio.run(go())
    assert resp.status_code == 200 and "Unknown onboarding step" in resp.text


def test_verify_probe_renders_badge(console_app, monkeypatch):
    monkeypatch.setattr(onb, "get_channel_secret", lambda *a, **k: "tok")
    monkeypatch.setattr(httpx, "get", lambda *a, **k: _Resp(200, {"result": {"username": "rowbot"}}))
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            return await c.post("/onboarding/verify-telegram",
                                headers={"X-CSRFToken": _token(shell.text)})
    body = asyncio.run(go()).text
    assert "rowbot" in body and "reachable" in body
    assert "tok" not in body                         # no secret in the rendered card
