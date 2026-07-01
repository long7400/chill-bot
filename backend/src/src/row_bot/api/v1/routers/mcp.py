"""``GET /api/v1/mcp/*`` reads (Phase 5) — JWT-gated MCP server reads.

REST twins of the HTMX MCP editor (``/area/tools/mcp/new`` +
``/area/tools/mcp/edit``) and the diagnostics dump. The server editor state is
read from the console MCP view's ``server_editor_state`` (extracted from
``render_editor`` so both surfaces share one source); the diagnostics dump is the
masked MCP config straight from ``mcp_config``. These are view-coupled, so the
lift to ``services/`` is deferred to Phase 8; the view import is deferred to the
handler. ``/mcp/servers/new`` is registered before ``/{name}`` so the literal
wins.

Lives on the protected router (RT5). Sync config reads → plain ``def`` (RT10).
An unknown server name is 200 + the blank editor state (parity with the console,
which does not flag not_found).
"""

from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.mcp import ServerEditorState

router = APIRouter(tags=["mcp"])

# ``mask_mapping`` redacts only VALUES whose KEY name matches the secret regex,
# so a credential embedded in a url value (``https://user:pass@host``) survives
# it. Redact userinfo in any url-like string so the diagnostics dump cannot
# exfiltrate it via a bearer-JWT request off-loopback (M1). Targets only the
# ``://user[:pass]@`` slice before the first path/query char, so a url with no
# userinfo (or a non-url string) is untouched.
_USERINFO_RE = re.compile(r"(://)[^/?#]*@")


def _redact_url_userinfo(value: Any) -> Any:
    """Recursively redact ``://user:pass@`` userinfo in url-like string values."""
    if isinstance(value, str):
        return _USERINFO_RE.sub(r"\1***@", value)
    if isinstance(value, dict):
        return {k: _redact_url_userinfo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_redact_url_userinfo(v) for v in value]
    return value


@router.get(
    "/mcp/servers/new",
    response_model=ServerEditorState,
    summary="Blank MCP server editor form state.",
)
@to_api_exception
def new_server() -> ServerEditorState:
    from row_bot.web.views import mcp as console_mcp

    return ServerEditorState(**console_mcp.server_editor_state(None))


@router.get(
    "/mcp/servers/{name}",
    response_model=ServerEditorState,
    summary="MCP server editor form state for an existing server.",
)
@to_api_exception
def server_detail(name: str) -> ServerEditorState:
    from row_bot.web.views import mcp as console_mcp

    return ServerEditorState(**console_mcp.server_editor_state(name))


@router.get(
    "/mcp/diagnostics",
    summary="Masked MCP server configuration (diagnostics dump).",
)
@to_api_exception
def mcp_diagnostics() -> dict[str, Any]:
    from row_bot.mcp_client import config as mcp_config

    return _redact_url_userinfo(mcp_config.masked_config())
