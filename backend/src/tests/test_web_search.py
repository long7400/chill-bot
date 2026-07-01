"""Phase 6a Search — compression + 6 search tools + masked-key allowlist logic +
integration (tools group nav, CSRF on writes).

Red-team S3 is covered repo-wide by test_web_providers.test_no_template_reads_
plaintext_secret (no template may call a plaintext getter). Here we assert the
SEARCH_KEY_ENVS allowlist gates key writes (privilege-escalation guard) and that
only the 6 known search tools render.
"""

from __future__ import annotations

import asyncio
import re
import types

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.views import search

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


def _tool(name, display, keys=None, desc="A tool"):
    return types.SimpleNamespace(
        name=name, display_name=display, description=desc,
        required_api_keys=keys or {},
    )


@pytest.fixture(autouse=True)
def _stub_registry(monkeypatch):
    """Deterministic tool set incl. a non-search tool (to prove filtering)."""
    monkeypatch.setattr(search, "get_all_tools", lambda: [
        _tool("web_search", "Web Search", {"Tavily API Key": "TAVILY_API_KEY"}),
        _tool("duckduckgo", "DuckDuckGo"),
        _tool("wolfram_alpha", "Wolfram|Alpha", {"Wolfram Alpha App ID": "WOLFRAM_ALPHA_APPID"}),
        _tool("some_other_tool", "Other", desc="not a search tool"),
    ])
    monkeypatch.setattr(search, "is_enabled", lambda n: n == "web_search")
    monkeypatch.setattr(search, "get_global_config", lambda k, d=None: "deep" if k == "compression_mode" else d)
    monkeypatch.setattr(search, "masked_key_status", lambda env: {
        "env": env, "configured": env == "TAVILY_API_KEY", "has_secret": env == "TAVILY_API_KEY",
        "source": "keyring", "source_label": "Saved securely", "fingerprint": "****1234",
    })
    yield


# ── Data builder ────────────────────────────────────────────────────────────

def test_search_rows_filter_to_known_tools_and_mask_keys():
    rows = {r["name"]: r for r in search.search_rows()}
    assert set(rows) == {"web_search", "duckduckgo", "wolfram_alpha"}
    assert "some_other_tool" not in rows  # filtered out
    assert rows["web_search"]["enabled"] is True
    [key] = rows["web_search"]["key_rows"]
    assert key["env"] == "TAVILY_API_KEY"
    assert key["has_secret"] is True and key["fingerprint"] == "****1234"
    assert rows["duckduckgo"]["key_rows"] == []  # no key
    st = search.search_state()
    assert st["enabled_count"] == 1 and st["total_count"] == 3
    assert st["compression_mode"] == "deep"


# ── Write logic ─────────────────────────────────────────────────────────────

def test_set_compression_validates(monkeypatch):
    written = {}
    monkeypatch.setattr(search, "set_global_config", lambda k, v: written.__setitem__(k, v))
    assert search.set_compression("deep")["ok"] is True
    assert written == {"compression_mode": "deep"}
    assert search.set_compression("bogus")["ok"] is False


def test_toggle_tool_rejects_unknown(monkeypatch):
    toggled: list = []
    monkeypatch.setattr(search, "set_enabled", lambda name, val: toggled.append((name, val)))
    assert search.toggle_tool("web_search", True)["ok"] is True
    assert search.toggle_tool("not_a_search_tool", True)["ok"] is False
    assert toggled == [("web_search", True)]  # only the known tool reached set_enabled


def test_save_key_allowlist(monkeypatch):
    monkeypatch.setattr(search, "set_key", lambda *a: pytest.fail("must not save"))
    assert search.save_key("ROW_BOT_SESSION_SECRET", "x")["ok"] is False  # arbitrary env rejected


def test_save_key_strips_and_clears_cache(monkeypatch):
    calls: dict = {}
    monkeypatch.setattr(search, "set_key", lambda env, val: calls.__setitem__("set", (env, val)))
    monkeypatch.setattr(search, "_clear_runtime_cache", lambda: calls.__setitem__("cleared", True))
    result = search.save_key("TAVILY_API_KEY", "  abc  ")
    assert result["ok"] is True
    assert calls["set"] == ("TAVILY_API_KEY", "abc")
    assert calls["cleared"] is True


def test_empty_value_not_saved(monkeypatch):
    monkeypatch.setattr(search, "set_key", lambda *a: pytest.fail("must not save empty"))
    assert search.save_key("TAVILY_API_KEY", "   ")["ok"] is False


def test_clear_key_allowlist(monkeypatch):
    monkeypatch.setattr(search, "delete_key", lambda *a: pytest.fail("must not delete"))
    assert search.clear_key("GITHUB_TOKEN")["ok"] is False
    deleted: list = []
    monkeypatch.setattr(search, "delete_key", lambda env: deleted.append(env))
    monkeypatch.setattr(search, "_clear_runtime_cache", lambda: None)
    assert search.clear_key("WOLFRAM_ALPHA_APPID")["ok"] is True
    assert deleted == ["WOLFRAM_ALPHA_APPID"]


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    monkeypatch.setattr(search, "search_state", lambda: {
        "rows": [{
            "name": "web_search", "display_name": "Web Search", "description": "Search the web",
            "enabled": True, "setup": "Sign up at app.tavily.com",
            "key_rows": [{"label": "Tavily API Key", "env": "TAVILY_API_KEY",
                          "has_secret": True, "source_label": "Saved securely", "fingerprint": "****1234"}],
        }],
        "enabled_count": 1, "total_count": 6,
        "compression_mode": "off", "compression_options": [("off", "Off"), ("deep", "Deep")],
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


def test_tools_area_renders_search_subtab(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools")
    body = asyncio.run(go()).text
    assert "rb-subtabs" in body
    assert "Search" in body and "Skills" in body and "MCP" in body and "Plugins" in body
    assert "Web Search" in body and "****1234" in body     # masked fingerprint
    assert "1 of 6" in body                                # enabled metric


def test_subtab_fragment_route(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/search")
    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert "Web Search" in resp.text


def test_save_key_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/tools/search/save-key",
                                data={"env": "TAVILY_API_KEY", "value": "x"})
    assert asyncio.run(go()).status_code == 403


def test_toggle_with_csrf_persists(console_app, monkeypatch):
    monkeypatch.setattr(search, "set_enabled", lambda *a: None)
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/tools/search/toggle-tool",
                                data={"name": "web_search", "enabled": "on"},
                                headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert "web_search enabled" in resp.text   # flash in refreshed fragment
