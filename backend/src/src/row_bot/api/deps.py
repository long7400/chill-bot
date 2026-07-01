"""Shared FastAPI dependencies for the ``/api/v1`` surface.

``require_api_auth`` is the real JWT gate (Phase 3): every protected route
declares it, reads the ``Authorization: Bearer`` header, verifies signature +
expiry, and rejects revoked ``jti`` values. ``require_loopback`` restricts the
token mint to on-host/SSH-tunnel issuance (Validation Q1 — no bootstrap secret).
"""

from __future__ import annotations

import jwt as pyjwt
from fastapi import HTTPException, Request, status

from row_bot.api import auth, token_store
from row_bot.web.security import is_loopback_peer


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def require_api_auth(request: Request) -> dict:
    """Validate the bearer JWT and return its claims; 401 on any failure.

    401 (not 403) on a missing/invalid token so a probing client cannot tell
    "no token" from "wrong token" — both look unauthenticated.
    """
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise _unauthorized("not authenticated")
    token = header.split(" ", 1)[1].strip()
    try:
        claims = auth.decode_token(token)
    except pyjwt.PyJWTError as exc:
        raise _unauthorized("invalid or expired token") from exc
    # Only access tokens are valid access bearers. A refresh token decodes fine
    # but must be rejected here (token-confusion guard, H1) — otherwise a stolen
    # 7-day refresh cookie would grant 7 days of full access, defeating the
    # 15-min/7-day TTL split. ``rotate_refresh`` enforces the reverse direction.
    if claims.get("typ") != "access":
        raise _unauthorized("not an access token")
    jti = claims.get("jti", "")
    if jti and token_store.is_revoked(jti):
        raise _unauthorized("token revoked")
    return claims


def require_loopback(request: Request) -> None:
    """Restrict an endpoint to loopback peers (token mint is operator-only)."""
    peer = request.client.host if request.client else None
    if not is_loopback_peer(peer):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="token mint is loopback-only",
        )
