"""Pydantic contract for ``GET /api/v1/skills/*`` reads (Phase 5).

Driven from a **live** ``web.views.skills.editor_state`` call (RT11). The editor
state is union-shaped — a ``not_found`` marker for an unknown skill, or the full
form state for the blank / existing editor — so the optional fields default to
``None`` and ``not_found`` defaults to ``False``. REST returns the same state the
HTMX skill editor renders; an unknown name is 200 + ``not_found=True`` (parity
with the console editor, which refuses to render a blank form Save would no-op
against).
"""

from __future__ import annotations

from pydantic import BaseModel


class SkillEditorState(BaseModel):
    """``GET /api/v1/skills/new`` and ``/{name}`` body — skill editor form state."""

    not_found: bool = False
    editing: bool | None = None
    name: str = ""
    display_name: str | None = None
    icon: str | None = None
    description: str | None = None
    instructions: str | None = None
    tags: str | None = None
    icon_options: list[str] | None = None
    token_estimate: int | None = None
