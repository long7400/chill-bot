"""``GET /api/v1/status`` — system health ribbon snapshot (JWT-gated).

REST twin of the HTMX ``/status`` fragment: returns the same ``ribbon_view`` the
console renders, as JSON. The running service func is the parity oracle — the
response model (``schemas.status.StatusResponse``) is driven from a live
``refresh_light`` + ``ribbon_view`` call, not an inferred literal (Phase 4 M0.5 /
RT11). This is also the prime realtime candidate (Phase 7 SSE); the poll path
inherits the status cache TTL, so SSE latency is bounded by ``_CACHE_TTL`` (Deep
Review D3) until an SSE-driven probe path lands.

Lives on the protected router so ``require_api_auth`` guards it. ``refresh_light``
runs the checks single-flight + timeout-bounded via ``asyncio.to_thread``, so a
hung check never blocks the event loop (RT10).
"""

from __future__ import annotations

from fastapi import APIRouter

from row_bot.api.v1.schemas.status import StatusResponse
from row_bot.web import status_data

router = APIRouter(tags=["status"])


@router.get(
    "/status",
    response_model=StatusResponse,
    summary="System health ribbon snapshot.",
)
async def status() -> StatusResponse:
    pills = await status_data.refresh_light()
    return StatusResponse(**status_data.ribbon_view(pills))
