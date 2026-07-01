"""Channels settings area (Phase 5c) — per-channel cards.

Each card renders the channel's ``config_fields`` form (masked secrets), a live
status row, and Start/Stop. Scope matches the Phase 5 acceptance
(connect / start / stop / secret). DM pairing, the tunnel toggle, and the
WhatsApp live-QR are deferred (flagged) — they're operational extras beyond
that acceptance.

Start/Stop are async and can be slow (WhatsApp runs a subprocess), so they are
launched fire-and-forget. Concurrency is serialized per channel: a retained
task registry (``_tasks``) holds the only strong reference to each in-flight
task (preventing asyncio GC mid-flight) and ``_busy`` rejects a second op on
the same channel (no double-start, no stop-while-starting lost-stop). A
``_pending`` label + self-polling status row cover the ``is_running()`` lag.
``clear_agent_cache`` runs after start/stop/save for parity with the NiceGUI
tab. No AppState touch (red-team A2).

Phase 6 slice 3c (RT6/D4/RT14): the pure config-write cores
(``save_channel_from_kwargs`` / ``clear_secret`` / ``_clear_agent_cache``) moved
to ``row_bot.services.channels``. This module re-exports them (so ``console.py``
/ tests resolving ``view.<name>`` keep working) and keeps only the thin
``save_channel`` form adapter + the start/stop lifecycle (view-coupled to the
``_tasks``/``_pending``/``_errors`` registry) + the Jinja rendering + the
Starlette route handlers.
"""

from __future__ import annotations

import asyncio
import logging

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.channels import config as channels_config
from row_bot.channels.auth_store import get_channel_secret
from row_bot.channels.registry import all_channels

from row_bot.services.channels import (  # noqa: F401  (re-exported for console/tests)
    _clear_agent_cache,
    clear_secret,
    save_channel_from_kwargs,
)
from row_bot.web.console import _templates, action_fragment, toast_html
from row_bot.web.secrets import masked_channel_status

logger = logging.getLogger(__name__)

# Per-channel in-flight state. _tasks holds the strong task reference (asyncio
# may GC an unreferenced task mid-flight); _pending is the UI label; _errors is
# a transient last-failure message shown on the status row.
_tasks: dict[str, asyncio.Task] = {}
_pending: dict[str, str] = {}
_errors: dict[str, str] = {}


def _find(name: str):
    for ch in all_channels():
        if ch.name == name:
            return ch
    return None


def _busy(name: str) -> bool:
    """True while a start/stop task is in flight for this channel."""
    task = _tasks.get(name)
    return task is not None and not task.done()


def _field_data(channel_name: str, field) -> dict:
    if field.storage == "env":
        env_key = field.env_key or field.key
        status = masked_channel_status(channel_name, env_key)
        # Non-secret (text/number) values are prefilled for UX; secrets are masked.
        current = "" if field.field_type == "password" else get_channel_secret(channel_name, env_key)
        return {
            "key": field.key,
            "label": field.label,
            "field_type": field.field_type,
            "storage": "env",
            "env_key": env_key,
            "help_text": field.help_text,
            "current": current,
            "has_secret": status["has_secret"],
            "source_label": status["source_label"],
            "fingerprint": status["fingerprint"],
        }
    return {
        "key": field.key,
        "label": field.label,
        "field_type": field.field_type,
        "storage": "config",
        "env_key": "",
        "help_text": field.help_text,
        "current": channels_config.get(channel_name, field.key, field.default),
        "has_secret": False,
        "source_label": "",
        "fingerprint": "",
    }


def _status_fields(name: str, ch) -> dict:
    busy = _busy(name)
    return {
        "name": name,
        "display_name": ch.display_name if ch else name,
        "running": bool(ch.is_running()) if ch else False,
        "configured": bool(ch.is_configured()) if ch else False,
        "pending": busy,
        "pending_op": _pending.get(name, "") if busy else "",
        "error": _errors.get(name, ""),
    }


def _card_data(ch) -> dict:
    data = _status_fields(ch.name, ch)
    data["fields"] = [_field_data(ch.name, f) for f in ch.config_fields]
    return data


def channel_cards() -> list[dict]:
    return [_card_data(ch) for ch in all_channels()]


def status_data(name: str) -> dict:
    return _status_fields(name, _find(name))


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="channels")
    ctx["cards"] = channel_cards()
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/channels/channels.html").render(**_ctx(request, **extra))


