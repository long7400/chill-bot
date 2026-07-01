"""Pydantic contracts for the ``/api/v1/channels*`` surface.

Read (Phase 5): :class:`ChannelStatus` — ``GET /api/v1/channels/{name}/status``,
driven from a **live** ``web.views.channels.status_data`` call (RT11). The body
is the same per-channel status the console status-row renders: the live
``running`` / ``configured`` flags plus the in-flight ``pending`` op + transient
``error`` owned by the channels view's start/stop lifecycle.

Writes (Phase 6, slice 3c): :class:`ChannelClearSecretRequest` — the only
fixed-shape channel write body. The ``:save`` body is a dynamic per-channel
field map (``{field_key: value}``) typed as ``dict[str, Any]`` at the route —
its shape varies by channel, so a fixed model would be dishonest. Every write
returns :class:`row_bot.api.v1.schemas.workflows.ActionResponse`.
"""

from __future__ import annotations

from pydantic import BaseModel


class ChannelStatus(BaseModel):
    """``GET /api/v1/channels/{name}/status`` body — one channel's live status."""

    name: str
    display_name: str
    running: bool
    configured: bool
    pending: bool
    pending_op: str
    error: str


class ChannelClearSecretRequest(BaseModel):
    """Body for ``POST /api/v1/channels/{name}:clear-secret``."""

    env_key: str
