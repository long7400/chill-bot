"""Operator-console security gate (Phase 3).

Three defenses, scoped to every console route (the console is served at
``/`` after the Phase 9c rebase); ``/api/*`` and static mounts pass through:

1. **Loopback bind enforcement** — refuse non-loopback peers. Uses
   :func:`ipaddress.ip_address.is_loopback` (DNS-rebinding safe), replacing the
   old ``host.endswith("127.0.0.1")`` string check that matched attacker DNS.
2. **Session cookie** — Starlette ``SessionMiddleware``, auto-issued on the
   first ``/`` GET (loopback IS the trust boundary; no password).
   ``HttpOnly`` + ``Secure`` + ``SameSite=Lax``, scoped to ``/``.
3. **CSRF** — synchronizer token bound to the session, echoed in a ``<meta>``
   tag and submitted on every unsafe request via the ``X-CSRFToken`` header
   (injected by an ``htmx:configRequest`` listener). A matching cookie mirrors
   the token for double-submit hardening. Origin/Referer host is checked as a
   second factor.

HTMX handlers never touch ``AppState`` (red-team A2); that rule plus this gate
remove the shared-state race without redirecting ``/`` mid-migration.
"""

from __future__ import annotations

import ipaddress
import os
import secrets
from typing import Awaitable, Callable
from urllib.parse import urlparse

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

CSRF_HEADER = "X-CSRFToken"
CSRF_META_NAME = "rb-csrf-token"
CSRF_COOKIE = "rb-csrf"
CSRF_SESSION_KEY = "csrf"
UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

# Routes that BYPASS the console gate. The console is served at "/" (rebased
# from /console in Phase 9c), so every other path is gated (loopback + CSRF +
# session). These pass through because they are public assets or carry their OWN
# auth and must accept non-loopback peers:
#   - /api/*  launcher ping, task webhooks, client-error reports
#   - /sms    Twilio inbound webhook (channels/sms.py, mounted at channel-start,
#             reached non-loopback via the ngrok tunnel; authenticates via the
#             Twilio signature + phone allowlist)
#   - static mounts (/static, /_buddy, /_media, /_fonts) are public assets.
# Any future runtime-mounted route that takes external traffic MUST be added
# here, or the gate will reject its non-loopback peer with 403.
_UNGATED_PREFIXES = ("/api/", "/sms/", "/static/", "/_buddy/", "/_media/", "/_fonts/")
_UNGATED_EXACT = frozenset({"/api", "/sms", "/static", "/_buddy", "/_media", "/_fonts"})

# Secure cookies are honored by browsers on https://localhost; the override
# exists only so tests can round-trip cookies over an in-process http transport.
_COOKIE_SECURE = os.environ.get("ROW_BOT_COOKIE_SECURE", "1") != "0"


def is_loopback_peer(host: str | None) -> bool:
    """True only for an IPv4/IPv6 loopback peer. Fails closed otherwise.

    ``request.client.host`` is the TCP peer IP, so a non-IP value (or None) is
    treated as untrusted rather than guessed at.
    """
    if not host:
        return False
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def session_secret() -> str:
    """Signing secret for the session cookie.

    Env override (``ROW_BOT_SESSION_SECRET``) keeps cookies valid across
    restarts / multi-worker deploys; absent that, a per-process secret is fine
    because the console is single-process and the cookie re-issues seamlessly
    on the next loopback GET.
    """
    return os.environ.get("ROW_BOT_SESSION_SECRET") or secrets.token_urlsafe(48)


def ensure_csrf(session) -> str:
    """Return the session's CSRF token, creating one on first sight."""
    token = session.get(CSRF_SESSION_KEY)
    if not token:
        token = new_csrf_token()
        session[CSRF_SESSION_KEY] = token
    return token


def _csrf_ok(request: Request, session_token: str) -> bool:
    """Synchronizer token + origin/referer host check for unsafe methods."""
    submitted = request.headers.get(CSRF_HEADER)
    if not submitted or submitted != session_token:
        return False
    expected_host = request.url.hostname
    for header in ("origin", "referer"):
        value = request.headers.get(header)
        if value:
            try:
                if urlparse(value).hostname != expected_host:
                    return False
            except ValueError:
                return False
    return True


def _forbidden(message: str) -> Response:
    body = f"<p>{message}</p>"
    return Response(body, status_code=403, media_type="text/html")


class ConsoleGateMiddleware(BaseHTTPMiddleware):
    """Console-only loopback + CSRF gate. Passes every other path straight through."""

    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        path = request.url.path
        # The console is served at "/" (rebased from / in Phase 9c), so
        # the gate protects every console route. Only the programmatic /api/*
        # surface and the static asset mounts pass straight through.
        if path in _UNGATED_EXACT or any(path.startswith(p) for p in _UNGATED_PREFIXES):
            return await call_next(request)

        peer = request.client.host if request.client else None
        if not is_loopback_peer(peer):
            return _forbidden("Row-Bot console is loopback-only.")

        token = ensure_csrf(request.session)

        if request.method in UNSAFE_METHODS and not _csrf_ok(request, token):
            return _forbidden("Missing or invalid CSRF token.")

        response = await call_next(request)
        # Mirror the token as a readable cookie (double-submit hardening).
        response.set_cookie(
            CSRF_COOKIE,
            token,
            httponly=False,
            secure=_COOKIE_SECURE,
            samesite="lax",
            path="/",
        )
        return response
