"""Phase 5 read slice: ``GET /api/v1/skills/*``.

RT11 live-shape promotion: stub the skill lookup (``get_skill``) — the underlying
dependency — and let the REAL ``editor_state`` run, so the ``SkillEditorState``
contract is validated against the live editor shape. ``/skills/new`` is
registered before ``/{name}`` so the literal wins; an unknown name is 200 +
``not_found=True`` (parity with the console editor).
"""

from __future__ import annotations

import types

from row_bot.api.v1.schemas.skills import SkillEditorState
from row_bot.web.views import skills as console_skills

from tests.api.conftest import async_client, make_api_app, run


def _skill(name="digest"):
    return types.SimpleNamespace(
        name=name, display_name="Digest", icon="⚡", description="news",
        instructions="summarize", tags=["a", "b"],
    )


def _stub(monkeypatch, skill):
    """Stub ``get_skill`` (the dep ``editor_state`` calls); run the real func."""
    def _get(name):
        return skill if (skill is not None and name == skill.name) else None
    monkeypatch.setattr(console_skills, "get_skill", _get)


# ── RT11: schema promoted from a live editor_state call ───────────────────────


def test_live_editor_state_promotes_to_contract(monkeypatch):
    _stub(monkeypatch, _skill("digest"))
    new = SkillEditorState(**console_skills.editor_state(None))      # blank branch
    assert new.editing is False
    assert new.name == ""
    edit = SkillEditorState(**console_skills.editor_state("digest"))  # found branch
    assert edit.editing is True
    assert edit.name == "digest"
    assert edit.display_name == "Digest"
    assert edit.instructions == "summarize"
    assert edit.tags == "a, b"
    assert edit.token_estimate == 2       # len("summarize") // 4
    ghost = SkillEditorState(**console_skills.editor_state("ghost"))  # not_found branch
    assert ghost.not_found is True


# ── RT5: the skill routes are JWT-gated ───────────────────────────────────────


def test_new_skill_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/skills/new")

    assert run(go()).status_code == 401


def test_skill_detail_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/skills/digest")

    assert run(go()).status_code == 401


# ── Contract over HTTP (authed) ───────────────────────────────────────────────


def test_new_skill_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, _skill("digest"))

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/skills/new", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = SkillEditorState(**resp.json())
    assert parsed.editing is False
    assert parsed.name == ""


def test_skill_detail_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, _skill("digest"))

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/skills/digest", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = SkillEditorState(**resp.json())
    assert parsed.editing is True
    assert parsed.instructions == "summarize"


def test_unknown_skill_reports_not_found(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, _skill("digest"))

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/skills/ghost", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert SkillEditorState(**resp.json()).not_found is True


# ── OpenAPI publishes the routes ──────────────────────────────────────────────


def test_openapi_lists_skill_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    for path in ("/api/v1/skills/new", "/api/v1/skills/{name}"):
        assert path in spec["paths"]
        assert "get" in spec["paths"][path]
