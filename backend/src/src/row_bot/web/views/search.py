"""Search sub-tab (Phase 6a) — retrieval compression + the 6 search/knowledge tools.

Parity slice of the old "Search" settings tab: a global compression-mode select,
a per-tool enable toggle for each of the 6 search tools, and masked Save/Clear
for the two that take an API key (Tavily, Wolfram Alpha). The config_schema
rendering loop is preserved for forward-compat (no search tool declares one yet).

Secret rule (red-team S3): key status is masked via ``masked_key_status`` —
plaintext never reaches a template. Writes are gated by ``SEARCH_KEY_ENVS`` so a
posted ``env`` can't target an unrelated secret (privilege escalation). No
AppState touch (red-team A2); ``set_enabled``/``set_global_config`` invalidate
the agent cache internally, and key writes call ``_clear_runtime_cache`` for
parity with the Providers tab.
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.api_keys import delete_key, set_key
from row_bot.tools.registry import (
    get_all_tools,
    get_global_config,
    is_enabled,
    set_enabled,
    set_global_config,
)

from row_bot.web.console import _templates, action_fragment
from row_bot.web.secrets import masked_key_status

# Exactly these 6 tool names render in the Search tab (settings.py:2484-2487).
SEARCH_TOOL_NAMES: list[str] = [
    "web_search",
    "duckduckgo",
    "wolfram_alpha",
    "arxiv",
    "wikipedia",
    "youtube",
]

# The only API keys this tab may write/clear — the route allowlist.
SEARCH_KEY_ENVS: set[str] = {"TAVILY_API_KEY", "WOLFRAM_ALPHA_APPID"}

# Setup instructions keyed by tool name (rendered behind a <details>).
_SETUP_GUIDES: dict[str, str] = {
    "web_search": (
        "Tavily powers web search. Sign up at app.tavily.com, create an API "
        "key, then paste it below."
    ),
    "wolfram_alpha": (
        "Wolfram|Alpha powers computation. Create an AppID at "
        "developer.wolframalpha.com, then paste it below."
    ),
}

_COMPRESSION_OPTIONS = [("off", "Off (default)"), ("deep", "Deep (LLM)")]


def _clear_runtime_cache() -> None:
    """Drop cached agent + LLM clients so a new key takes effect immediately."""
    try:
        from row_bot.agent import clear_agent_cache
        clear_agent_cache()
    except Exception:
        pass
    try:
        from row_bot.models import clear_llm_cache
        clear_llm_cache()
    except Exception:
        pass


def _key_row(env: str, label: str) -> dict:
    status = masked_key_status(env)
    return {
        "label": label,
        "env": env,
        "has_secret": status["has_secret"],
        "source_label": status["source_label"],
        "fingerprint": status["fingerprint"],
    }


def search_rows() -> list[dict]:
    """One card per search tool (order = SEARCH_TOOL_NAMES, not registry sort).

    Includes the masked status of each tool's required API key (if any) and the
    forward-compat config_schema (currently empty for all 6).
    """
    by_name = {t.name: t for t in get_all_tools()}
    rows: list[dict] = []
    for name in SEARCH_TOOL_NAMES:
        tool = by_name.get(name)
        if tool is None:
            continue  # a renamed/removed tool should not silently render stale UI
        keys = [
            _key_row(env, label)
            for label, env in (tool.required_api_keys or {}).items()
        ]
        rows.append({
            "name": name,
            "display_name": tool.display_name,
            "description": tool.description or "",
            "enabled": is_enabled(name),
            # "key_rows" (not "keys") — Jinja resolves t.keys as dict.keys method.
            "key_rows": keys,
            "setup": _SETUP_GUIDES.get(name, ""),
        })
    return rows


def search_state() -> dict:
    rows = search_rows()
    enabled = sum(1 for r in rows if r["enabled"])
    return {
        "rows": rows,
        "enabled_count": enabled,
        "total_count": len(rows),
        "compression_mode": get_global_config("compression_mode", "off"),
        "compression_options": _COMPRESSION_OPTIONS,
    }


def set_compression(mode: str) -> dict:
    if mode not in {"off", "deep"}:
        return {"ok": False, "message": "Unknown compression mode."}
    set_global_config("compression_mode", mode)
    return {"ok": True, "message": "Compression set to " + mode + "."}


def toggle_tool(name: str, enabled: bool) -> dict:
    if name not in SEARCH_TOOL_NAMES:
        return {"ok": False, "message": "Unknown tool."}
    set_enabled(name, bool(enabled))
    return {"ok": True, "message": f"{name} {'enabled' if enabled else 'disabled'}."}


def save_key(env: str, value: str) -> dict:
    if env not in SEARCH_KEY_ENVS:
        return {"ok": False, "message": "Unknown key."}
    value = (value or "").strip()
    if not value:
        return {"ok": False, "message": "Enter a key first."}
    set_key(env, value)
    _clear_runtime_cache()
    return {"ok": True, "message": "Key saved."}


def clear_key(env: str) -> dict:
    if env not in SEARCH_KEY_ENVS:
        return {"ok": False, "message": "Unknown key."}
    delete_key(env)
    _clear_runtime_cache()
    return {"ok": True, "message": "Key cleared."}


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx.update(search_state())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/search.html").render(**_ctx(request, **extra))


# ── Route handlers ───────────────────────────────────────────────────────────

def _bool(form_value) -> bool:
    return str(form_value).lower() in ("on", "true", "1", "yes")


async def set_compression_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = set_compression(form.get("mode", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def toggle_tool_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_tool(form.get("name", ""), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def save_key_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_key(form.get("env", ""), form.get("value", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def clear_key_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = clear_key(form.get("env", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))
