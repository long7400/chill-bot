"""Pydantic contracts for the ``/api/v1/preferences*`` surface (Phase 6, slice 3a).

Shapes driven from the **live** ``row_bot.services.preference.preferences_data``
result (RT11 — the running func is the parity oracle, not an inferred literal).
The read body is the same state the Jinja
``console/groups/preferences.html`` template renders, frozen as a response model
so the OpenAPI spec, the HTMX area, and downstream clients share one truth.

Write bodies mirror the console preferences form fields; the cores
(``save_identity_from_kwargs`` / ``save_window_mode_from_kwargs`` /
``save_dream_window_from_kwargs`` / ``toggle_self_improvement`` /
``toggle_dream``) return the ``{"ok", "message"}`` dict the HTMX
``action_fragment`` rendered, surfaced here as :class:`ActionResponse`.
"""

from __future__ import annotations

from pydantic import BaseModel


class PreferencesDataResponse(BaseModel):
    """``GET /api/v1/preferences`` body — identity + launch mode + dream cycle.

    ``window_modes`` is the (value, label) option list the editor renders (a list
    of 2-tuples, matching ``services.preference._WINDOW_MODES``).
    """

    name: str
    personality: str
    self_improvement: bool
    window_mode: str
    window_modes: list[tuple[str, str]]
    dream_enabled: bool
    dream_window_start: int
    dream_window_end: int
    dream_last_run: str
    dream_summary: str


class IdentityRequest(BaseModel):
    """Body for ``POST /api/v1/preferences:identity``."""

    name: str = ""
    personality: str = ""


class WindowModeRequest(BaseModel):
    """Body for ``POST /api/v1/preferences:window-mode``."""

    window_mode: str = "ask"


class DreamWindowRequest(BaseModel):
    """Body for ``POST /api/v1/preferences:dream-window`` (whole hours 0-23)."""

    window_start: int
    window_end: int


class EnabledRequest(BaseModel):
    """Body for the ``:self-improvement`` and ``:dream-toggle`` toggle routes."""

    enabled: bool
