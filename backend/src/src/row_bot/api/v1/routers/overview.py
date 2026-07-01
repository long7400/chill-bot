"""``GET /api/v1/overview`` (Phase 5) — JWT-gated readiness board snapshot.

REST twin of the HTMX overview board (``overview_context`` minus the shell
chrome). Gathers the 6 readiness cards, the recent warn/error events, and the
incomplete onboarding steps concurrently, each off the event loop via
``asyncio.to_thread`` and bounded by a timeout — a single hung check falls back
to cached/degraded cards rather than stalling the response (red-team F5 parity
with the board load). This is genuinely concurrent I/O, so the handler is
``async def`` (RT10).

Lives on the protected router, so ``require_api_auth`` gates it (RT5).
``readiness`` is a pure data module (no console/Jinja coupling), so it is
imported directly — the same precedent the ``status`` slice set for
``status_data`` (the lift of these data modules to ``services/`` is a Phase 8
teardown task).
"""

from __future__ import annotations

import asyncio

from fastapi import APIRouter

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.overview import OverviewResponse
from row_bot.web import readiness

# Bound the full board refresh. The orphaned to_thread still warms the cards
# cache on completion, so a timed-out load falls back to cache/degraded and the
# next load is fast.
_BOARD_TIMEOUT = 12.0

router = APIRouter(tags=["overview"])


@router.get(
    "/overview",
    response_model=OverviewResponse,
    summary="Readiness board: cards, recent warn/error events, onboarding steps.",
)
@to_api_exception
async def overview() -> OverviewResponse:
    try:
        cards, events, steps = await asyncio.wait_for(
            asyncio.gather(
                asyncio.to_thread(readiness.area_cards),
                asyncio.to_thread(readiness.recent_events, 15),
                asyncio.to_thread(readiness.next_steps),
            ),
            timeout=_BOARD_TIMEOUT,
        )
    except asyncio.TimeoutError:
        cards = readiness.cached_cards() or readiness.degraded_cards()
        events, steps = [], readiness.degraded_steps()
    return OverviewResponse(cards=cards, events=events, steps=steps)
