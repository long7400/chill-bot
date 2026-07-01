"""Pydantic contract for ``GET /api/v1/diagnostics`` (Phase 5).

Driven from a **live** ``status_data.force_full()`` call (RT11) — the same full
check set the HTMX ``/diagnosis`` modal renders. Each item is a health-check
pill (the ``to_pill`` shape); the list is the bare resource state, returned
directly (no wrapper) because the console renders exactly this list.
"""

from __future__ import annotations

from pydantic import BaseModel


class DiagnosticsCheck(BaseModel):
    """One full-diagnosis health check, projected as a pill (``to_pill`` shape)."""

    name: str
    status: str
    label: str
    detail: str
    tab: str
    color: str
