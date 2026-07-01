"""``GET /api/v1/health`` — public liveness probe.

Public (no auth) so load balancers and the Caddy reverse proxy can probe it
without a token. Real data routes live on the protected router instead.
"""

from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
