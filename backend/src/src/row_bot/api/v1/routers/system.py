"""``/api/v1/system*`` read + writes (Phase 6, slice 3b) — JWT-gated.

REST twin of the HTMX System sub-tab (filesystem/shell/browser tool controls,
allowed filesystem operations, tunnel settings, the masked ngrok authtoken, and
the file-log level). The read maps the lifted pure data func
``row_bot.services.system.system_data`` to a response model; the write handlers
call the lifted ``*_from_kwargs`` cores + primitive mutators (RT6/D4) and
surface their ``{"ok","message"}`` dicts as :class:`ActionResponse` — no new
business logic; the running core is the parity oracle (RT11).

Every core is a plain sync ``def`` (quick config writes, no blocking work), so
every handler is a plain ``def`` (FastAPI threadpool — RT10) wrapped in
:func:`to_api_exception` (JSON 500 on an unexpected raise, RT17). A core
``ok:False`` (unknown tool / filesystem-not-found / invalid log level) maps to
HTTP 400 via ``_raise_if_failed``; the always-ok tunnel + clear-authtoken cores
return ``ActionResponse`` verbatim. No destructive op here — the D5
``:prepare``/``:execute`` gate (all 4 irreversible ops) closed in slice 2.

Lives on the protected router, so ``require_api_auth`` gates every route (RT5).
``services.system`` is pure (no console deps), so it is imported at module
load — unlike the view-coupled routers that defer the import.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.system import (
    LogLevelRequest,
    OpsRequest,
    ShellBlockedRequest,
    SystemDataResponse,
    ToolToggleRequest,
    TunnelRequest,
    WorkspaceRequest,
)
from row_bot.api.v1.schemas.workflows import ActionResponse
from row_bot.services import system as cores

router = APIRouter(tags=["system"])


def _action(result: dict) -> ActionResponse:
    return ActionResponse(
        ok=bool(result.get("ok")), message=str(result.get("message", ""))
    )


def _raise_if_failed(result: dict) -> ActionResponse:
    """Map a service ``{ok,message}`` result: ok→200 body, else HTTP 400 + message."""
    if not result.get("ok"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(result.get("message", "request failed")),
        )
    return _action(result)


# ── Read ──────────────────────────────────────────────────────────────────────


@router.get(
    "/system",
    response_model=SystemDataResponse,
    summary="System-tab state: tools, allowed ops, tunnel, masked ngrok token, log level.",
)
@to_api_exception
def system_overview() -> SystemDataResponse:
    return SystemDataResponse(**cores.system_data())


# ── Writes ────────────────────────────────────────────────────────────────────


@router.post(
    "/system:tool-toggle",
    response_model=ActionResponse,
    summary="Enable or disable a tool (filesystem | shell | browser).",
)
@to_api_exception
def toggle_tool(body: ToolToggleRequest) -> ActionResponse:
    return _raise_if_failed(cores.toggle_tool(body.name, body.enabled))


@router.post(
    "/system:workspace",
    response_model=ActionResponse,
    summary="Set the filesystem tool workspace root.",
)
@to_api_exception
def save_workspace(body: WorkspaceRequest) -> ActionResponse:
    return _raise_if_failed(
        cores.save_workspace_from_kwargs(workspace_root=body.workspace_root)
    )


@router.post(
    "/system:shell-blocked",
    response_model=ActionResponse,
    summary="Set the shell tool blocked-command patterns.",
)
@to_api_exception
def save_shell_blocked(body: ShellBlockedRequest) -> ActionResponse:
    return _raise_if_failed(
        cores.save_shell_blocked_from_kwargs(blocked_commands=body.blocked_commands)
    )


@router.post(
    "/system:ops",
    response_model=ActionResponse,
    summary="Set the allowed filesystem operations (read/write/destructive groups).",
)
@to_api_exception
def save_ops(body: OpsRequest) -> ActionResponse:
    return _raise_if_failed(cores.save_ops(body.ops))


@router.post(
    "/system:tunnel",
    response_model=ActionResponse,
    summary="Set tunnel provider + ngrok authtoken + main-app expose flag.",
)
@to_api_exception
def save_tunnel(body: TunnelRequest) -> ActionResponse:
    return _action(
        cores.save_tunnel_from_kwargs(
            provider=body.provider, authtoken=body.authtoken, expose=body.expose
        )
    )


@router.post(
    "/system:clear-authtoken",
    response_model=ActionResponse,
    summary="Clear the stored ngrok authtoken.",
)
@to_api_exception
def clear_authtoken() -> ActionResponse:
    return _action(cores.clear_authtoken())


@router.post(
    "/system:log-level",
    response_model=ActionResponse,
    summary="Set the file log level (DEBUG | INFO | WARNING | ERROR).",
)
@to_api_exception
def set_log_level(body: LogLevelRequest) -> ActionResponse:
    return _raise_if_failed(cores.set_log_level_from_kwargs(level=body.level))
