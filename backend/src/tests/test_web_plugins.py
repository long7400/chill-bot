"""Phase 6b Plugins — card mapping (incl. missing-required-key), masked plugin
key status (server-side fingerprint), config save (secrets + typed fields +
allowlist on clear), uninstall _ID_RE/path-traversal guard, reload, and
integration (CSRF on writes). Plugin secrets render masked-sentinel only (S3).
"""

from __future__ import annotations

import asyncio
import re
import types

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.secrets import masked_plugin_status
from row_bot.web.views import plugins

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


def _manifest(pid="demo", api_keys=None, config=None, missing_secret=True):
    api_keys = api_keys if api_keys is not None else {"API_KEY": {"label": "API Key", "required": True}}
    config = config if config is not None else {}
    return types.SimpleNamespace(
        id=pid, name="Demo", version="1.0.0", icon="🔌", description="a plugin",
        author=types.SimpleNamespace(name="Author"), license="MIT",
        tool_count=2, skill_count=1, settings={"api_keys": api_keys, "config": config},
    )


@pytest.fixture(autouse=True)
def _stub_plugins(monkeypatch):
    monkeypatch.setattr(plugins.plugin_registry, "get_loaded_manifests",
                        lambda: [_manifest("demo")])
    monkeypatch.setattr(plugins.plugin_registry, "get_manifest", lambda pid: _manifest(pid))
    monkeypatch.setattr(plugins.plugin_registry, "get_plugin_tools", lambda pid: [])
    monkeypatch.setattr(plugins.plugin_registry, "get_plugin_skills", lambda pid: [])
    monkeypatch.setattr(plugins.plugin_registry, "unregister_plugin", lambda pid: None)
    monkeypatch.setattr(plugins.plugin_state, "is_plugin_enabled", lambda pid: True)
    monkeypatch.setattr(plugins.plugin_state, "get_plugin_config", lambda pid, k, d=None: d)
    monkeypatch.setattr(plugins.plugin_loader, "get_load_results", lambda: [])
    monkeypatch.setattr(plugins, "_clear_agent_cache", lambda: None)
    yield


# ── Secret masking helper (red-team S3) ─────────────────────────────────────

def test_masked_plugin_status_never_returns_plaintext(monkeypatch):
    # Patch the module object importlib resolves (the same one masked_plugin_status's
    # lazy `from row_bot.plugins.state import get_plugin_secret` uses), not a dotted
    # string — some non-web tests disturb the package import graph.
    import importlib
    state_mod = importlib.import_module("row_bot.plugins.state")
    monkeypatch.setattr(state_mod, "get_plugin_secret", lambda pid, k: "sk-secret-1234")
    assert state_mod.get_plugin_secret("demo", "API_KEY") == "sk-secret-1234"  # patch took
    status = masked_plugin_status("demo", "API_KEY")
    assert status["has_secret"] is True
    assert status["fingerprint"] == "****1234"
    assert "value" not in status                      # no plaintext-named key
    assert "sk-secret" not in str(status.values())     # plaintext value never leaks


# ── Data builder ────────────────────────────────────────────────────────────

def test_plugin_card_flags_missing_required_key(monkeypatch):
    monkeypatch.setattr(plugins.plugin_state, "get_plugin_secret", lambda pid, k: None)
    [card] = plugins.plugin_cards()
    assert card["id"] == "demo" and card["tool_count"] == 2
    assert card["missing_keys"] == ["API Key"]  # required key, no secret saved


def test_plugin_card_no_missing_when_secret_set(monkeypatch):
    monkeypatch.setattr(plugins.plugin_state, "get_plugin_secret", lambda pid, k: "saved")
    [card] = plugins.plugin_cards()
    assert card["missing_keys"] == []


def test_plugin_state_view_masks_keys(monkeypatch):
    monkeypatch.setattr("row_bot.web.views.plugins.masked_plugin_status",
                        lambda pid, k: {"has_secret": True, "fingerprint": "****9999", "source_label": "Saved securely"})
    view = plugins.plugin_state_view("demo")
    [key] = view["key_fields"]
    assert key["has_secret"] is True and key["fingerprint"] == "****9999"
    assert "value" not in key  # never the plaintext


# ── Write logic ─────────────────────────────────────────────────────────────

def test_toggle_unknown_rejected(monkeypatch):
    monkeypatch.setattr(plugins.plugin_registry, "get_manifest", lambda pid: None)
    monkeypatch.setattr(plugins.plugin_state, "set_plugin_enabled", lambda *a: pytest.fail("must not toggle"))
    assert plugins.toggle("ghost", True)["ok"] is False


def test_save_config_writes_nonempty_secrets_and_typed_fields(monkeypatch):
    written: dict = {"secrets": [], "config": []}
    monkeypatch.setattr(plugins.plugin_registry, "get_manifest",
                        lambda pid: _manifest(pid, config={"retries": {"type": "number", "default": 3},
                                                           "mode": {"type": "select", "options": ["a", "b"]},
                                                           "beta": {"type": "boolean"}}))
    monkeypatch.setattr(plugins.plugin_state, "set_plugin_secret", lambda pid, k, v: written["secrets"].append((k, v)))
    monkeypatch.setattr(plugins.plugin_state, "set_plugin_config", lambda pid, k, v: written["config"].append((k, v)))
    result = plugins.save_config("demo", {"key__API_KEY": "  abc  ",  # non-empty → write (stripped)
                                          "cfg__retries": "5", "cfg__mode": "a", "cfg__beta": "on"})
    assert result["ok"] is True
    assert written["secrets"] == [("API_KEY", "abc")]
    assert ("retries", 5.0) in written["config"]
    assert ("mode", "a") in written["config"]
    assert ("beta", True) in written["config"]


