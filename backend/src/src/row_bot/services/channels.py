"""Channels pure service layer (Phase 6, slice 3c lift — RT6 / D4 / RT14).

Form-decoding-free cores of the console channels view's *config writes*. The
HTMX console adapter (``row_bot.web.views.channels.save_channel``) and the REST
``/api/v1/channels/{name}:save`` / ``:clear-secret`` handlers both build the
field kwargs, so the per-channel secret/config stores live here once. Lifted
from the view (behavior-preserving): the view re-exports these names and keeps
only the thin ``form`` adapter + the start/stop lifecycle (which is coupled to
the view's in-flight ``_tasks`` / ``_pending`` / ``_errors`` registry) + the
Jinja rendering + the Starlette route handlers.

Pure stores only (red-team A2): ``channels.auth_store`` (per-channel secrets)
and ``channels.config`` (non-secret channel config). Writing a channel field
can change the agent's bound channels, so a successful save/clear clears the
agent prompt cache (parity with the NiceGUI tab).

Why a service-local ``_find_channel`` instead of reusing the view's ``_find``:
``_find`` resolves ``all_channels`` in whatever module defines it. The view's
``_find`` is shared with the start/stop/status lifecycle (which the console
tests stub on the *view* namespace); lifting it here would rebind that
resolution for every start/stop test. A service-local lookup keeps the lift's
stub surface confined to the save/clear cores' deps.
"""

from __future__ import annotations

from row_bot.channels import config as channels_config
from row_bot.channels.auth_store import (
    delete_channel_secret,
    set_channel_secret,
)
from row_bot.channels.registry import all_channels


def _clear_agent_cache() -> None:
    try:
        from row_bot.agent import clear_agent_cache

        clear_agent_cache()
    except Exception:
        pass


def _find_channel(name: str):
    for ch in all_channels():
        if ch.name == name:
            return ch
    return None


# ── Write cores (form-decoding-free) ──────────────────────────────────────────


def save_channel_from_kwargs(name: str, **fields) -> dict:
    """Persist the non-empty submitted fields for one channel.

    ``fields`` is the field-key → value map (the console spreads the form, the
    REST handler spreads the JSON body). Empty values are skipped so a partial
    submit keeps existing values (parity with the console). Env-storage fields
    go to the secret store; config-storage fields go to the channel config.
    """
    ch = _find_channel(name)
    if ch is None:
        return {"ok": False, "message": "Unknown channel."}
    saved: list[str] = []
    for field in ch.config_fields:
        value = fields.get(field.key)
        if value is None or (isinstance(value, str) and value.strip() == ""):
            continue  # keep existing on empty submit
        if field.storage == "env":
            set_channel_secret(name, field.env_key or field.key, value)
        else:
            channels_config.set(name, field.key, value)
        saved.append(field.key)
    if saved:
        _clear_agent_cache()
    return {"ok": True, "message": f"Saved {len(saved)} field(s)." if saved else "Nothing to save."}


def clear_secret(name: str, env_key: str) -> dict:
    """Clear one declared channel secret.

    Allowlist: only a key this channel actually declares may be cleared
    (red-team: no arbitrary process env-var unset via this route).
    """
    ch = _find_channel(name)
    if ch is None:
        return {"ok": False, "message": "Unknown channel."}
    allowed = {f.env_key or f.key for f in ch.config_fields if f.storage == "env"}
    if env_key not in allowed:
        return {"ok": False, "message": "Unknown field."}
    delete_channel_secret(name, env_key)
    _clear_agent_cache()
    return {"ok": True, "message": "Secret cleared."}
