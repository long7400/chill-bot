"""``/api/v1/channels*`` read (Phase 5) + writes (Phase 6 slice 3c).

Read: schema-from-live-call discipline (RT11) — stub the channel registry on the
console view (the same place ``test_web_channels`` stubs it), invoke the real
``status_data``, and assert the Pydantic contract accepts its dict. The route is
JWT-gated (RT5) and 404s an unknown channel (parity with the console
``status_route``).

Writes (slice 3c): every route is JWT-gated (RT5). ``:save`` / ``:clear-secret``
call the REAL lifted cores (``row_bot.services.channels``) against stubbed stores
and return ``ActionResponse{ok,message}``; a core ``ok:False`` (unknown channel /
unknown field) maps to HTTP 400. ``:start`` / ``:stop`` drive the real view
lifecycle (registry stubbed on the view) and map its ``ok:False`` (unconfigured)
to 400. The cores' deps are stubbed on the service module so no real secret /
config store runs.
"""

from __future__ import annotations

import types

from row_bot.api.v1.schemas.channels import ChannelStatus
from row_bot.api.v1.schemas.workflows import ActionResponse
from row_bot.channels.base import ConfigField
from row_bot.services import channels as svc
from row_bot.web.views import channels as console_channels

from tests.api.conftest import async_client, make_api_app, run


class _FakeChannel(types.SimpleNamespace):
    def is_running(self) -> bool:
        return bool(self._running)

    def is_configured(self) -> bool:
        return bool(self._configured)


def _channel(name="telegram", *, running=True, configured=True, display_name="Telegram"):
    return _FakeChannel(
        name=name, display_name=display_name, config_fields=[],
        _running=running, _configured=configured,
    )


def _stub_channels(monkeypatch, *channels_) -> None:
    """Stub the registry on the view + reset the in-flight lifecycle state."""
    console_channels._tasks.clear()
    console_channels._pending.clear()
    console_channels._errors.clear()
    monkeypatch.setattr(console_channels, "all_channels", lambda: list(channels_))


# ── RT11: schema promoted from a live status_data call ────────────────────────


def test_live_status_data_promotes_to_contract(monkeypatch):
    _stub_channels(monkeypatch, _channel())
    monkeypatch.setitem(console_channels._errors, "telegram", "boom")
    parsed = ChannelStatus(**console_channels.status_data("telegram"))
    assert parsed.name == "telegram"
    assert parsed.display_name == "Telegram"
    assert parsed.running is True
    assert parsed.configured is True
    assert parsed.pending is False         # no in-flight task
    assert parsed.pending_op == ""
    assert parsed.error == "boom"


def test_live_status_data_for_stopped_unconfigured(monkeypatch):
    _stub_channels(monkeypatch, _channel("whatsapp", running=False, configured=False,
                                         display_name="WhatsApp"))
    parsed = ChannelStatus(**console_channels.status_data("whatsapp"))
    assert parsed.running is False
    assert parsed.configured is False
    assert parsed.display_name == "WhatsApp"


# ── RT5: the status route is JWT-gated ────────────────────────────────────────


def test_status_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/channels/telegram/status")

    assert run(go()).status_code == 401


# ── Contract over HTTP (authed) ───────────────────────────────────────────────


def test_status_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub_channels(monkeypatch, _channel())
    monkeypatch.setitem(console_channels._errors, "telegram", "boom")

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/channels/telegram/status", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/json")
    parsed = ChannelStatus(**resp.json())
    assert parsed.running is True
    assert parsed.configured is True
    assert parsed.error == "boom"


def test_unknown_channel_is_404(monkeypatch, api_app, auth_headers):
    _stub_channels(monkeypatch, _channel("telegram"))

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/channels/ghost/status", headers=auth_headers)

    assert run(go()).status_code == 404


# ── OpenAPI publishes the route ───────────────────────────────────────────────


