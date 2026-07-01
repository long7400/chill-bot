"""Utilities sub-tab (Phase 7b) — lightweight productivity tool toggles.

Parity with the old Utilities settings tab: a per-tool enable switch for the
utility tools (task, timer, url_reader, calculator, weather, chart,
system_info, conversation_search, tool_recipe_builder). The old tab was purely
a toggle list (no maintenance actions), so this is too. Pure ``tool_registry``
only (red-team A2); ``set_enabled`` invalidates the agent cache internally.
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.tools.registry import get_tool, is_enabled, set_enabled

from row_bot.web.console import _templates, action_fragment

# Utility tool slugs (parity with ui/settings.py:_build_utilities_tab).
_UTILITY_TOOLS = [
    "task", "timer", "url_reader", "calculator", "weather", "chart",
    "system_info", "conversation_search", "tool_recipe_builder",
]


def _bool(value) -> bool:
    return str(value).lower() in ("on", "true", "1", "yes")


def utilities_data() -> dict:
    """Pure: the loaded utility tools with display name + enabled flag."""
    rows = []
    for name in _UTILITY_TOOLS:
        tool = get_tool(name)
        if not tool:
            continue  # tool not installed/loaded — skip, don't render a dead row
        rows.append({
            "name": name,
            "display": getattr(tool, "display_name", name),
            "description": getattr(tool, "description", ""),
            "enabled": is_enabled(name),
        })
    return {
        "tools": rows,
        "enabled_count": sum(1 for r in rows if r["enabled"]),
        "available_count": len(rows),
    }


def toggle(name: str, enabled: bool) -> dict:
    if not get_tool(name):
        return {"ok": False, "message": f"{name} tool not found."}
    set_enabled(name, bool(enabled))
    return {"ok": True, "message": f"{name} {'enabled' if enabled else 'disabled'}."}


# ── Rendering ────────────────────────────────────────────────────────────────

def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="system")
    ctx.update(utilities_data())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/utilities.html").render(**_ctx(request, **extra))


# ── Route handlers ───────────────────────────────────────────────────────────

async def toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle((form.get("tool") or "").strip(), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))
