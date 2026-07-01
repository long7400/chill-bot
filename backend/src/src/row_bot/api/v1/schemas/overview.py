"""Pydantic contract for ``GET /api/v1/overview`` (Phase 5).

Driven from **live** ``row_bot.web.readiness`` calls (RT11) — the same
``area_cards`` / ``recent_events`` / ``next_steps`` the HTMX overview board
renders. The body is the board state minus the shell chrome (no nav/rail
context): the 6 readiness cards, the recent warn/error events, and the
incomplete onboarding steps.

``OverviewEvent`` types the four always-present log fields and keeps structured
extras (``tool``, ``tokens``, ``task_name``, …) via ``extra="allow"`` so the
REST feed never silently drops a field the structured logger emitted.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class OverviewCheck(BaseModel):
    """One sub-check projected as a pill (mirrors ``status_data.to_pill``)."""

    name: str
    status: str
    label: str
    detail: str
    tab: str
    color: str


class OverviewCard(BaseModel):
    """A readiness area card: worst status + its sub-check pills."""

    area: str
    title: str
    worst: str
    worst_label: str
    worst_color: str
    checks: list[OverviewCheck]


class OverviewEvent(BaseModel):
    """A recent WARNING/ERROR log entry (structured-log core fields + extras)."""

    model_config = ConfigDict(extra="allow")

    ts: str
    level: str
    logger: str
    msg: str


class OverviewStep(BaseModel):
    """An incomplete onboarding step with the area route its [Open] loads."""

    key: str
    title: str
    description: str
    route: str


class OverviewNextSteps(BaseModel):
    """Onboarding progress + the remaining steps."""

    done: int
    total: int
    percent: int
    complete: bool
    steps: list[OverviewStep]


class OverviewResponse(BaseModel):
    """``GET /api/v1/overview`` body — the readiness board snapshot."""

    cards: list[OverviewCard]
    events: list[OverviewEvent]
    steps: OverviewNextSteps
