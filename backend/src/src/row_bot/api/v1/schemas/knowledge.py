"""Pydantic contract for ``GET /api/v1/knowledge/entities/{id}`` (Phase 5).

Driven from a **live** ``web.views.knowledge.edit_state`` call (RT11) — the
editor form state the HTMX knowledge entity editor renders. Union-shaped like the
skill editor: a ``not_found`` marker for an unknown entity, or the full editable
fields (``tags`` / ``aliases`` are text in the knowledge-graph store). An unknown
id is 200 + ``not_found=True`` (parity with the console editor).
"""

from __future__ import annotations

from pydantic import BaseModel


class EntityEditState(BaseModel):
    """``GET /api/v1/knowledge/entities/{id}`` body — entity editor form state."""

    not_found: bool = False
    entity_id: str = ""
    subject: str | None = None
    entity_type: str | None = None
    description: str | None = None
    aliases: str | None = None
    tags: str | None = None
    valid_types: list[str] | None = None
