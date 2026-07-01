"""System sub-tab (Phase 7b) — local access, command execution, browser
automation, tunnels, and logging. Parity with the old System settings tab.

All getters/setters are pure service funcs (red-team A2: no AppState, no
ui.*). Tool enablement flows through ``tool_registry`` (whose ``set_enabled``
already invalidates the agent cache internally); per-tool config via the
``BaseTool.get_config/set_config`` instance API; tunnel via ``channels.config``
+ ``tunnel_manager``; the ngrok authtoken is a masked-sentinel secret
(red-team S3: rendered as a fingerprint only — the service layer reads it
server-side via ``api_keys.get_key`` + ``secret_store.fingerprint`` in
``services.system._ngrok_status``; templates never touch get_key/get_secret);
file-log level via ``logging_config``.

The original System tab carried no disk/network status rows (those live on the
Overview board), so this port is config-only — no status checks here.

Phase 6 slice 3b (RT6/D4/RT14): the pure data + write cores moved to
``row_bot.services.system``. This module re-exports them (so ``console.py`` /
``groups.py`` / tests resolving ``view.<name>`` keep working) and keeps only the
thin ``form`` adapters (form-decoding -> kwargs) + the Jinja rendering + the
Starlette route handlers.
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.services.system import (  # noqa: F401  (re-exported for console/tests)
    clear_authtoken,
    save_ops,
    save_shell_blocked_from_kwargs,
    save_tunnel_from_kwargs,
    save_workspace_from_kwargs,
    set_log_level_from_kwargs,
    system_data,
    toggle_tool,
)
from row_bot.web.console import _templates, action_fragment


def _bool(value) -> bool:
    return str(value).lower() in ("on", "true", "1", "yes")


# ── Form adapters (form-decoding -> ``*_from_kwargs`` cores) ──────────────────


def save_workspace(form) -> dict:
    return save_workspace_from_kwargs(workspace_root=form.get("workspace_root"))


def save_shell_blocked(form) -> dict:
    return save_shell_blocked_from_kwargs(blocked_commands=form.get("blocked_commands"))


def save_tunnel(form) -> dict:
    return save_tunnel_from_kwargs(
        provider=form.get("provider"),
        authtoken=form.get("authtoken"),
        expose=_bool(form.get("expose")),
    )


def set_log_level(form) -> dict:
    return set_log_level_from_kwargs(level=form.get("level"))


# ── Rendering ────────────────────────────────────────────────────────────────


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="system")
    ctx.update(system_data())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/system.html").render(**_ctx(request, **extra))


# ── Route handlers ───────────────────────────────────────────────────────────


async def tool_toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_tool((form.get("tool") or "").strip(), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def workspace_route(request: Request) -> HTMLResponse:
    result = save_workspace(await request.form())
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def shell_blocked_route(request: Request) -> HTMLResponse:
    result = save_shell_blocked(await request.form())
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def ops_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_ops(form.getlist("ops"))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def tunnel_route(request: Request) -> HTMLResponse:
    result = save_tunnel(await request.form())
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def tunnel_clear_route(request: Request) -> HTMLResponse:
    result = clear_authtoken()
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def log_level_route(request: Request) -> HTMLResponse:
    result = set_log_level(await request.form())
    return HTMLResponse(action_fragment(request, render_fragment, result))
