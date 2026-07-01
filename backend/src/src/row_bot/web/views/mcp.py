"""MCP sub-tab (Phase 6b) — Model Context Protocol server management.

Parity slice of the old ``ui/mcp_settings.py`` tab: the global MCP switch,
per-server cards (enable, live status, discovered tools with per-tool enable +
require-approval toggles, masked env/headers, conflicts), add/edit server,
test (probe), refresh, delete, and a masked diagnostics dump. The marketplace
browser, JSON import, in-app runtime install, and resources/prompts utilities
are deferred (disabled buttons) — they are operational extras; the core config
capability (manage servers + tools) is the parity must-have.

Secret rule (red-team S3): ``server_cfg['env']``/``['headers']`` may hold tokens.
Display goes through ``mcp_client.logging.mask_mapping`` (redacts any key matching
key|token|secret|password|authorization|cookie); the diagnostics dump uses
``config.masked_config()`` ONLY. The edit form never echoes a secret back — env/
headers are accepted as fresh JSON ("paste to replace; blank keeps existing"). No
AppState (red-team A2): all state flows through ``mcp_client.config``.

Heavy ops (``probe_server``/``refresh_server`` block up to ~35s) run off the event
loop via ``asyncio.to_thread``.
"""

from __future__ import annotations

import asyncio
import json
import logging

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.mcp_client import config as mcp_config
from row_bot.mcp_client import runtime as mcp_runtime
from row_bot.mcp_client.conflicts import conflicts_for_server
from row_bot.mcp_client.logging import mask_mapping

from row_bot.web.console import _templates, shell_response, action_fragment

logger = logging.getLogger(__name__)

# Canonical transports offered in the editor (normalize_server_config maps variants).
VALID_TRANSPORTS = ["stdio", "streamable_http", "sse"]
# Env/headers keys whose VALUES are redacted in any rendered view (defense vs.
# echoing tokens); also enforced by mask_mapping at display time.
_SECRET_HINT = "redacted"


def _summary() -> dict:
    s = mcp_runtime.get_status_summary()
    return {
        "enabled": bool(s.get("enabled")),
        "sdk_available": bool(s.get("sdk_available")),
        "server_count": s.get("server_count", 0),
        "connected_server_count": s.get("connected_server_count", 0),
        "enabled_tool_count": s.get("enabled_tool_count", 0),
        "destructive_tool_count": s.get("destructive_tool_count", 0),
        "tool_count": s.get("tool_count", 0),
    }


def _tool_rows(tools: list[dict]) -> list[dict]:
    rows = []
    for t in tools or []:
        rows.append({
            "name": t.get("name") or t.get("prefixed_name") or "",
            "description": t.get("description") or "",
            "enabled": bool(t.get("enabled")),
            "destructive": bool(t.get("destructive")),
            "requires_approval": bool(t.get("requires_approval")),
        })
    rows.sort(key=lambda r: (not r["enabled"], r["name"]))
    return rows


def _server_row(name: str, scfg: dict, status: dict, tools: list[dict]) -> dict:
    conflicts = conflicts_for_server(name, scfg)
    return {
        "name": name,
        "enabled": bool(scfg.get("enabled")),
        "transport": scfg.get("transport") or "stdio",
        "status": status.get("status") or "not_started",
        "last_error": status.get("last_error") or "",
        "command": scfg.get("command") or "",
        "args": scfg.get("args") or [],
        "url": scfg.get("url") or "",
        "connect_timeout": scfg.get("connect_timeout") or 30,
        "env_masked": mask_mapping(scfg.get("env") or {}),
        "headers_masked": mask_mapping(scfg.get("headers") or {}),
        "env_count": len(scfg.get("env") or {}),
        "headers_count": len(scfg.get("headers") or {}),
        "tools": _tool_rows(tools),
        "conflicts": [c.message for c in conflicts],
    }


def server_rows() -> list[dict]:
    cfg_servers = mcp_config.get_servers()
    summary = mcp_runtime.get_status_summary()
    catalog = summary.get("tools", {})
    statuses = summary.get("servers", {})
    rows = []
    for name, scfg in cfg_servers.items():
        rows.append(_server_row(name, scfg, statuses.get(name, {}), catalog.get(name, [])))
    rows.sort(key=lambda r: r["name"])
    return rows


