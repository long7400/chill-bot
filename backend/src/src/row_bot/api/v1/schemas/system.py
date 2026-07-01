"""Pydantic contracts for the ``/api/v1/system*`` surface (Phase 6, slice 3b).

Shapes driven from the **live** ``row_bot.services.system.system_data`` result
(RT11 — the running func is the parity oracle, not an inferred literal). The
read body is the same state the Jinja ``console/groups/system.html`` template
renders (filesystem/shell/browser tool controls, tunnel settings, the masked
ngrok authtoken, and the file-log level), frozen as a response model so the
OpenAPI spec, the HTMX area, and downstream clients share one truth.

Write bodies mirror the console System form fields; the cores
(``toggle_tool`` / ``save_workspace_from_kwargs`` /
``save_shell_blocked_from_kwargs`` / ``save_ops`` / ``save_tunnel_from_kwargs``
/ ``clear_authtoken`` / ``set_log_level_from_kwargs``) return the
``{"ok", "message"}`` dict the HTMX ``action_fragment`` rendered, surfaced here
as :class:`ActionResponse`.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel


class NgrokStatus(BaseModel):
    """Masked ngrok authtoken status (S3 — fingerprint only, never plaintext)."""

    configured: bool
    fingerprint: str


class SystemDataResponse(BaseModel):
    """``GET /api/v1/system`` body — every System-tab control's current value.

    ``ops_groups`` is the (label, ops) option groups the editor renders (a list
    of 2-tuples, matching ``services.system._OPS_GROUPS`` — same shape as the
    ``window_modes`` option list in ``schemas.preferences``);
    ``active_tunnels`` is a free-form tunnel-id → detail map (provider-specific).
    """

    fs_present: bool
    workspace: str
    workspace_exists: bool
    shell_present: bool
    shell_enabled: bool
    shell_blocked: str
    browser_present: bool
    browser_enabled: bool
    filesystem_enabled: bool
    ops_groups: list[tuple[str, list[str]]]
    selected_ops: list[str]
    tunnel_provider: str
    tunnel_expose: bool
    tunnel_available: bool
    active_tunnels: dict[str, Any]
    ngrok: NgrokStatus
    log_level: str
    log_levels: list[str]
    log_dir: str


class ToolToggleRequest(BaseModel):
    """Body for ``POST /api/v1/system:tool-toggle`` (filesystem/shell/browser)."""

    name: str
    enabled: bool


class WorkspaceRequest(BaseModel):
    """Body for ``POST /api/v1/system:workspace``."""

    workspace_root: str = ""


class ShellBlockedRequest(BaseModel):
    """Body for ``POST /api/v1/system:shell-blocked``."""

    blocked_commands: str = ""


class OpsRequest(BaseModel):
    """Body for ``POST /api/v1/system:ops`` (allowed filesystem operations)."""

    ops: list[str] = []


class TunnelRequest(BaseModel):
    """Body for ``POST /api/v1/system:tunnel`` (provider allowlisted to ngrok)."""

    provider: str = "ngrok"
    authtoken: str = ""
    expose: bool = False


class LogLevelRequest(BaseModel):
    """Body for ``POST /api/v1/system:log-level`` (DEBUG/INFO/WARNING/ERROR)."""

    level: str = "INFO"
