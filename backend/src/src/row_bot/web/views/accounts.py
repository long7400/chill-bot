"""Accounts sub-tab (Phase 6c) — GitHub, Google (Gmail+Calendar), X.

Parity slice of the old "Accounts" tab. Scope decisions (operator loopback
console; bespoke-flow deferrals follow the Phase 5 precedent):

- **GitHub**: full — status (``get_verified_github_account_status``), Save/Clear
  PAT (``set_key``/``delete_key`` on ``GITHUB_TOKEN``), Check (non-cached probe).
  The gh-CLI subprocess reconnect/refresh is desktop-only and is deferred.
- **Google (Gmail+Calendar combined)**: enable toggles, ``credentials.json``
  upload, combined health, Authenticate / Re-authenticate via ONE consent
  (``InstalledAppFlow`` + ``run_local_server``, writes both token files). Run
  off the event loop via ``asyncio.to_thread``. ``google-auth-oauthlib`` binds
  OAuth ``state`` itself (PKCE), so this satisfies red-team S6 for Google.
- **X**: enable toggle + Client ID/Secret save (masked) + status + username.
  ``x_tool.authenticate`` is **deliberately NOT wired**: ``_OAuthCallbackHandler``
  (x_tool.py:178-190) never validates the ``state`` it generates (CSRF gap,
  red-team #14). The Authenticate button renders disabled with a note; the fix
  (a server-callback route validating ``state == session['x_oauth_state']``) is
  a follow-up. Gmail/Calendar/X operations multichecks are deferred too.

Secret rule (red-team S3): ``GITHUB_TOKEN``/``X_CLIENT_ID``/``X_CLIENT_SECRET``
render via ``masked_key_status`` (fingerprint only); the GitHub token's
fingerprint comes from ``resolve_github_token`` (never ``.value``); token/
credentials file PATHS render as basenames, never absolute. No AppState (A2).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import pathlib

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.api_keys import delete_key, set_key
from row_bot.tools.registry import is_enabled, set_enabled

from row_bot.web.console import _templates, action_fragment
from row_bot.web.secrets import masked_key_status

logger = logging.getLogger(__name__)

# The only API-key envs this tab may write/clear (route allowlist).
ACCOUNT_KEY_ENVS = {"GITHUB_TOKEN", "X_CLIENT_ID", "X_CLIENT_SECRET"}
# Google credentials.json is a small fixed file (<2KB); cap rejects junk/DoS.
_MAX_CREDENTIALS_BYTES = 64 * 1024


def _atomic_write(path, data: bytes) -> None:
    """Write bytes to ``path`` via tmp + ``os.replace`` (atomic on same fs).

    Guarantees a torn write never corrupts a token/credentials file: a failed
    or interrupted write leaves the original intact.
    """
    target = pathlib.Path(path)
    tmp = target.with_suffix(target.suffix + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, target)


def _clear_agent_cache() -> None:
    try:
        from row_bot.agent import clear_agent_cache
        clear_agent_cache()
    except Exception:
        pass


# ── GitHub ───────────────────────────────────────────────────────────────────

def _github_row() -> dict:
    from row_bot.github_account import (
        get_verified_github_account_status,
        resolve_github_token,
    )

    try:
        status = get_verified_github_account_status(use_cache=True)
        state = getattr(status, "state", "")
        token = resolve_github_token(include_cli=False)
    except Exception as exc:
        logger.warning("github status failed: %s", exc)
        return {"available": False, "error": str(exc)}
    return {
        "available": True,
        "state": state,
        "connected": bool(getattr(status, "connected", False)),
        "source": getattr(status, "source", "") or getattr(token, "source", ""),
        "user": getattr(status, "user", ""),
        "settings_message": getattr(status, "settings_message", "") or getattr(status, "message", ""),
        "token_valid": bool(getattr(status, "token_valid", False)),
        "anonymous_ok": bool(getattr(status, "anonymous_ok", False)),
        "has_secret": bool(masked_key_status("GITHUB_TOKEN")["has_secret"]),
        "fingerprint": getattr(token, "fingerprint", "") or "",
        "source_label": masked_key_status("GITHUB_TOKEN")["source_label"],
    }


def save_github_token(value: str) -> dict:
    value = (value or "").strip()
    if not value:
        return {"ok": False, "message": "Enter a token first."}
    set_key("GITHUB_TOKEN", value)
    _clear_agent_cache()
    return {"ok": True, "message": "GitHub token saved."}


def clear_github_token() -> dict:
    delete_key("GITHUB_TOKEN")
    _clear_agent_cache()
    return {"ok": True, "message": "GitHub token cleared."}


async def check_github() -> dict:
    from row_bot.github_account import check_github_access

    try:
        status = await asyncio.to_thread(check_github_access, 10)
    except Exception as exc:
        logger.warning("github check failed: %s", exc)
        return {"ok": False, "message": f"Check failed: {exc}"}
    connected = bool(getattr(status, "connected", False))
    msg = getattr(status, "settings_message", "") or ("Connected" if connected else "Not connected")
    return {"ok": True, "message": msg}


# ── Google (Gmail + Calendar combined) ───────────────────────────────────────

def _google_row() -> dict:
    from row_bot.tools.calendar_tool import CalendarTool
    from row_bot.tools.gmail_tool import GmailTool

    gmail = GmailTool()
    cal = CalendarTool()
    g_status, g_detail = _safe_health(gmail)
    c_status, c_detail = _safe_health(cal)
    return {
        "gmail_enabled": is_enabled("gmail"),
        "calendar_enabled": is_enabled("calendar"),
        "has_credentials_file": bool(gmail.has_credentials_file()),
        "gmail_status": g_status, "gmail_detail": g_detail,
        "calendar_status": c_status, "calendar_detail": c_detail,
    }


def _safe_health(tool) -> tuple[str, str]:
    try:
        return tuple(x if isinstance(x, str) else str(x) for x in tool.check_token_health())
    except Exception:
        return ("error", "unable to check")


def _google_combined_auth() -> None:
    """One consent granting Gmail+Calendar; writes both token files.

    Ported verbatim from the old ``_do_combined_auth`` (settings.py:2906).
    ``google-auth-oauthlib`` binds OAuth ``state`` (PKCE) internally, so this is
    S6-safe. ``run_local_server`` opens a browser + binds an ephemeral local port
    — works for the loopback-desktop console model.
    """
    from google_auth_oauthlib.flow import InstalledAppFlow

    from row_bot.tools.calendar_tool import CALENDAR_SCOPES, DEFAULT_TOKEN_PATH as CAL_TOKEN
    from row_bot.tools.gmail_tool import (
        DEFAULT_CREDENTIALS_PATH as CREDS,
        DEFAULT_TOKEN_PATH as GMAIL_TOKEN,
        GMAIL_SCOPES,
    )

    if not pathlib.Path(CREDS).exists():
        raise FileNotFoundError("Upload credentials.json first.")
    flow = InstalledAppFlow.from_client_secrets_file(CREDS, GMAIL_SCOPES + CALENDAR_SCOPES)
    creds = flow.run_local_server(port=0)
    token_bytes = creds.to_json().encode("utf-8")
    # Atomic per-file: a cancelled/failed consent raises before creds is
    # obtained, so existing tokens are never left half-written or deleted.
    _atomic_write(GMAIL_TOKEN, token_bytes)
    _atomic_write(CAL_TOKEN, token_bytes)


async def google_authenticate() -> dict:
    try:
        await asyncio.to_thread(_google_combined_auth)
    except FileNotFoundError as exc:
        return {"ok": False, "message": str(exc)}
    except Exception as exc:
        logger.warning("google auth failed: %s", exc)
        return {"ok": False, "message": f"Authentication failed: {exc}"}
    _clear_agent_cache()
    return {"ok": True, "message": "Google connected (Gmail + Calendar)."}


async def google_reauth() -> dict:
    # Re-authenticate = run a fresh consent that atomically overwrites both
    # token files. We do NOT pre-delete: a cancelled consent then leaves the
    # existing tokens intact (no account lockout). run_local_server always
    # issues a fresh token from client_secrets regardless of the stored one.
    return await google_authenticate()


async def upload_credentials(upload) -> dict:
    """Write an uploaded ``credentials.json`` to the canonical Gmail dir.

    Validates extension + size + JSON before atomically overwriting the
    canonical path — a malformed upload never corrupts the existing file.
    """
    from row_bot.tools.gmail_tool import DEFAULT_CREDENTIALS_PATH as CREDS

    filename = (getattr(upload, "filename", "") or "").lower()
    if not filename.endswith(".json"):
        return {"ok": False, "message": "Upload a credentials.json file."}
    try:
        data = await upload.read()
    except Exception as exc:
        return {"ok": False, "message": f"Upload failed: {exc}"}
    if len(data) > _MAX_CREDENTIALS_BYTES:
        return {"ok": False, "message": "File is too large."}
    try:
        json.loads(data)  # validate before touching the canonical path
    except Exception:
        return {"ok": False, "message": "File is not valid JSON."}
    try:
        _atomic_write(CREDS, data)
    except Exception as exc:
        logger.warning("credentials upload failed: %s", exc)
        return {"ok": False, "message": f"Upload failed: {exc}"}
    return {"ok": True, "message": "credentials.json saved."}


# ── X (Twitter) ──────────────────────────────────────────────────────────────

def _x_row() -> dict:
    from row_bot.tools.x_tool import XTool

    x = XTool()
    status, detail = _safe_health(x)
    try:
        username = x.get_authenticated_username()
    except Exception:
        username = None
    cid = masked_key_status("X_CLIENT_ID")
    csec = masked_key_status("X_CLIENT_SECRET")
    return {
        "x_enabled": is_enabled("x"),
        "has_credentials": bool(x.has_credentials()),
        "client_id": cid, "client_secret": csec,
        "status": status, "detail": detail,
        "username": username or "",
    }


def save_x_credentials(client_id: str, client_secret: str) -> dict:
    wrote = []
    client_id = (client_id or "").strip()
    client_secret = (client_secret or "").strip()
    if client_id:
        set_key("X_CLIENT_ID", client_id)
        wrote.append("Client ID")
    if client_secret:
        set_key("X_CLIENT_SECRET", client_secret)
        wrote.append("Client Secret")
    if not wrote:
        return {"ok": False, "message": "Enter a value to save."}
    _clear_agent_cache()
    return {"ok": True, "message": f"Saved {', '.join(wrote)}."}


# ── Shared write: enable toggles ─────────────────────────────────────────────

def toggle_tool(name: str, enabled: bool) -> dict:
    if name not in {"gmail", "calendar", "x"}:
        return {"ok": False, "message": "Unknown account tool."}
    set_enabled(name, bool(enabled))
    return {"ok": True, "message": f"{name} {'enabled' if enabled else 'disabled'}."}


# ── Rendering ────────────────────────────────────────────────────────────────

def accounts_state() -> dict:
    return {"github": _github_row(), "google": _google_row(), "x": _x_row()}


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx.update(accounts_state())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/accounts.html").render(**_ctx(request, **extra))


# ── Route handlers ───────────────────────────────────────────────────────────

def _bool(form_value) -> bool:
    return str(form_value).lower() in ("on", "true", "1", "yes")


async def toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_tool(form.get("name", ""), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def github_save_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_github_token(form.get("value", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def github_clear_route(request: Request) -> HTMLResponse:
    result = clear_github_token()
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def github_check_route(request: Request) -> HTMLResponse:
    result = await check_github()
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def google_auth_route(request: Request) -> HTMLResponse:
    result = await google_authenticate()
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def google_reauth_route(request: Request) -> HTMLResponse:
    result = await google_reauth()
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def google_upload_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = await upload_credentials(form.get("file"))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def x_save_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_x_credentials(form.get("client_id", ""), form.get("client_secret", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))
