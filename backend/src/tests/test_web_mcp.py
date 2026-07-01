"""Phase 6b MCP — server+tool data mapping, add/edit/save (rename, env/headers
JSON, blank-keeps-existing), allowlist on toggles, masked diagnostics, and
integration (CSRF on writes). Secrets in env/headers are masked via mask_mapping
at display and never echoed back in the editor (red-team S3).
"""

from __future__ import annotations

import asyncio
import re

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.views import mcp

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


@pytest.fixture(autouse=True)
def _stub_mcp(monkeypatch):
    monkeypatch.setattr(mcp.mcp_config, "get_servers", lambda **k: {
        "weather": {
            "enabled": True, "transport": "stdio", "command": "npx",
            "args": ["-y", "server"], "url": "", "env": {"API_TOKEN": "secret123abc"},
            "headers": {"Authorization": "Bearer xyz789abc"}, "connect_timeout": 30,
        },
        "disabled_one": {
            "enabled": False, "transport": "streamable_http", "command": "", "args": [],
            "url": "https://x/mcp", "env": {}, "headers": {}, "connect_timeout": 30,
        },
    })
    monkeypatch.setattr(mcp.mcp_runtime, "get_status_summary", lambda: {
        "enabled": True, "sdk_available": True, "server_count": 2,
        "connected_server_count": 1, "enabled_server_count": 1,
        "tool_count": 2, "enabled_tool_count": 1, "destructive_tool_count": 1,
        "servers": {"weather": {"status": "connected", "last_error": ""}},
        "tools": {"weather": [
            {"name": "get_forecast", "enabled": True, "destructive": False, "requires_approval": False},
            {"name": "delete_cache", "enabled": False, "destructive": True, "requires_approval": True},
        ]},
    })
    monkeypatch.setattr(mcp, "conflicts_for_server", lambda n, c: [])
    yield


# ── Data builder ────────────────────────────────────────────────────────────

def test_server_rows_mask_secrets_and_map_tools():
    rows = {r["name"]: r for r in mcp.server_rows()}
    w = rows["weather"]
    assert w["status"] == "connected" and w["enabled"] is True
    assert w["env_count"] == 1
    # mask_mapping redacts the API_TOKEN value (never the plaintext).
    assert w["env_masked"]["API_TOKEN"] != "secret123abc"
    assert "secret123abc" not in str(w["env_masked"])
    [tool] = [t for t in w["tools"] if t["name"] == "delete_cache"]
    assert tool["destructive"] is True and tool["requires_approval"] is True
    assert "disabled_one" in rows and rows["disabled_one"]["enabled"] is False


# ── Write logic ─────────────────────────────────────────────────────────────

def test_toggle_server_unknown_rejected(monkeypatch):
    monkeypatch.setattr(mcp.mcp_config, "set_server_enabled", lambda *a: pytest.fail("must not toggle"))
    assert mcp.toggle_server("ghost", True)["ok"] is False


def test_toggle_tool_unknown_server_rejected(monkeypatch):
    monkeypatch.setattr(mcp.mcp_config, "set_tool_enabled", lambda *a: pytest.fail("must not toggle"))
    assert mcp.toggle_tool("ghost", "t", True)["ok"] is False


def test_server_from_form_blank_env_keeps_existing():
    form = {"name": "weather", "transport": "stdio", "command": "npx",
            "args": "-y\nserver", "url": "", "env": "", "headers": "", "connect_timeout": "30"}
    cfg, err = mcp._server_from_form(form, {"env": {"K": "v"}, "headers": {"H": "1"}})
    assert err == "" and cfg is not None
    assert cfg["env"] == {"K": "v"}          # blank → keep existing
    assert cfg["headers"] == {"H": "1"}
    assert cfg["args"] == ["-y", "server"]   # newline-split


def test_server_from_form_rejects_bad_env_json():
    cfg, err = mcp._server_from_form({"name": "x", "env": "{not json"}, None)
    assert cfg is None and "valid JSON" in err


def test_server_from_form_requires_name():
    cfg, err = mcp._server_from_form({"name": ""}, None)
    assert cfg is None and "name" in err.lower()


def test_server_from_form_clamps_timeout():
    for raw, expected in [("0", 1.0), ("-5", 1.0), ("999", 120.0), ("notanumber", 30.0), ("45", 45.0)]:
        cfg, err = mcp._server_from_form({"name": "x", "transport": "stdio", "connect_timeout": raw}, None)
        assert err == "" and cfg["connect_timeout"] == expected


