"""``GET /api/v1/knowledge/entities/{id}`` (Phase 5) — JWT-gated entity editor.

REST twin of the HTMX knowledge entity editor
(``/area/knowledge-memory/knowledge/edit``). The editor state is read from the
console knowledge view's ``edit_state`` — view-coupled (it lazy-imports the
knowledge-graph module in-func, but the func itself lives in the view), so the
lift to ``services/`` is deferred to Phase 8; the import is deferred to the
handler. Unknown entity id → 200 + ``not_found=True`` (parity with the console
editor).

Lives on the protected router (RT5). Sync store read → plain ``def`` (RT10).
"""

from __future__ import annotations

from fastapi import APIRouter

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.knowledge import EntityEditState

router = APIRouter(tags=["knowledge"])


@router.get(
    "/knowledge/entities/{entity_id}",
    response_model=EntityEditState,
    summary="Knowledge-graph entity editor form state.",
)
@to_api_exception
def entity_detail(entity_id: str) -> EntityEditState:
    from row_bot.web.views import knowledge as console_knowledge

    return EntityEditState(**console_knowledge.edit_state(entity_id))
