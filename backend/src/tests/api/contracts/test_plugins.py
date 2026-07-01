"""Phase 5 read slice: ``GET /api/v1/plugins/{id}/config``.

RT11 live-shape promotion: stub the plugin registry + secret/config layers (the
underlying dependencies) and let the REAL ``plugin_state_view`` run, so the
``PluginConfig`` contract is validated against the live config-panel shape.
Unknown plugin id → 404 (the func returns ``None``).
"""

from __future__ import annotations

import types

from row_bot.api.v1.schemas.plugins import PluginConfig
from row_bot.web.views import plugins as console_plugins

from tests.api.conftest import async_client, make_api_app, run


def _manifest(pid="demo"):
    return types.SimpleNamespace(
        id=pid, name="Demo", version="1.0.0", icon="🔌", description="a plugin",
        author=types.SimpleNamespace(name="me"), license="MIT",
        settings={
            "api_keys": {"API_KEY": {"label": "API Key", "required": True,
                                     "placeholder": "paste key"}},
            "config": {"region": {"label": "Region", "type": "select",
                                  "options": ["us", "eu"]}},
        },
    )


def _tool():
    return types.SimpleNamespace(name="run", display_name="Run", description="do it")


def _stub(monkeypatch, manifest):
    reg = console_plugins.plugin_registry
    monkeypatch.setattr(reg, "get_manifest",
                        lambda pid: manifest if (manifest and pid == manifest.id) else None)
    monkeypatch.setattr(reg, "get_plugin_tools",
                        lambda pid: [_tool()] if (manifest and pid == manifest.id) else [])
    monkeypatch.setattr(reg, "get_plugin_skills", lambda pid: ["summarize"])
    monkeypatch.setattr(console_plugins, "masked_plugin_status",
                        lambda pid, key: {"has_secret": True, "fingerprint": "****1234",
                                          "source_label": "Saved securely"})
    monkeypatch.setattr(console_plugins.plugin_state, "get_plugin_config",
                        lambda pid, key, default=None: "us")


# ── RT11: schema promoted from a live plugin_state_view call ──────────────────


def test_live_plugin_state_promotes_to_contract(monkeypatch):
    _stub(monkeypatch, _manifest("demo"))
    parsed = PluginConfig(**console_plugins.plugin_state_view("demo"))
    assert parsed.id == "demo"
    assert parsed.author == "me"
    assert parsed.tools[0].display_name == "Run"
    assert parsed.skills == ["summarize"]
    assert parsed.key_fields[0].key == "API_KEY"
    assert parsed.key_fields[0].has_secret is True
    assert parsed.key_fields[0].fingerprint == "****1234"
    assert parsed.config_fields[0].key == "region"
    assert parsed.config_fields[0].options == ["us", "eu"]
    assert parsed.config_fields[0].current == "us"
    assert console_plugins.plugin_state_view("ghost") is None


# ── RT5: the plugin route is JWT-gated ────────────────────────────────────────


def test_plugin_config_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/plugins/demo/config")

    assert run(go()).status_code == 401


# ── Contract over HTTP (authed) ───────────────────────────────────────────────


def test_plugin_config_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, _manifest("demo"))

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/plugins/demo/config", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = PluginConfig(**resp.json())
    assert parsed.name == "Demo"
    assert parsed.config_fields[0].current == "us"


def test_unknown_plugin_is_404(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, _manifest("demo"))

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/plugins/ghost/config", headers=auth_headers)

    assert run(go()).status_code == 404


# ── OpenAPI publishes the route ───────────────────────────────────────────────


def test_openapi_lists_plugin_route(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    assert "/api/v1/plugins/{plugin_id}/config" in spec["paths"]
    assert "get" in spec["paths"]["/api/v1/plugins/{plugin_id}/config"]
