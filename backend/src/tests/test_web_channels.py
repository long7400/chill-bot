"""Phase 5c Channels — masked secrets, save/clear, fire-and-forget start/stop,
CSRF on writes. Uses fake Channel/ConfigField instances for determinism.
"""

from __future__ import annotations

import asyncio
import re
import types

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.channels.base import ConfigField
from row_bot.services import channels as svc  # RT6/D4 (slice 3c): lift moved set/delete_channel_secret + the save/clear cores here
from row_bot.web import register
from row_bot.web.views import channels as channels_view

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


def _field(key, label, ftype="text", storage="env", env_key=None):
    return ConfigField(key=key, label=label, field_type=ftype, storage=storage, env_key=env_key or key)


def _channel(name, display, fields, *, configured=True, running=False, start=None, stop=None):
    async def _default_start():
        return True

    async def _default_stop():
        return None

    return types.SimpleNamespace(
        name=name, display_name=display, icon="chat",
        config_fields=fields, is_configured=lambda: configured, is_running=lambda: running,
        start=start or _default_start, stop=stop or _default_stop,
    )


def _telegram():
    return _channel("telegram", "Telegram", [
        _field("bot_token", "Bot Token", "password", env_key="TELEGRAM_BOT_TOKEN"),
        _field("user_id", "Your User ID", "text", env_key="TELEGRAM_USER_ID"),
    ])


@pytest.fixture(autouse=True)
def _stub_channels(monkeypatch):
    channels_view._pending.clear()
    channels_view._tasks.clear()
    channels_view._errors.clear()
    # Registry: the view (channel_cards) and the service (_find_channel in the
    # lifted save/clear cores) each bind all_channels in their own module.
    monkeypatch.setattr(channels_view, "all_channels", lambda: [_telegram()])
    monkeypatch.setattr(svc, "all_channels", lambda: [_telegram()])
    monkeypatch.setattr(channels_view, "masked_channel_status", lambda c, e: {
        "configured": True, "has_secret": True, "source": "channel keyring",
        "source_label": "Saved securely", "fingerprint": "****1234",
    })
    monkeypatch.setattr(channels_view, "get_channel_secret", lambda c, e: "999000")
    # Write stores now resolve in the service (cores lifted); the view dropped them.
    monkeypatch.setattr(svc, "set_channel_secret", lambda *a, **k: None)
    monkeypatch.setattr(svc, "delete_channel_secret", lambda *a, **k: None)
    # Cache clear: view lifecycle (_do_start/_do_stop via the re-export) + service cores.
    monkeypatch.setattr(channels_view, "_clear_agent_cache", lambda: None)
    monkeypatch.setattr(svc, "_clear_agent_cache", lambda: None)
    yield
    channels_view._pending.clear()
    channels_view._tasks.clear()
    channels_view._errors.clear()


def test_card_masks_password_and_shows_fingerprint():
    [card] = channels_view.channel_cards()
    pwd = next(f for f in card["fields"] if f["key"] == "bot_token")
    assert pwd["field_type"] == "password"
    assert pwd["has_secret"] is True
    assert pwd["fingerprint"] == "****1234"
    assert pwd["current"] == ""  # plaintext never prefilled for a secret
    uid = next(f for f in card["fields"] if f["key"] == "user_id")
    assert uid["current"] == "999000"  # non-secret prefilled for UX


def test_save_writes_env_and_config(monkeypatch):
    # Add a config-storage field to exercise both branches.
    ch = _channel("demo", "Demo", [
        _field("bot_token", "Bot Token", "password", env_key="DEMO_TOKEN"),
        _field("poll_interval", "Poll", "number", storage="config"),
    ])
    monkeypatch.setattr(svc, "all_channels", lambda: [ch])
    written: list = []
    monkeypatch.setattr(svc, "set_channel_secret", lambda c, e, v: written.append(("env", e, v)))
    import row_bot.channels.config as cfg
    monkeypatch.setattr(cfg, "set", lambda c, k, v: written.append(("config", k, v)))
    cleared = {"n": 0}
    monkeypatch.setattr(svc, "_clear_agent_cache", lambda: cleared.__setitem__("n", cleared["n"] + 1))

    result = channels_view.save_channel("demo", {"bot_token": "tok-abc", "poll_interval": "30"})
    assert result["ok"]
    assert ("env", "DEMO_TOKEN", "tok-abc") in written
    assert ("config", "poll_interval", "30") in written
    assert cleared["n"] == 1


