"""``/api/v1/tokens`` — list + revoke issued tokens (JWT-gated).

Lives on the protected router so ``require_api_auth`` guards every operation.
Operators list issued refresh tokens and revoke any token by ``jti`` (a refresh
token, or a never-stored access token's ``jti``). Revocation takes effect on the
next request (RT4).
"""

from __future__ import annotations

from fastapi import APIRouter

from row_bot.api import auth, token_store
from row_bot.api.v1.schemas.auth import RevokeResponse, TokenInfo

router = APIRouter(prefix="/tokens", tags=["tokens"])


@router.get("", response_model=list[TokenInfo], summary="List issued refresh tokens.")
def list_tokens() -> list[TokenInfo]:
    rows = token_store.list_tokens()
    return [
        TokenInfo(
            jti=r["jti"],
            kind=r["kind"],
            subject=r["subject"],
            client_id=r["client_id"],
            status=r["status"],
            issued_at=r["issued_at"],
            expires_at=r["expires_at"],
            revoked_at=r["revoked_at"],
        )
        for r in rows
    ]


@router.delete("/{jti}", response_model=RevokeResponse, summary="Revoke a token by jti.")
def revoke_token(jti: str) -> RevokeResponse:
    auth.revoke_token(jti)
    return RevokeResponse(jti=jti, revoked=True)
