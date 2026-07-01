"""Auth + token schemas for ``/api/v1/auth/*`` and ``/api/v1/tokens``."""

from __future__ import annotations

from pydantic import BaseModel, Field


class MintRequest(BaseModel):
    client_id: str | None = Field(
        default=None, description="Optional operator-assigned client id; auto-generated if omitted."
    )


class TokenResponse(BaseModel):
    """Body of ``POST /auth/token``. The refresh token is NOT here — it rides the cookie."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    client_id: str


class RefreshResponse(BaseModel):
    """Body of ``POST /auth/refresh``. The rotated refresh rides the cookie."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int


class TokenInfo(BaseModel):
    """A stored token row (refresh tokens; the operator cannot list access tokens)."""

    jti: str
    kind: str
    subject: str
    client_id: str | None = None
    status: str
    issued_at: float
    expires_at: float
    revoked_at: float | None = None


class RevokeResponse(BaseModel):
    jti: str
    revoked: bool = True