def render_status(name: str) -> str:
    return _templates.get_template("console/channels/_channel_status.html").render(c=status_data(name))


async def channels_fragment(request: Request) -> HTMLResponse:
    return HTMLResponse(render_fragment(request))


async def status_route(request: Request) -> HTMLResponse:
    name = request.path_params.get("name", "")
    if _find(name) is None:
        return HTMLResponse("Unknown channel.", status_code=404)
    return HTMLResponse(render_status(name))


def _on_done(name: str, task: asyncio.Task) -> None:
    # Only clear state if this is still the recorded task (guards overwrite).
    if _tasks.get(name) is task:
        _tasks.pop(name, None)
        _pending.pop(name, None)
    if task.cancelled():
        return
    exc = task.exception()
    if exc:
        logger.warning("channel %s async op failed: %s", name, exc)


async def _do_start(ch) -> bool:
    try:
        ok = await ch.start()
    except Exception:
        logger.warning("start %s failed", ch.name, exc_info=True)
        _errors[ch.name] = "Could not start the channel."
        return False
    if not ok:
        _errors[ch.name] = "Could not start the channel."
        return False
    try:
        channels_config.set(ch.name, "auto_start", True)
    except Exception:
        pass
    _clear_agent_cache()
    _errors.pop(ch.name, None)
    return True


async def _do_stop(ch) -> None:
    try:
        await ch.stop()
    except Exception:
        logger.warning("stop %s failed", ch.name, exc_info=True)
        _errors[ch.name] = "Could not stop the channel."
        return
    try:
        channels_config.set(ch.name, "auto_start", False)
    except Exception:
        pass
    _clear_agent_cache()
    _errors.pop(ch.name, None)


def _launch(name: str, op: str, coro) -> None:
    """Record + launch a per-channel background op (one in flight at a time)."""
    _errors.pop(name, None)
    _pending[name] = op
    task = asyncio.create_task(coro)
    _tasks[name] = task
    task.add_done_callback(lambda t, n=name: _on_done(n, t))


async def start_channel(name: str) -> dict:
    ch = _find(name)
    if ch is None:
        return {"ok": False, "message": "Unknown channel."}
    if _busy(name):
        return {"ok": False, "message": "Channel is already starting or stopping."}
    if ch.is_running():
        return {"ok": True, "message": "Already running."}
    if not ch.is_configured():
        return {"ok": False, "message": "Add credentials first."}
    _launch(name, "start", _do_start(ch))
    return {"ok": True, "message": "Starting…"}


async def stop_channel(name: str) -> dict:
    ch = _find(name)
    if ch is None:
        return {"ok": False, "message": "Unknown channel."}
    if _busy(name):
        return {"ok": False, "message": "Channel is already starting or stopping."}
    if not ch.is_running():
        return {"ok": True, "message": "Already stopped."}
    _launch(name, "stop", _do_stop(ch))
    return {"ok": True, "message": "Stopping…"}


def save_channel(name: str, form) -> dict:
    # Thin adapter over the lifted core (RT6/D4): the console spreads the form,
    # the REST handler spreads the JSON body — validation + store calls live
    # once in ``save_channel_from_kwargs``.
    return save_channel_from_kwargs(name, **dict(form))


# ── Route handlers ───────────────────────────────────────────────────────────

async def save_route(request: Request) -> HTMLResponse:
    name = request.path_params.get("name", "")
    form = await request.form()
    result = save_channel(name, form)
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def clear_route(request: Request) -> HTMLResponse:
    name = request.path_params.get("name", "")
    form = await request.form()
    result = clear_secret(name, form.get("env_key", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def start_route(request: Request) -> HTMLResponse:
    name = request.path_params.get("name", "")
    result = await start_channel(name)
    if not result["ok"] or not _find(name):
        return HTMLResponse(action_fragment(request, render_fragment, result))
    body = render_status(name)
    if result.get("message"):
        body += toast_html("ok", result["message"])
    return HTMLResponse(body)


async def stop_route(request: Request) -> HTMLResponse:
    name = request.path_params.get("name", "")
    result = await stop_channel(name)
    if not result["ok"] or not _find(name):
        return HTMLResponse(action_fragment(request, render_fragment, result))
    body = render_status(name)
    if result.get("message"):
        body += toast_html("ok", result["message"])
    return HTMLResponse(body)