def test_save_config_skips_empty_secret(monkeypatch):
    secrets: list = []
    monkeypatch.setattr(plugins.plugin_state, "set_plugin_secret", lambda pid, k, v: secrets.append((k, v)))
    plugins.save_config("demo", {"key__API_KEY": ""})  # empty → keep existing
    assert secrets == []


def test_clear_key_allowlist(monkeypatch):
    monkeypatch.setattr(plugins.plugin_state, "delete_plugin_secret", lambda *a: pytest.fail("must not delete"))
    assert plugins.clear_key("demo", "NOT_DECLARED")["ok"] is False
    deleted: list = []
    monkeypatch.setattr(plugins.plugin_state, "delete_plugin_secret", lambda pid, k: deleted.append(k))
    assert plugins.clear_key("demo", "API_KEY")["ok"] is True
    assert deleted == ["API_KEY"]


def test_uninstall_rejects_invalid_id(monkeypatch):
    monkeypatch.setattr(plugins.plugin_registry, "unregister_plugin", lambda *a: pytest.fail("must not uninstall"))
    for bad in ("", "../etc", "UPPER", "x" * 200):
        assert plugins.uninstall(bad)["ok"] is False


def test_uninstall_success_runs_all_three(monkeypatch, tmp_path):
    calls: list = []
    monkeypatch.setattr(plugins.plugin_registry, "unregister_plugin", lambda pid: calls.append("unreg"))
    monkeypatch.setattr(plugins.plugin_state, "remove_plugin_state", lambda pid: calls.append("state"))
    target = tmp_path / "demo"
    target.mkdir()
    (target / "plugin.json").write_text("{}")
    monkeypatch.setattr(plugins.plugin_loader, "PLUGINS_DIR", tmp_path)
    result = plugins.uninstall("demo")
    assert result["ok"] is True and not target.exists()
    assert calls == ["unreg", "state"]


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    monkeypatch.setattr(plugins, "plugin_cards", lambda: [{
        "id": "demo", "name": "Demo", "version": "1.0.0", "icon": "🔌",
        "description": "a plugin", "author": "Author", "license": "MIT",
        "enabled": True, "tool_count": 2, "skill_count": 1,
        "missing_keys": ["API Key"], "load_ok": True, "load_error": "", "has_settings": True,
    }])
    from row_bot.web import readiness
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps", lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def test_plugins_subtab_renders_cards(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/plugins")
    body = asyncio.run(go()).text
    assert "Plugins" in body and "Demo" in body and "Configure" in body
    assert "Missing keys" in body  # missing-required-key warning surfaces


def test_config_route_renders_masked_keys(console_app, monkeypatch):
    monkeypatch.setattr(plugins, "plugin_state_view", lambda pid: {
        "id": "demo", "name": "Demo", "version": "1.0.0", "icon": "🔌",
        "description": "a plugin", "author": "Author", "license": "MIT",
        "tools": [], "skills": [],
        "key_fields": [{"key": "API_KEY", "label": "API Key", "required": True, "placeholder": "",
                        "has_secret": True, "fingerprint": "****9999", "source_label": "Saved securely"}],
        "config_fields": [],
    })
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/plugins/demo/config")
    body = asyncio.run(go()).text
    assert "API Keys" in body and "****9999" in body
    assert "9999abc" not in body  # no plaintext tail beyond the fingerprint


def test_toggle_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/tools/plugins/toggle", data={"plugin_id": "demo"})
    assert asyncio.run(go()).status_code == 403


def test_uninstall_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/tools/plugins/demo/uninstall")
    assert asyncio.run(go()).status_code == 403


# ── Phase 5: Option D — every GET returns the full shell ─────────────────────
# The htmx-vs-full split is moot under Option D: both paths return the full
# shell (stylesheet + #console) wrapping the route's content.

_TOKENS_CSS = '<link rel="stylesheet" href="/static/css/tokens.css">'


def test_plugins_config_route_renders_full_shell(console_app, monkeypatch):
    monkeypatch.setattr(plugins, "plugin_state_view", lambda pid: {
        "id": "demo", "name": "Demo", "version": "1.0.0", "icon": "🔌",
        "description": "a plugin", "author": "Author", "license": "MIT",
        "tools": [], "skills": [],
        "key_fields": [{"key": "API_KEY", "label": "API Key", "required": True, "placeholder": "",
                        "has_secret": True, "fingerprint": "****9999", "source_label": "Saved securely"}],
        "config_fields": [],
    })
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/plugins/demo/config", headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert "API Keys" in body and "Demo" in body
    assert _TOKENS_CSS in body and 'id="console"' in body