def test_save_ignores_empty_fields(monkeypatch):
    monkeypatch.setattr(svc, "set_channel_secret", lambda *a, **k: pytest.fail("must not write empty"))
    result = channels_view.save_channel("telegram", {"bot_token": "  ", "user_id": ""})
    assert result["ok"]
    assert "Nothing to save" in result["message"]


def test_clear_secret_calls_delete(monkeypatch):
    deleted: list = []
    monkeypatch.setattr(svc, "delete_channel_secret", lambda c, e: deleted.append((c, e)))
    result = channels_view.clear_secret("telegram", "TELEGRAM_BOT_TOKEN")
    assert result["ok"] and deleted == [("telegram", "TELEGRAM_BOT_TOKEN")]


def test_clear_rejects_unknown_env_key(monkeypatch):
    monkeypatch.setattr(svc, "delete_channel_secret", lambda *a, **k: pytest.fail("must not delete"))
    result = channels_view.clear_secret("telegram", "ROW_BOT_SESSION_SECRET")
    assert result["ok"] is False and "unknown field" in result["message"].lower()


def _slow_telegram():
    async def _start():
        await asyncio.sleep(0.05)  # simulate a slow start (the is_running() lag)
        return True

    async def _stop():
        return None

    return _channel("telegram", "Telegram", [
        _field("bot_token", "Bot Token", "password", env_key="TELEGRAM_BOT_TOKEN"),
    ], start=_start, stop=_stop)


def test_start_retains_task_and_clears_when_done(monkeypatch):
    monkeypatch.setattr(channels_view, "all_channels", lambda: [_slow_telegram()])

    async def go():
        result = await channels_view.start_channel("telegram")
        assert result["ok"] and result["message"] == "Starting…"
        # Mid-flight: the task is retained (no GC) + pending armed.
        assert channels_view._busy("telegram") is True
        assert "telegram" in channels_view._tasks
        await asyncio.sleep(0.10)  # let _do_start finish
        return result
    asyncio.run(go())
    # Settled: state cleared by the done callback.
    assert channels_view._busy("telegram") is False
    assert "telegram" not in channels_view._tasks


def test_double_start_is_rejected(monkeypatch):
    monkeypatch.setattr(channels_view, "all_channels", lambda: [_slow_telegram()])

    async def go():
        first = await channels_view.start_channel("telegram")
        second = await channels_view.start_channel("telegram")  # still in flight
        assert len(channels_view._tasks) == 1  # only one task launched (mid-flight)
        return first, second
    first, second = asyncio.run(go())
    assert first["ok"] is True
    assert second["ok"] is False and "starting or stopping" in second["message"].lower()


def test_stop_while_starting_is_rejected(monkeypatch):
    monkeypatch.setattr(channels_view, "all_channels", lambda: [_slow_telegram()])

    async def go():
        await channels_view.start_channel("telegram")
        return await channels_view.stop_channel("telegram")  # start in flight → busy
    result = asyncio.run(go())
    assert result["ok"] is False and "starting or stopping" in result["message"].lower()


def test_failed_start_surfaces_error(monkeypatch):
    async def _fails():
        return False
    ch = _channel("telegram", "Telegram", [_field("bot_token", "Bot Token", "password", env_key="T")], start=_fails)
    monkeypatch.setattr(channels_view, "all_channels", lambda: [ch])

    async def go():
        await channels_view.start_channel("telegram")
        await asyncio.sleep(0.02)  # let _do_start run + record the error
    asyncio.run(go())
    assert "telegram" in channels_view._errors
    assert "Could not start" in channels_view._errors["telegram"]
    assert channels_view.status_data("telegram")["error"]


def test_start_rejects_unconfigured(monkeypatch):
    ch = _channel("telegram", "Telegram", [], configured=False)
    monkeypatch.setattr(channels_view, "all_channels", lambda: [ch])
    async def go():
        return await channels_view.start_channel("telegram")
    result = asyncio.run(go())
    assert result["ok"] is False and "credentials" in result["message"].lower()


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


@pytest.fixture
def console_app(monkeypatch):
    from row_bot.web import readiness
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps", lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def test_channels_area_renders_cards(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/channels")
    body = asyncio.run(go()).text
    assert "Telegram" in body
    assert "****1234" in body          # masked fingerprint
    assert "Bot Token" in body
    assert "Start" in body             # configured (mocked) → Start shown


def test_start_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/channels/telegram/start")
    assert asyncio.run(go()).status_code == 403


def test_start_with_csrf_returns_pending_status(console_app):
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/channels/telegram/start",
                                headers={"X-CSRFToken": token})
    body = asyncio.run(go()).text
    assert "Starting" in body           # pending status row
    assert "every 2s" in body           # self-poll armed
