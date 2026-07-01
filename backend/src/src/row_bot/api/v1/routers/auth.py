"""``/api/v1/auth`` — token mint (loopback-only) + cookie refresh with rotation.

Mint is loopback-only: the operator mints on-host or via an SSH tunnel, so there
is no long-lived bootstrap secret to steal (Validation Q1). The refresh token
rides an httpOnly+Secure+SameSite=Strict cookie; ``/auth/refresh`` enforces an
allowlisted Origin (SameSite=Strict is the browser CSRF guard, the Origin check
is the server-side backstop — RT12) and rotates single-use with reuse detection
(RT13). CORS ``allow_credentials=True`` so the credentialed request round-trips.
"""

from __future__ import annotations

import os

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status

from row_bot.api import auth, rate_limit
from row_bot.api.config import cors_origins
from row_bot.api.deps import require_loopback
from row_bot.api.v1.schemas.auth import MintRequest, RefreshResponse, TokenResponse

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "rb_refresh"
# Cookie path scoped to the auth surface so the browser only sends it to the
# refresh endpoint.
REFRESH_COOKIE_PATH = "/api/v1/auth"


def _cookie_secure() -> bool:
    # Secure honored by browsers over https; the override (== "0") lets the
    # in-process test transport round-trip cookies (mirrors web/security.py).
    return os.environ.get("ROW_BOT_COOKIE_SECURE", "1") != "0"


def _origin_allowed(request: Request) -> bool:
    """True iff the request Origin is in the CORS allowlist (CSRF backstop).

    Origin-only by design (fail-closed: a missing/empty Origin is rejected).
    The console's ``_csrf_ok`` (``web/security.py``) additionally accepts a
    ``Referer`` host fallback; the refresh endpoint intentionally does NOT —
    ``Origin`` is the reliable CSRF signal on a credentialed cross-origin POST,
    and accepting ``Referer`` would widen the surface. Do not add ``Referer``
    here without revisiting this decision (RT12).
    """
    origin = request.headers.get("origin")
    if not origin:
        return False
    return origin in cors_origins()


def _set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        httponly=True,
        secure=_cookie_secure(),
        samesite="strict",
        path=REFRESH_COOKIE_PATH,
    )


@router.post(
    "/token",
    response_model=TokenResponse,
    dependencies=[Depends(require_loopback)],
    summary="Mint an access + refresh token pair (loopback-only).",
)
def issue_token(
    request: Request,
    response: Response,
    body: MintRequest | None = Body(default=None),
) -> TokenResponse:
    peer = request.client.host if request.client else ""
    if not rate_limit.allow(peer):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "too many token requests")
    payload = body or MintRequest()
    try:
        pair = auth.mint_token_pair(client_id=payload.client_id)
    except auth.AuthNotConfigured as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "API auth is not configured"
        ) from exc
    _set_refresh_cookie(response, pair["refresh_token"])
    return TokenResponse(
        access_token=pair["access_token"],
        token_type=pair["token_type"],
        expires_in=pair["expires_in"],
        client_id=pair["client_id"],
    )


@router.post(
    "/refresh",
    response_model=RefreshResponse,
    summary="Rotate a refresh cookie into a fresh access + refresh pair.",
)
def refresh_token(request: Request, response: Response) -> RefreshResponse:
    if not _origin_allowed(request):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "refresh blocked by origin policy")
    cookie = request.cookies.get(REFRESH_COOKIE)
    if not cookie:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "missing refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    peer = request.client.host if request.client else ""
    if not rate_limit.allow(peer):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "too many refresh requests")
    try:
        pair = auth.rotate_refresh(cookie)
    except auth.AuthNotConfigured as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "API auth is not configured"
        ) from exc
    except auth.TokenInvalid as exc:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "invalid or expired refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    _set_refresh_cookie(response, pair["refresh_token"])
    # Clearing the old cookie is implicit: the rotated value overwrites it on
    # the same name+path+domain.
    return RefreshResponse(
        access_token=pair["access_token"],
        token_type=pair["token_type"],
        expires_in=pair["expires_in"],
    )
