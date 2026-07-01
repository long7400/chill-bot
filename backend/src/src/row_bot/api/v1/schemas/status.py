"""Pydantic contract for ``GET /api/v1/status`` (Phase 4, M0.5 slice).

Shapes are driven from a **live** ``status_data.ribbon_view()`` call (RT11 — the
parity oracle is the running handler, not an inferred dict literal), then frozen
as the response model so the OpenAPI spec + downstream clients share one truth.
The HTMX ``/status`` fragment renders exactly this ``headline`` + ``groups``;
REST returns the same resource state as JSON.
"""

from __future__ import annotations

from pydantic import BaseModel


class StatusPill(BaseModel):
    """One health check, projected for a ribbon cell (mirrors ``to_pill``)."""

    name: str
    status: str  # ok | warn | error | inactive
    label: str
    detail: str
    tab: str
    color: str


class StatusHeadline(BaseModel):
    """Aggregate readiness headline (worst group wins)."""

    level: str  # ready | degraded | down
    label: str
    degraded: int
    down: int
    not_setup: int
    not_setup_label: str


class StatusGroup(BaseModel):
    """A ribbon domain group: its pills rolled up to a worst status."""

    area: str
    title: str
    route: str
    worst: str  # ok | inactive | warn | error
    ready: int
    total: int
    pills: list[StatusPill]


class StatusResponse(BaseModel):
    """``GET /api/v1/status`` body — the health ribbon snapshot."""

    headline: StatusHeadline
    groups: list[StatusGroup]
