"""``GET /api/v1/diagnostics`` (Phase 5) — JWT-gated full health diagnosis.

REST twin of the HTMX ``/diagnosis`` modal: runs every health check (not just
the light-polled subset) and returns the pills. The full check set is
sync-blocking and can be slow, so it runs off the event loop via
``asyncio.to_thread`` (genuinely async → ``async def``, RT10); a check-layer
failure degrades to ``unavailable_pills()`` rather than 500 (parity with the
console ``diagnosis_fragment``).

Lives on the protected router (RT5). ``status_data`` is a pure data module
imported directly (status-slice precedent).
"""

from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.diagnostics import DiagnosticsCheck
from row_bot.web import status_data

logger = logging.getLogger(__name__)

router = APIRouter(tags=["diagnostics"])


@router.get(
    "/diagnostics",
    response_model=list[DiagnosticsCheck],
    summary="Run every health check (full diagnosis).",
)
@to_api_exception
async def diagnostics() -> list[DiagnosticsCheck]:
    try:
        pills = await asyncio.to_thread(status_data.force_full)
    except Exception:
        logger.warning("Diagnostics run failed", exc_info=True)
        pills = status_data.unavailable_pills()
    return [DiagnosticsCheck(**p) for p in pills]
