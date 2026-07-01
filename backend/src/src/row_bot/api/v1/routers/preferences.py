"""``/api/v1/preferences*`` read + writes (Phase 6, slice 3a) — JWT-gated.

REST twin of the HTMX preferences sub-tab (identity, launch window mode,
self-improvement, dream cycle). The read maps the lifted pure data func
``row_bot.services.preference.preferences_data`` to a response model; the write
handlers call the ``*_from_kwargs`` cores + primitive togglers lifted in this
slice (RT6/D4) and surface their ``{"ok","message"}`` dicts as
:class:`ActionResponse` — no new business logic; the running core is the parity
oracle (RT11).

Every core is a plain sync ``def`` (quick config writes, no blocking work), so
every handler is a plain ``def`` (FastAPI threadpool — RT10) wrapped in
:func:`to_api_exception` (JSON 500 on an unexpected raise, RT17). A core
``ok:False`` (invalid window mode / out-of-range dream-window hours) maps to
HTTP 400 via ``_raise_if_failed``; the always-ok toggles + identity return
``ActionResponse`` verbatim.

Lives on the protected router, so ``require_api_auth`` gates every route (RT5).
``services.preference`` is pure (no console deps), so it is imported at module
load — unlike the view-coupled routers that defer the import.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.preferences import (
    DreamWindowRequest,
    EnabledRequest,
    IdentityRequest,
    PreferencesDataResponse,
    WindowModeRequest,
)
from row_bot.api.v1.schemas.workflows import ActionResponse
from row_bot.services import preference as cores

router = APIRouter(tags=["preferences"])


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
    "/preferences",
    response_model=PreferencesDataResponse,
    summary="Preferences state: identity, launch window mode, dream cycle.",
)
@to_api_exception
def preferences_overview() -> PreferencesDataResponse:
    return PreferencesDataResponse(**cores.preferences_data())


# ── Writes ────────────────────────────────────────────────────────────────────


@router.post(
    "/preferences:identity",
    response_model=ActionResponse,
    summary="Save assistant identity (name + personality); clears the agent prompt cache.",
)
@to_api_exception
def save_identity(body: IdentityRequest) -> ActionResponse:
    return _action(
        cores.save_identity_from_kwargs(name=body.name, personality=body.personality)
    )


@router.post(
    "/preferences:self-improvement",
    response_model=ActionResponse,
    summary="Enable or disable agent self-improvement.",
)
@to_api_exception
def toggle_self_improvement(body: EnabledRequest) -> ActionResponse:
    return _action(cores.toggle_self_improvement(body.enabled))


@router.post(
    "/preferences:window-mode",
    response_model=ActionResponse,
    summary="Set the launch window mode (ask | native | browser).",
)
@to_api_exception
def save_window_mode(body: WindowModeRequest) -> ActionResponse:
    return _raise_if_failed(cores.save_window_mode_from_kwargs(window_mode=body.window_mode))


@router.post(
    "/preferences:dream-toggle",
    response_model=ActionResponse,
    summary="Enable or disable the background dream cycle.",
)
@to_api_exception
def toggle_dream(body: EnabledRequest) -> ActionResponse:
    return _action(cores.toggle_dream(body.enabled))


@router.post(
    "/preferences:dream-window",
    response_model=ActionResponse,
    summary="Set the dream-cycle idle window (whole hours 0-23).",
)
@to_api_exception
def save_dream_window(body: DreamWindowRequest) -> ActionResponse:
    return _raise_if_failed(
        cores.save_dream_window_from_kwargs(
            window_start=body.window_start, window_end=body.window_end
        )
    )
