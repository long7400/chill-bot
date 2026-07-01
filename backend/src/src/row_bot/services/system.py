"""System pure service layer (Phase 6, slice 3b lift — RT6 / D4 / RT14).

Form-decoding-free cores of the console System sub-tab. The HTMX console form
adapters (``row_bot.web.views.system``) and the REST ``/api/v1/system`` handlers
both build these kwargs, so validation + the tool/channel/logging/tunnel stores
live here once. Lifted from the view (behavior-preserving): the view re-exports
these names and keeps only the thin ``form`` adapters + the Jinja rendering +
the Starlette route handlers.

Pure stores only (red-team A2): ``tool_registry`` (tool enablement +
per-tool config; ``set_enabled`` already invalidates the agent cache
internally), ``channels.config`` (tunnel provider/expose), ``api_keys``
(masked ngrok authtoken — S3, never rendered as plaintext), ``logging_config``
(file log level), and ``tunnel_manager`` (availability/active tunnels). No
explicit agent-cache clear here, unlike identity in ``services.preference``
(``set_enabled`` does it internally and these are not prompt-injected values).
"""

from __future__ import annotations

import os

from row_bot import api_keys
from row_bot.channels import config as channels_config
from row_bot.logging_config import get_file_log_level, get_log_dir, set_file_log_level
from row_bot.secret_store import fingerprint
from row_bot.tools.registry import get_tool, is_enabled, set_enabled

# Filesystem operation groups (parity with ui/settings.py:_build_ops_checkboxes).
from row_bot.tools.filesystem_tool import (  # noqa: E402
    _DESTRUCTIVE_OPS,
    _SAFE_OPS,
    _WRITE_OPS,
)

_OPS_GROUPS = [("Read-only", _SAFE_OPS), ("Write", _WRITE_OPS), ("Destructive", _DESTRUCTIVE_OPS)]
_LOG_LEVELS = ["DEBUG", "INFO", "WARNING", "ERROR"]


def _ngrok_status() -> dict:
    """Masked ngrok authtoken status (S3): configured flag + fingerprint only."""
    value = api_keys.get_key("NGROK_AUTHTOKEN")
    return {"configured": bool(value), "fingerprint": fingerprint(value) if value else ""}


def system_data() -> dict:
    """Pure: every System-tab control's current value."""
    fs = get_tool("filesystem")
    shell = get_tool("shell")
    browser = get_tool("browser")
    fs_schema = getattr(fs, "config_schema", {}) or {}
    workspace_default = fs_schema.get("workspace_root", {}).get("default", "")
    workspace = fs.get_config("workspace_root", workspace_default) if fs else ""
    ops_default = fs_schema.get("selected_operations", {}).get("default", [])
    current_ops = fs.get_config("selected_operations", ops_default) if fs else []
    if not isinstance(current_ops, list):
        current_ops = ops_default or []

    raw_expose = channels_config.get("tunnel", "tunnel_main_app", False)
    expose = raw_expose is True or (isinstance(raw_expose, list) and raw_expose and raw_expose[0] is True)

    from row_bot.tunnel import tunnel_manager

    return {
        "fs_present": fs is not None,
        "workspace": workspace or "",
        "workspace_exists": (not workspace) or os.path.isdir(workspace),
        "shell_present": shell is not None,
        "shell_enabled": is_enabled("shell"),
        "shell_blocked": (shell.get_config("blocked_commands", "") if shell else ""),
        "browser_present": browser is not None,
        "browser_enabled": is_enabled("browser"),
        "filesystem_enabled": is_enabled("filesystem"),
        "ops_groups": _OPS_GROUPS,
        "selected_ops": list(current_ops),
        "tunnel_provider": channels_config.get("tunnel", "provider", "ngrok"),
        "tunnel_expose": expose,
        "tunnel_available": tunnel_manager.is_available(),
        "active_tunnels": dict(tunnel_manager.active_tunnels() or {}),
        "ngrok": _ngrok_status(),
        "log_level": get_file_log_level(),
        "log_levels": _LOG_LEVELS,
        "log_dir": str(get_log_dir()),
    }


# ── Write cores (form-decoding-free) ──────────────────────────────────────────


def toggle_tool(name: str, enabled: bool) -> dict:
    if not get_tool(name):
        return {"ok": False, "message": f"{name} tool not found."}
    set_enabled(name, bool(enabled))  # registry invalidates the agent cache
    return {"ok": True, "message": f"{name} {'enabled' if enabled else 'disabled'}."}


def save_workspace_from_kwargs(*, workspace_root: str = "") -> dict:
    fs = get_tool("filesystem")
    if not fs:
        return {"ok": False, "message": "Filesystem tool not found."}
    fs.set_config("workspace_root", (workspace_root or "").strip())
    return {"ok": True, "message": "Workspace folder saved."}


def save_shell_blocked_from_kwargs(*, blocked_commands: str = "") -> dict:
    shell = get_tool("shell")
    if not shell:
        return {"ok": False, "message": "Shell tool not found."}
    shell.set_config("blocked_commands", (blocked_commands or "").strip())
    return {"ok": True, "message": "Blocked patterns saved."}


def save_ops(ops: list[str]) -> dict:
    fs = get_tool("filesystem")
    if not fs:
        return {"ok": False, "message": "Filesystem tool not found."}
    fs.set_config("selected_operations", list(ops))
    return {"ok": True, "message": "Allowed operations saved."}


def save_tunnel_from_kwargs(*, provider: str = "ngrok", authtoken: str = "", expose: bool = False) -> dict:
    provider = (provider or "ngrok").strip() or "ngrok"
    if provider not in {"ngrok"}:          # allowlist (field is readonly; harden crafted POSTs)
        provider = "ngrok"
    channels_config.set("tunnel", "provider", provider)
    raw = (authtoken or "").strip()
    if raw:
        api_keys.set_key("NGROK_AUTHTOKEN", raw)  # masked on next render (S3)
    channels_config.set("tunnel", "tunnel_main_app", bool(expose))
    return {"ok": True, "message": "Tunnel settings saved."}


def clear_authtoken() -> dict:
    api_keys.delete_key("NGROK_AUTHTOKEN")
    return {"ok": True, "message": "ngrok authtoken cleared."}


def set_log_level_from_kwargs(*, level: str = "INFO") -> dict:
    level = (level or "INFO").strip().upper()
    if level not in _LOG_LEVELS:
        return {"ok": False, "message": f"Invalid log level: {level}"}
    set_file_log_level(level)
    return {"ok": True, "message": f"File log level set to {level}."}
