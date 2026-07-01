"""Preferences sub-tab (Phase 7b) — identity, launch behavior, background
intelligence. Parity with the old Preferences settings tab (minus the
NiceGUI-only Update + Migration Wizard dialogs, which are deferred).

Pure stores only (red-team A2): ``identity`` (name/personality/self-improvement
in user_config.json), ``ui.helpers`` (window_mode in app_config.json), and
``dream_cycle`` (dream_config.json). Identity + self-improvement are injected
into the agent prompt, so those writes clear the agent cache (``set_enabled``
on tools already does this internally; identity does not, so we call it
explicitly via the shared ``_clear_agent_cache`` helper).

The read (``preferences_data``) + the form-decoding-free write cores live in
``row_bot.services.preference`` (RT6/D4 lift) and are re-exported below so every
existing ``view.<name>`` call site (console registration, ``groups.py``, tests)
keeps resolving. Only the HTMX ``form`` adapters + the Jinja rendering + the
Starlette route handlers stay here.
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.services.preference import (  # RT14 lift: read + write cores in services/
    preferences_data,  # noqa: F401 — re-exported so view.preferences_data resolves
    save_dream_window_from_kwargs,  # noqa: F401
    save_identity_from_kwargs,  # noqa: F401
    save_window_mode_from_kwargs,  # noqa: F401
    toggle_dream,  # noqa: F401
    toggle_self_improvement,  # noqa: F401
)

from row_bot.web.console import _templates, action_fragment


def _bool(value) -> bool:
    return str(value).lower() in ("on", "true", "1", "yes")


# ── Console form adapters → services cores (RT6) ──────────────────────────────
# The REST ``/api/v1/preferences`` handlers call the ``*_from_kwargs`` cores
# directly; these adapt the HTMX editor form (strings) into the typed kwargs.


def save_identity(form) -> dict:
    return save_identity_from_kwargs(
        name=form.get("name"), personality=form.get("personality"),
    )


def save_window_mode(form) -> dict:
    return save_window_mode_from_kwargs(window_mode=form.get("window_mode"))


def save_dream_window(form) -> dict:
    return save_dream_window_from_kwargs(
        window_start=form.get("window_start"), window_end=form.get("window_end"),
    )


# ── Rendering ────────────────────────────────────────────────────────────────

def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="system")
    ctx.update(preferences_data())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/preferences.html").render(**_ctx(request, **extra))


# ── Route handlers ───────────────────────────────────────────────────────────

async def identity_route(request: Request) -> HTMLResponse:
    result = save_identity(await request.form())
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def self_improvement_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_self_improvement(_bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def window_mode_route(request: Request) -> HTMLResponse:
    result = save_window_mode(await request.form())
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def dream_toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_dream(_bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def dream_window_route(request: Request) -> HTMLResponse:
    result = save_dream_window(await request.form())
    return HTMLResponse(action_fragment(request, render_fragment, result))
