"""``GET /api/v1/skills/*`` reads (Phase 5) — JWT-gated skill editor state.

REST twin of the HTMX skill editor (``/area/tools/skills/new`` +
``/area/tools/skills/edit``). The editor state is read from the console skills
view: it is view-coupled (its deps are imported into the view namespace and the
console tests stub them there), so the lift to ``services/`` is deferred to the
Phase 8 teardown (RT14 lifts *pure* funcs only). The import is deferred to the
handler so mounting the API does not pull the console. ``/skills/new`` is
registered before ``/skills/{name}`` so the literal wins.

Lives on the protected router (RT5). Sync skill lookups → plain ``def`` (RT10).
An unknown name is 200 + ``not_found=True`` (parity with the console editor).
"""

from __future__ import annotations

from fastapi import APIRouter

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.skills import SkillEditorState

router = APIRouter(tags=["skills"])


@router.get(
    "/skills/new",
    response_model=SkillEditorState,
    summary="Blank skill editor form state.",
)
@to_api_exception
def new_skill() -> SkillEditorState:
    from row_bot.web.views import skills as console_skills

    return SkillEditorState(**console_skills.editor_state(None))


@router.get(
    "/skills/{name}",
    response_model=SkillEditorState,
    summary="Skill editor form state for an existing skill.",
)
@to_api_exception
def skill_detail(name: str) -> SkillEditorState:
    from row_bot.web.views import skills as console_skills

    return SkillEditorState(**console_skills.editor_state(name))