def test_openapi_lists_channel_status_route(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    assert "/api/v1/channels/{name}/status" in spec["paths"]
    assert "get" in spec["paths"]["/api/v1/channels/{name}/status"]


# ── Write fixtures (Phase 6 slice 3c) ─────────────────────────────────────────


class _WriteChannel(types.SimpleNamespace):
    """A channel with real config fields (env + config storage) for save/clear."""

    def is_running(self) -> bool:
        return bool(self._running)

    def is_configured(self) -> bool:
        return bool(self._configured)


def _writable_channel(name="telegram", *, running=False, configured=True):
    return _WriteChannel(
        name=name, display_name="Telegram",
        config_fields=[
            ConfigField(key="bot_token", label="Bot Token", field_type="password",
                        storage="env", env_key="TELEGRAM_BOT_TOKEN"),
            ConfigField(key="poll_interval", label="Poll", field_type="number",
                        storage="config"),
        ],
        _running=running, _configured=configured,
    )


def _stub_writes(monkeypatch, rec):
    """Neutral dep stubs on services.channels (where the save/clear cores read them)."""
    monkeypatch.setattr(svc, "all_channels", lambda: [_writable_channel()])
    monkeypatch.setattr(svc, "set_channel_secret",
                        lambda c, e, v: rec.setdefault("env", (e, v)))
    monkeypatch.setattr(svc, "delete_channel_secret",
                        lambda c, e: rec.setdefault("deleted", e))
    cleared = []
    monkeypatch.setattr(svc, "_clear_agent_cache", lambda: cleared.append(1))
    rec["_cleared"] = cleared
    import row_bot.channels.config as cfg
    monkeypatch.setattr(cfg, "set", lambda c, k, v: rec.setdefault("config", (k, v)))


# ── RT5: every channel write route is JWT-gated ───────────────────────────────


def test_save_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/channels/telegram:save", json={"bot_token": "x"})

    assert run(go()).status_code == 401


def test_clear_secret_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/channels/telegram:clear-secret", json={"env_key": "x"})

    assert run(go()).status_code == 401


def test_start_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/channels/telegram:start")

    assert run(go()).status_code == 401


def test_stop_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/channels/telegram:stop")

    assert run(go()).status_code == 401


# ── Writes: save / clear-secret (lifted cores) ────────────────────────────────


def test_save_writes_env_and_config_and_clears_cache(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub_writes(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/channels/telegram:save", headers=auth_headers,
                                json={"bot_token": "tok", "poll_interval": "30"})

    resp = run(go())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True
    assert rec["env"] == ("TELEGRAM_BOT_TOKEN", "tok")
    assert rec["config"] == ("poll_interval", "30")
    assert rec["_cleared"] == [1]            # a saved field clears the agent cache


def test_save_unknown_channel_is_400(monkeypatch, api_app, auth_headers):
    _stub_writes(monkeypatch, {})

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/channels/ghost:save", headers=auth_headers,
                                json={"x": "y"})

    assert run(go()).status_code == 400


def test_clear_secret_ok(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub_writes(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/channels/telegram:clear-secret", headers=auth_headers,
                                json={"env_key": "TELEGRAM_BOT_TOKEN"})

    resp = run(go())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True
    assert rec["deleted"] == "TELEGRAM_BOT_TOKEN"


def test_clear_secret_unknown_field_is_400(monkeypatch, api_app, auth_headers):
    _stub_writes(monkeypatch, {})

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/channels/telegram:clear-secret", headers=auth_headers,
                                json={"env_key": "ROW_BOT_SESSION_SECRET"})

    assert run(go()).status_code == 400


# ── Writes: start / stop (view lifecycle; registry stubbed on the view) ───────


def test_start_already_running_is_200(monkeypatch, api_app, auth_headers):
    _stub_channels(monkeypatch, _channel("telegram", running=True, configured=True))

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/channels/telegram:start", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert "Already running" in ActionResponse(**resp.json()).message


def test_start_unconfigured_is_400(monkeypatch, api_app, auth_headers):
    _stub_channels(monkeypatch, _channel("telegram", running=False, configured=False))

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/channels/telegram:start", headers=auth_headers)

    assert run(go()).status_code == 400


def test_stop_already_stopped_is_200(monkeypatch, api_app, auth_headers):
    _stub_channels(monkeypatch, _channel("telegram", running=False, configured=True))

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/channels/telegram:stop", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert "Already stopped" in ActionResponse(**resp.json()).message


# ── OpenAPI publishes the channel write routes ────────────────────────────────


def test_openapi_lists_channel_write_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    paths = run(go())["paths"]
    for action in (":save", ":clear-secret", ":start", ":stop"):
        assert "post" in paths[f"/api/v1/channels/{{name}}{action}"], f"missing {action}"
