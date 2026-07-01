"""Phase 5 read slice: ``GET /api/v1/mcp/*``.

RT11 live-shape promotion: stub the MCP config layer (``get_servers`` for the
editor, ``load_config`` for diagnostics) — the underlying dependency — and let
the REAL ``server_editor_state`` / ``masked_config`` run. The diagnostics test
also verifies M1 (url-userinfo redaction): ``mask_mapping`` masks only key-NAME
matches, so a credential in a ``url`` value survives it and is redacted by the
router. ``/mcp/servers/new`` is registered before ``/{name}`` so the literal wins.
"""

from __future__ import annotations

import asyncio

from row_bot.api.v1.schemas.mcp import ServerEditorState
from row_bot.mcp_client import config as mcp_config
from row_bot.web.views import mcp as console_mcp

from tests.api.conftest import async_client, make_api_app, run


_SERVERS = {
    "fetch": {
        "transport": "stdio", "command": "uvx",
        "args": ["mcp-fetch", "--port", "1"], "url": "",
        "connect_timeout": 30, "env": {"A": "B"}, "headers": {},
    },
}

# A config whose url carries userinfo (M1) + a key-name secret (masked by
# mask_mapping) — exercises both the real masking and the router redaction.
_CONFIG = {
    "global": {"enabled": True},
    "servers": {"fetch": {
        "transport": "sse", "command": "",
        "url": "https://user:pass@db.internal:8080/sse",
        "env": {"API_KEY": "sk-secret-123"}, "headers": {},
    }},
}


def _stub(monkeypatch):
    monkeypatch.setattr(mcp_config, "get_servers", lambda *a, **kw: dict(_SERVERS))
    monkeypatch.setattr(mcp_config, "load_config", lambda: _CONFIG)


# ── RT11: schema promoted from a live server_editor_state call ────────────────


def test_live_server_editor_state_promotes_to_contract(monkeypatch):
    _stub(monkeypatch)
    parsed = ServerEditorState(**console_mcp.server_editor_state("fetch"))
    assert parsed.editing is True
    assert parsed.command == "uvx"
    assert parsed.args == "mcp-fetch\n--port\n1"
    assert parsed.env_count == 1
    assert parsed.headers_count == 0
    blank = ServerEditorState(**console_mcp.server_editor_state(None))
    assert blank.editing is False
    assert blank.transport == "stdio"


# ── RT5: the mcp routes are JWT-gated ─────────────────────────────────────────


def test_mcp_routes_without_token_are_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            results = await asyncio.gather(
                c.get("/api/v1/mcp/servers/new"),
                c.get("/api/v1/mcp/servers/fetch"),
                c.get("/api/v1/mcp/diagnostics"),
            )
            return [r.status_code for r in results]

    assert run(go()) == [401, 401, 401]


# ── Contract over HTTP (authed) ───────────────────────────────────────────────


def test_new_server_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/mcp/servers/new", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = ServerEditorState(**resp.json())
    assert parsed.editing is False
    assert parsed.transport == "stdio"


def test_server_detail_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/mcp/servers/fetch", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = ServerEditorState(**resp.json())
    assert parsed.editing is True
    assert parsed.command == "uvx"
    assert parsed.env_count == 1


def test_unknown_server_returns_blank_editor(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/mcp/servers/ghost", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = ServerEditorState(**resp.json())
    assert parsed.editing is False           # blank editor, not not_found


def test_diagnostics_with_token_masks_and_redacts(monkeypatch, api_app, auth_headers):
    """Real mask_mapping (key-name secrets) + router url-userinfo redaction (M1)."""
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/mcp/diagnostics", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    body = resp.json()
    assert body["global"]["enabled"] is True
    server = body["servers"]["fetch"]
    assert server["url"] == "https://***@db.internal:8080/sse"   # M1: userinfo redacted
    assert "pass" not in server["url"]
    assert server["env"]["API_KEY"] != "sk-secret-123"           # mask_mapping masked it


# ── OpenAPI publishes the routes ──────────────────────────────────────────────


def test_openapi_lists_mcp_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    for path in ("/api/v1/mcp/servers/new", "/api/v1/mcp/servers/{name}",
                 "/api/v1/mcp/diagnostics"):
        assert path in spec["paths"]
        assert "get" in spec["paths"][path]