def mcp_state() -> dict:
    return {"summary": _summary(), "servers": server_rows(), "transports": VALID_TRANSPORTS}


def _parse_json_field(raw: str, field: str):
    """Parse a JSON object field; return ({}, error_msg). Empty → ({}, None) = keep."""
    raw = (raw or "").strip()
    if not raw:
        return None, None  # sentinel: keep existing
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        return None, f"{field} is not valid JSON: {exc.msg}"
    if not isinstance(parsed, dict):
        return None, f"{field} must be a JSON object."
    return parsed, None


def _server_from_form(form, existing: dict | None) -> tuple[dict | None, str]:
    """Build a raw server_config from the editor form. Returns (cfg, error)."""
    name = (form.get("name") or "").strip()
    if not name:
        return None, "A server name is required."
    transport = form.get("transport") or "stdio"
    if transport not in VALID_TRANSPORTS:
        return None, "Unknown transport."
    args_raw = (form.get("args") or "").strip()
    args = [a for a in args_raw.splitlines() if a.strip()] if args_raw else []
    env_parsed, err = _parse_json_field(form.get("env") or "", "Environment")
    if err:
        return None, err
    headers_parsed, err = _parse_json_field(form.get("headers") or "", "Headers")
    if err:
        return None, err
    try:
        timeout = float(form.get("connect_timeout") or 30)
    except (TypeError, ValueError):
        timeout = 30.0
    # Clamp server-side (the form enforces min/max client-side, but don't trust it):
    # 0/negative would make probe/refresh time out instantly with a confusing error.
    timeout = max(1.0, min(120.0, timeout))
    existing = existing or {}
    # Blank env/headers → keep existing (never wipe secrets on an empty submit).
    env = env_parsed if env_parsed is not None else (existing.get("env") or {})
    headers = headers_parsed if headers_parsed is not None else (existing.get("headers") or {})
    cfg = {
        "enabled": bool(form.get("enabled")),
        "transport": transport,
        "command": (form.get("command") or "").strip(),
        "args": args,
        "url": (form.get("url") or "").strip(),
        "env": env,
        "headers": headers,
        "connect_timeout": timeout,
    }
    return cfg, ""


# ── Pure write fns ───────────────────────────────────────────────────────────

def set_global(enabled: bool) -> dict:
    mcp_config.set_global_enabled(bool(enabled))
    return {"ok": True, "message": f"MCP {'enabled' if enabled else 'disabled'}."}


def toggle_server(name: str, enabled: bool) -> dict:
    if name not in mcp_config.get_servers():
        return {"ok": False, "message": "Unknown server."}
    mcp_config.set_server_enabled(name, bool(enabled))
    return {"ok": True, "message": f"{name} {'enabled' if enabled else 'disabled'}."}


def toggle_tool(server: str, tool: str, enabled: bool) -> dict:
    if server not in mcp_config.get_servers():
        return {"ok": False, "message": "Unknown server."}
    mcp_config.set_tool_enabled(server, tool, bool(enabled))
    return {"ok": True, "message": "Tool updated."}


def toggle_tool_approval(server: str, tool: str, requires: bool) -> dict:
    if server not in mcp_config.get_servers():
        return {"ok": False, "message": "Unknown server."}
    mcp_config.set_tool_requires_approval(server, tool, bool(requires))
    return {"ok": True, "message": "Approval setting updated."}


def save_server(original_name: str, form) -> dict:
    servers = mcp_config.get_servers()
    existing = servers.get(original_name) if original_name else None
    cfg, err = _server_from_form(form, existing)
    if cfg is None:
        return {"ok": False, "message": err or "Could not save the server."}
    new_name = (form.get("name") or "").strip()
    try:
        if original_name and original_name != new_name:
            # Rename = delete old then upsert new (parity with the old dialog).
            if new_name in servers and new_name != original_name:
                return {"ok": False, "message": f"A server named {new_name} already exists."}
            mcp_config.upsert_server(new_name, cfg)
            mcp_config.delete_server(original_name)
        else:
            mcp_config.upsert_server(new_name, cfg)
    except Exception as exc:
        logger.warning("mcp save_server failed: %s", exc)
        return {"ok": False, "message": "Could not save the server."}
    return {"ok": True, "message": f"Saved {new_name}."}


