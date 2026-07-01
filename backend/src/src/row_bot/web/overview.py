"""Overview board route helper (Phase 4).

Builds the async context for the readiness board: the 6 cards, recent warn/error
events, and incomplete onboarding steps, gathered concurrently and bounded by a
timeout so a single hung check cannot stall the initial render (red-team F5
parity with the status-bar poll). Shared by ``GET /`` (initial shell) and
``GET /area/overview`` (fragment).
"""

from __future__ import annotations

import asyncio

from row_bot.web import readiness

# Bound the full board refresh. The orphaned to_thread still warms _cards_cache
# on completion, so a timed-out load falls back to cache/degraded and the next
# load is fast.
_BOARD_TIMEOUT = 12.0


async def overview_context(request) -> dict:
    """Return the console context augmented with board data (cards/events/steps)."""
    # Lazy import avoids a load-time cycle with the console module.
    from row_bot.web.console import console_context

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

    ctx = console_context(request, area="overview")
    ctx["cards"] = cards
    ctx["events"] = events
    ctx["steps"] = steps
    return ctx
