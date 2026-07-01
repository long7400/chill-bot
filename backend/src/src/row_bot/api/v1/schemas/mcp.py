"""Pydantic contract for ``GET /api/v1/mcp/servers/*`` reads (Phase 5).

Driven from a **live** ``web.views.mcp.server_editor_state`` call (RT11 — the
editor dict the HTMX ``render_editor`` builds, extracted so the API and the
console share one source). The MCP server editor does not flag unknown names: it
falls back to the blank new-server state (``editing=False``), so an unknown name
is 200 + the blank state (parity with the console editor).

``GET /api/v1/mcp/diagnostics`` returns the masked MCP config directly — an
operator-defined, schema-less object — so it is typed ``dict[str, Any]`` (the
console stringifies the same object into a ``<pre>`` block).
"""

from __future__ import annotations

from pydantic import BaseModel


class ServerEditorState(BaseModel):
    """``GET /api/v1/mcp/servers/new`` and ``/{name}`` body — server editor state."""

    editing: bool
    original_name: str
    name: str
    transport: str
    command: str
    args: str
    url: str
    connect_timeout: int
    env_count: int
    headers_count: int
