"""HTMX fragment routes for the polled status bar + diagnosis modal (Phase 3).

Both handlers stay on pure data (:mod:`row_bot.web.status_data`) — never
``AppState`` (red-team A2). ``/status`` is polled every 30s and is
cache-served + single-flight; ``/diagnosis`` runs the full check set on
an explicit click only (red-team F5).
"""

from __future__ import annotations

import asyncio
import logging

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.web import status_data
from row_bot.web.console import _templates

logger = logging.getLogger(__name__)


async def status_fragment(request: Request) -> HTMLResponse:
    """Ribbon fragment swapped into #status-pills by the 30s poll + Refresh.

    Projects the polled pills into the health-ribbon view (grouped drill cells +
    aggregate headline). A systemic check-layer failure must not 500 the polled
    ribbon, so it degrades to a single "Degraded: 1 area" signal instead.
    """
    try:
        pills = await status_data.refresh_light()
        view = status_data.ribbon_view(pills)
    except Exception:
        logger.warning("Status poll failed", exc_info=True)
        view = status_data.degraded_view()
    return HTMLResponse(
        _templates.get_template("console/_status_pills.html").render(view=view)
    )


async def diagnosis_fragment(request: Request) -> HTMLResponse:
    """Full-check modal fragment, swapped into #diag-slot on explicit click."""
    try:
        results = await asyncio.to_thread(status_data.force_full)
    except Exception:
        logger.warning("Diagnosis run failed", exc_info=True)
        results = status_data.unavailable_pills()
    return HTMLResponse(
        _templates.get_template("console/_diagnosis.html").render(results=results)
    )
