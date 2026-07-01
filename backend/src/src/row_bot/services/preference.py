"""Preferences pure service layer (Phase 6, slice 3a lift — RT6 / D4 / RT14).

Form-decoding-free cores of the console preferences view. The HTMX console form
adapters (``row_bot.web.views.preference``) and the REST ``/api/v1/preferences``
handlers both build these kwargs, so validation + the identity / window-mode /
dream-cycle stores live here once. Lifted from the view (behavior-preserving):
the view re-exports these names and keeps only the thin ``form`` adapters + the
Jinja rendering + the Starlette route handlers.

Pure stores only (red-team A2): ``identity`` (name / personality /
self-improvement in user_config.json), ``ui.helpers`` (window_mode in
app_config.json), ``dream_cycle`` (dream_config.json). Identity + self-improvement
are injected into the agent prompt, so those writes clear the agent cache
(``set_enabled`` on tools already does this internally; identity does not, so it
is cleared explicitly via ``_clear_agent_cache``).
"""

from __future__ import annotations

import logging

from row_bot import dream_cycle
from row_bot import identity
from row_bot.ui.helpers import load_app_config, save_app_config

logger = logging.getLogger(__name__)

_WINDOW_MODES = [
    ("ask", "Ask on Launch"),
    ("native", "Native Window"),
    ("browser", "System Browser"),
]


def _clear_agent_cache() -> None:
    try:
        from row_bot.agent import clear_agent_cache

        clear_agent_cache()
    except Exception:
        pass


def preferences_data() -> dict:
    """Pure: identity + window-mode + dream-cycle current values."""
    ident = identity.get_identity_config()
    cfg = load_app_config()
    dream_cfg = dream_cycle.get_config()
    dream_status = dream_cycle.get_dream_status()
    last_run = (dream_status.get("last_run") or "")[:19].replace("T", " ")
    return {
        "name": ident.get("name", ""),
        "personality": ident.get("personality", ""),
        "self_improvement": identity.is_self_improvement_enabled(),
        "window_mode": cfg.get("window_mode", "ask"),
        "window_modes": _WINDOW_MODES,
        "dream_enabled": bool(dream_cfg.get("enabled", True)),
        "dream_window_start": int(dream_cfg.get("window_start", 1)),
        "dream_window_end": int(dream_cfg.get("window_end", 5)),
        "dream_last_run": last_run,
        "dream_summary": dream_status.get("last_summary") or "",
    }


# ── Write cores (form-decoding-free) ──────────────────────────────────────────


def save_identity_from_kwargs(*, name: str = "", personality: str = "") -> dict:
    """Persist identity (name + personality) and clear the agent prompt cache."""
    cleaned = (name or "").strip()
    sanitized = identity.sanitize_personality(personality or "")
    identity.save_identity_config({"name": cleaned, "personality": sanitized})
    _clear_agent_cache()
    return {"ok": True, "message": "Identity saved."}


def toggle_self_improvement(enabled: bool) -> dict:
    identity.set_self_improvement_enabled(bool(enabled))
    _clear_agent_cache()
    return {"ok": True, "message": f"Self-improvement {'enabled' if enabled else 'disabled'}."}


def save_window_mode_from_kwargs(*, window_mode: str = "ask") -> dict:
    mode = (window_mode or "ask").strip()
    if mode not in {m for m, _ in _WINDOW_MODES}:
        return {"ok": False, "message": f"Invalid window mode: {mode}"}
    cfg = load_app_config()
    cfg["window_mode"] = mode
    save_app_config(cfg)
    return {"ok": True, "message": "Window mode saved (takes effect on next launch)."}


def toggle_dream(enabled: bool) -> dict:
    dream_cycle.set_enabled(bool(enabled))
    return {"ok": True, "message": f"Dream cycle {'enabled' if enabled else 'disabled'}."}


def save_dream_window_from_kwargs(*, window_start, window_end) -> dict:
    """Set the dream-cycle idle window (whole hours 0-23).

    ``window_start`` / ``window_end`` arrive as strings from the console form or
    ints from the REST JSON body; ``int(...)`` + range validation is done here so
    both transports share one validator.
    """
    try:
        start = int(window_start)
        end = int(window_end)
    except (TypeError, ValueError):
        return {"ok": False, "message": "Idle window must be whole hours (0-23)."}
    if not (0 <= start <= 23 and 0 <= end <= 23):
        return {"ok": False, "message": "Idle window hours must be 0-23."}
    dream_cycle.set_window(start, end)
    return {"ok": True, "message": f"Idle window set to {start:02d}:00–{end:02d}:00."}