def test_save_server_rename_deletes_old(monkeypatch):
    calls: list = []
    monkeypatch.setattr(mcp.mcp_config, "upsert_server", lambda n, c: calls.append(("upsert", n)))
    monkeypatch.setattr(mcp.mcp_config, "delete_server", lambda n: calls.append(("delete", n)))
    result = mcp.save_server("old", {"name": "renamed", "transport": "stdio", "command": "c",
                                      "args": "", "url": "", "env": "", "headers": "",
                                      "connect_timeout": "30", "enabled": ""})
    assert result["ok"] is True
    assert ("upsert", "renamed") in calls and ("delete", "old") in calls


def test_save_server_rename_collision_rejected(monkeypatch):
    monkeypatch.setattr(mcp.mcp_config, "upsert_server", lambda *a: pytest.fail("must not upsert"))
    result = mcp.save_server("old", {"name": "disabled_one", "transport": "stdio", "command": "",
                                      "args": "", "url": "", "env": "", "headers": "",
                                      "connect_timeout": "30", "enabled": ""})
    assert result["ok"] is False and "already exists" in result["message"].lower()


def test_diagnostics_uses_masked_config(monkeypatch):
    monkeypatch.setattr(mcp.mcp_config, "masked_config",
                        lambda: {"servers": {"weather": {"env": {"API_TOKEN": "redacted-val"}}}})
    out = mcp.diagnostics()
    assert "API_TOKEN" in out
    # The masked_config fn is the only source; assert its redacted value is present.
    assert "redacted-val" in out


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    monkeypatch.setattr(mcp, "server_rows", lambda: [{
        "name": "weather", "enabled": True, "transport": "stdio", "status": "connected",
        "last_error": "", "command": "npx", "args": ["-y"], "url": "",
        "connect_timeout": 30, "env_masked": {"API_TOKEN": "abc…xyz"}, "headers_masked": {},
        "env_count": 1, "headers_count": 0,
        "tools": [{"name": "get_forecast", "description": "weather", "enabled": True,
                   "destructive": False, "requires_approval": False}],
        "conflicts": [],
    }])
    monkeypatch.setattr(mcp, "_summary", lambda: {
        "enabled": True, "sdk_available": True, "server_count": 1,
        "connected_server_count": 1, "enabled_tool_count": 1,
        "destructive_tool_count": 0, "tool_count": 1,
    })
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


def test_mcp_subtab_renders_servers_and_tools(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/mcp")
    body = asyncio.run(go()).text
    assert "MCP Servers" in body and "weather" in body
    assert "get_forecast" in body
    assert "secret" not in body.split("API_TOKEN")[-1].split("\n")[0]  # no plaintext near the key


def test_toggle_server_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/tools/mcp/toggle-server", data={"name": "weather"})
    assert asyncio.run(go()).status_code == 403


def test_toggle_tool_with_csrf_persists(console_app, monkeypatch):
    monkeypatch.setattr(mcp.mcp_config, "get_servers", lambda **k: {"weather": {}})
    monkeypatch.setattr(mcp.mcp_config, "set_tool_enabled", lambda *a: None)
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/tools/mcp/toggle-tool",
                                data={"server": "weather", "tool": "get_forecast", "enabled": "on"},
                                headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200 and "Tool updated" in resp.text


# ── Phase 5: Option D — every GET returns the full shell ─────────────────────
# The htmx-vs-full split is moot under Option D: both paths return the full
# shell (stylesheet + #console) wrapping the route's content. Parametrized over
# the three MCP GET routes — each asserts full shell + its content marker.

_TOKENS_CSS = '<link rel="stylesheet" href="/static/css/tokens.css">'

_MCP_FULL_CASES = [
    ("/area/tools/mcp/new", "New MCP server"),
    ("/area/tools/mcp/edit?name=weather", "Edit server"),
    ("/area/tools/mcp/diagnostics", "MCP diagnostics"),
]


@pytest.mark.parametrize("url,marker", _MCP_FULL_CASES)
def test_mcp_get_returns_full_shell(console_app, url, marker):
    # HX-Request asserted to lock the Option D contract (no is_htmx branching).
    async def go():
        async with _client(console_app) as c:
            return await c.get(url, headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert marker in body
    assert _TOKENS_CSS in body and 'id="console"' in body
