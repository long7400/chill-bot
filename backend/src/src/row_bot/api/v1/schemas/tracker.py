"""Pydantic contracts for the ``/api/v1/tracker*`` surface (Phase 6, slice 2).

Shape driven from the **live** ``row_bot.web.views.tracker.tracker_data`` result
(RT11 — the running data func is the parity oracle). The read body is the same
state the Jinja ``console/groups/tracker.html`` template renders.

The tracker is a LOCAL-ONLY sqlite store with no sync concept (grep-confirmed in
the view), so — like the HTMX area — only the enable toggle, the per-tracker
cards, and delete-all are real; "sync status" controls do not exist to port. The
destructive clear-all is gated behind the two-step ``:prepare`` / ``:execute``
confirm token reused from the workflows slice (Deep Review D5 / RT1).
"""

from __future__ import annotations

from pydantic import BaseModel


class TrackerRow(BaseModel):
    """One tracker card (mirrors ``tracker_data()["trackers"]``)."""

    id: int
    name: str
    type_badge: str
    entry_count: int
    last_entry: str


class TrackerDataResponse(BaseModel):
    """``GET /api/v1/tracker`` body — the tracker sub-tab state.

    ``error`` is the empty string on a healthy read; the view surfaces a sqlite
    open/query failure here (parity with the console, which renders the message)
    rather than raising, so an unhealthy tracker DB is still a 200 + diagnostics.
    """

    enabled: bool
    tool_present: bool
    tool_description: str
    tracker_count: int
    total_entries: int
    trackers: list[TrackerRow]
    error: str