def remove_server(name: str) -> dict:
    if name not in mcp_config.get_servers():
        return {"ok": False, "message": "Unknown server."}
    mcp_config.delete_server(name)
    return {"ok": True, "message": f"Removed {name}."}


async def probe(name: str) -> dict:
    """Test-connect to a server off the event loop (blocks up to ~35s)."""
    servers = mcp_config.get_servers()
    if name not in servers:
        return {"ok": False, "message": "Unknown server."}
    try:
        result = await asyncio.to_thread(mcp_runtime.probe_server, name, servers[name])
    except Exception as exc:
        logger.warning("mcp probe %s failed: %s", name, exc)
        return {"ok": False, "message": f"Probe failed: {exc}"}
    if result.get("ok"):
        n = result.get("tool_count", 0)
        return {"ok": True, "message": f"Connected — {n} tool(s) discovered."}
    return {"ok": False, "message": f"Could not connect: {result.get('error') or 'unknown error'}"}


async def refresh(name: str) -> dict:
    if name not in mcp_config.get_servers():
        return {"ok": False, "message": "Unknown server."}
    try:
        await asyncio.to_thread(mcp_runtime.refresh_server, name)
    except Exception as exc:
        logger.warning("mcp refresh %s failed: %s", name, exc)
        return {"ok": False, "message": f"Refresh failed: {exc}"}
    return {"ok": True, "message": f"Refreshed {name}."}


def diagnostics() -> str:
    """Masked config dump — masked_config() is the ONLY config path to a template."""
    return json.dumps(mcp_config.masked_config(), indent=2, sort_keys=True)


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx.update(mcp_state())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/mcp.html").render(**_ctx(request, **extra))


def server_editor_state(name: str | None = None) -> dict:
    """Editor form state for a server (blank when name is empty/unknown).

    Pure projection over the MCP config so the HTMX editor and the REST
    ``/api/v1/mcp/servers/*`` reads share one source. Unknown names fall back to
    the blank new-server state (the console editor does not flag not_found).
    """
    servers = mcp_config.get_servers()
    if name and name in servers:
        scfg = servers[name]
        return {
            "editing": True, "original_name": name, "name": name,
            "transport": scfg.get("transport") or "stdio",
            "command": scfg.get("command") or "", "args": "\n".join(scfg.get("args") or []),
            "url": scfg.get("url") or "", "connect_timeout": scfg.get("connect_timeout") or 30,
            "env_count": len(scfg.get("env") or {}), "headers_count": len(scfg.get("headers") or {}),
        }
    return {
        "editing": False, "original_name": "", "name": "", "transport": "stdio",
        "command": "", "args": "", "url": "", "connect_timeout": 30,
        "env_count": 0, "headers_count": 0,
    }


def render_editor(request: Request, name: str | None = None) -> str:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx["editor"] = server_editor_state(name)
    ctx["transports"] = VALID_TRANSPORTS
    return _templates.get_template("console/groups/mcp_edit.html").render(**ctx)


# ── Route handlers ───────────────────────────────────────────────────────────

def _bool(form_value) -> bool:
    return str(form_value).lower() in ("on", "true", "1", "yes")


async def set_global_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = set_global(_bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def toggle_server_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_server(form.get("name", ""), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def toggle_tool_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_tool(form.get("server", ""), form.get("tool", ""), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def toggle_approval_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_tool_approval(form.get("server", ""), form.get("tool", ""), _bool(form.get("requires")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def new_route(request: Request) -> HTMLResponse:
    return shell_response(request, area="tools", content_html=render_editor(request, None))


async def edit_route(request: Request) -> HTMLResponse:
    return shell_response(
        request, area="tools",
        content_html=render_editor(request, request.query_params.get("name", "")),
    )


async def save_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_server(form.get("original_name", ""), form)
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def delete_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = remove_server(form.get("name", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def test_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = await probe(form.get("name", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def refresh_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = await refresh(form.get("name", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def diagnostics_route(request: Request) -> HTMLResponse:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx["diagnostics"] = diagnostics()
    fragment = _templates.get_template("console/groups/_mcp_diagnostics.html").render(**ctx)
    return shell_response(request, area="tools", content_html=fragment)
