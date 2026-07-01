"""Onboarding Next-Steps actions (Phase 8a): mark a step done/skipped and the
Verify-on-Telegram reachability probe.

Pure module fns only (red-team A2 — no AppState, no NiceGUI). Handlers return an
HTMX fragment swap of the Next Steps card (``#next-steps``).

Verify-on-Telegram (open Q3 / red-team F9): the console has no in-app chat, so
"verify the bot" is a server-side ``getMe`` probe — success = HTTP 200 AND a
non-empty bot username. The probe runs from the loopback operator console (the
trust boundary) and is CSRF-gated. Transient failures (network / 429 / 5xx)
engage an exponential backoff so repeated clicks within the window return the
cached failure without re-hitting a rate-limited API. The bot token is fetched
via the channel secret store and NEVER appears in any response (red-team S3).

The probe is read-only metadata (getMe) — it sends no message and creates no
side effect on Telegram. The URL is fixed (``api.telegram.org``); the token
comes from the secret store, not request input, so there is no SSRF surface.
"""

from __future__ import annotations

import asyncio
import time

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.channels.auth_store import get_channel_secret
from row_bot.ui.onboarding_state import SETUP_STEPS, mark_onboarding_step
from row_bot.web import readiness
from row_bot.web.console import _templates, console_context, toast_html

# Transient probe backoff cache. Module-level (NOT AppState) — just a memo so a
# failed probe doesn't hammer Telegram. Resets to zero on any success.
_probe_cache: dict = {"last_ts": 0.0, "fails": 0, "result": {}}
_BACKOFF_CAP = 60  # seconds


def verify_telegram() -> dict:
    """Probe Telegram ``getMe``. Returns a result dict with no secret material.

    Keys: ``ok`` (bool); on success ``username`` (the bot's @handle); on failure
    ``reason`` (``not_configured`` | ``network`` | ``rate_limited`` |
    ``server_error``), optional ``status`` (HTTP code), optional ``retry_in``
    (seconds until a fresh probe is allowed).
    """
    now = time.time()
    fails = _probe_cache["fails"]
    backoff = min(2 ** fails, _BACKOFF_CAP) if fails else 0
    if backoff and now - _probe_cache["last_ts"] < backoff:
        cached = dict(_probe_cache["result"])
        cached["retry_in"] = max(1, int(backoff - (now - _probe_cache["last_ts"])))
        return cached

    try:
        token = get_channel_secret("telegram", "TELEGRAM_BOT_TOKEN") or ""
    except Exception:
        token = ""
    if not token:
        _probe_cache.update(last_ts=now, fails=0, result={})
        return {"ok": False, "reason": "not_configured"}

    try:
        import httpx
        resp = httpx.get(f"https://api.telegram.org/bot{token}/getMe", timeout=8)
    except Exception:
        return _record_failure(now, {"ok": False, "reason": "network"})

    if resp.status_code == 200:
        username = ""
        try:
            username = str((resp.json().get("result") or {}).get("username") or "")
        except Exception:
            username = ""
        _probe_cache.update(last_ts=now, fails=0, result={})
        return {"ok": True, "username": username}

    reason = "rate_limited" if resp.status_code == 429 else "server_error"
    result = _record_failure(now, {"ok": False, "reason": reason, "status": resp.status_code})
    if resp.status_code == 429:
        try:
            retry_after = int((resp.json().get("parameters") or {}).get("retry_after") or 0)
        except Exception:
            retry_after = 0
        result["retry_in"] = max(retry_after, min(2 ** _probe_cache["fails"], _BACKOFF_CAP))
    return result


def _record_failure(ts: float, result: dict) -> dict:
    _probe_cache["last_ts"] = ts
    _probe_cache["fails"] = _probe_cache["fails"] + 1
    _probe_cache["result"] = result
    out = dict(result)
    out["retry_in"] = min(2 ** _probe_cache["fails"], _BACKOFF_CAP)
    return out


def _reset_probe_cache() -> None:
    """Test hook: clear the backoff cache between unit tests."""
    _probe_cache.update(last_ts=0.0, fails=0, result={})


def mark_step(step: str, *, skipped: bool = False) -> bool:
    """Mark an onboarding step done (or skipped). Returns False for unknown steps."""
    if step not in SETUP_STEPS:
        return False
    mark_onboarding_step(step, skipped=skipped)
    return True


async def _render_card(
    request: Request,
    *,
    verify_result: dict | None = None,
    flash: str = "",
    flash_ok: bool = True,
    toast: tuple[str, str] | None = None,
) -> HTMLResponse:
    # next_steps() reads the app config off the event loop; run it off-loop to
    # match the Overview board's F5 timeout-parity pattern (no stalled swap).
    steps = await asyncio.to_thread(readiness.next_steps)
    ctx = console_context(request, area="overview")
    ctx["steps"] = steps
    ctx["verify_result"] = verify_result
    ctx["flash"] = flash
    ctx["flash_ok"] = flash_ok
    body = _templates.get_template("console/_next_steps.html").render(**ctx)
    # Success confirmations surface in the global toast bus; failures stay inline
    # as .rb-flash (DESIGN §7). The toast is appended out-of-band; only POST
    # responses carry hx-swap-oob (Option D invariant).
    if toast:
        body += toast_html(toast[0], toast[1])
    return HTMLResponse(body)


async def mark_route(request: Request) -> HTMLResponse:
    """POST /onboarding/mark — mark a step done or skipped."""
    form = await request.form()
    step = (form.get("step") or "").strip()
    skipped = (form.get("skipped") or "").strip().lower() in {"1", "on", "true", "yes"}
    if not mark_step(step, skipped=skipped):
        return await _render_card(request, flash="Unknown onboarding step.", flash_ok=False)
    label = SETUP_STEPS[step]["title"]
    verb = "skipped" if skipped else "marked done"
    return await _render_card(request, toast=("ok", f"{label} {verb}."))


async def verify_route(request: Request) -> HTMLResponse:
    """POST /onboarding/verify-telegram — run the getMe probe."""
    result = await asyncio.to_thread(verify_telegram)
    return await _render_card(request, verify_result=result)
