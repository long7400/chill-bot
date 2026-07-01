"""Phase 6a Skills — list mapping + CRUD logic (create/edit/delete/duplicate) +
integration (skills group nav, editor GET, CSRF on writes).

No secrets in skills; red-team S3 is N/A. delete_skill only succeeds for user
skills (returns False otherwise) — the route surfaces that as a flash.
"""

from __future__ import annotations

import asyncio
import re
import types

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.views import skills

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


def _skill(name, display="Disp", source="user", instr="Do the thing", tags=None):
    return types.SimpleNamespace(
        name=name, display_name=display, icon="⚡", description="a skill",
        instructions=instr, source=source, tags=tags or [],
    )


@pytest.fixture(autouse=True)
def _stub_skills(monkeypatch):
    monkeypatch.setattr(skills, "load_skills", lambda: None)
    monkeypatch.setattr(skills, "get_manual_skills", lambda: [
        _skill("my_skill", "My Skill", "user"),
        _skill("bundled_one", "Bundled One", "bundled"),
    ])
    monkeypatch.setattr(skills, "is_enabled", lambda n: n == "my_skill")
    monkeypatch.setattr(skills, "estimate_skill_tokens", lambda n: 12)
    monkeypatch.setattr(skills, "get_skill_telemetry", lambda: {
        "my_skill": {"usage_count": 5, "last_used": "2026-06-19T10:00:00"},
    })
    monkeypatch.setattr(skills, "_hub_record", lambda n: {})
    yield


# ── Data builder ────────────────────────────────────────────────────────────

def test_skill_rows_maps_fields_and_telemetry():
    rows = {r["name"]: r for r in skills.skill_rows()}
    assert rows["my_skill"]["enabled"] is True
    assert rows["my_skill"]["usage_count"] == 5
    assert rows["my_skill"]["last_used"] == "2026-06-19"   # sliced to date
    assert rows["my_skill"]["tokens"] == 12
    assert rows["bundled_one"]["source"] == "bundled"


def test_editor_state_create_vs_edit(monkeypatch):
    create = skills.editor_state(None)
    assert create["editing"] is False and create["name"] == ""
    monkeypatch.setattr(skills, "get_skill", lambda n: _skill("ed", instr="abc"))
    edit = skills.editor_state("ed")
    assert edit["editing"] is True and edit["name"] == "ed"
    assert edit["token_estimate"] == 0  # len("abc")//4 == 0


def test_editor_state_not_found(monkeypatch):
    monkeypatch.setattr(skills, "get_skill", lambda n: None)
    st = skills.editor_state("ghost")
    assert st.get("not_found") is True


# ── Write logic ─────────────────────────────────────────────────────────────

def test_toggle_skill_unknown_rejected(monkeypatch):
    monkeypatch.setattr(skills, "get_skill", lambda n: None)
    monkeypatch.setattr(skills, "set_enabled", lambda *a: pytest.fail("must not toggle"))
    assert skills.toggle_skill("ghost", True)["ok"] is False


def test_save_skill_create(monkeypatch):
    created = {}
    monkeypatch.setattr(skills, "get_skill", lambda n: None)
    monkeypatch.setattr(skills, "create_skill", lambda name, **kw: created.update(kw, name=name) or _skill(name))
    result = skills.save_skill({"name": "new", "display_name": "New", "instructions": "steps",
                                 "icon": "⚡", "description": "", "tags": "a, b", "editing": ""})
    assert result["ok"] is True and "Created" in result["message"]
    assert created["name"] == "new" and created["tags"] == ["a", "b"]


def test_save_skill_edit_calls_update(monkeypatch):
    updated = {}
    monkeypatch.setattr(skills, "get_skill", lambda n: _skill(n))
    monkeypatch.setattr(skills, "update_skill", lambda name, **kw: updated.update(kw) or _skill(name))
    monkeypatch.setattr(skills, "create_skill", lambda **kw: pytest.fail("must not create"))
    result = skills.save_skill({"name": "ed", "instructions": "steps", "editing": "on"})
    assert result["ok"] is True and "Updated" in result["message"]
    assert updated["instructions"] == "steps"


def test_save_skill_requires_name_and_instructions():
    assert skills.save_skill({"name": "", "instructions": "x"})["ok"] is False
    assert skills.save_skill({"name": "x", "instructions": "  "})["ok"] is False


def test_save_skill_edit_rejects_bundled(monkeypatch):
    # M1: the route must not trust the client name/editing flag — only user
    # skills are editable on disk (parity with delete_skill's source guard).
    monkeypatch.setattr(skills, "get_skill", lambda n: _skill(n, source="bundled"))
    monkeypatch.setattr(skills, "update_skill", lambda *a, **k: pytest.fail("must not edit bundled"))
    result = skills.save_skill({"name": "bundled_one", "instructions": "steps", "editing": "on"})
    assert result["ok"] is False and "custom skills" in result["message"].lower()


def test_save_skill_collision_surfaces_value_error(monkeypatch):
    monkeypatch.setattr(skills, "get_skill", lambda n: None)
    def boom(name, **kw):
        raise ValueError("Skill already exists: x")
    monkeypatch.setattr(skills, "create_skill", boom)
    result = skills.save_skill({"name": "x", "instructions": "steps"})
    assert result["ok"] is False and "already exists" in result["message"]


def test_remove_skill_only_user(monkeypatch):
    monkeypatch.setattr(skills, "get_skill", lambda n: _skill(n))
    monkeypatch.setattr(skills, "delete_skill", lambda n: False)  # bundled → not deletable
    assert skills.remove_skill("bundled_one")["ok"] is False
    monkeypatch.setattr(skills, "delete_skill", lambda n: True)
    assert skills.remove_skill("my_skill")["ok"] is True


def test_clone_skill(monkeypatch):
    monkeypatch.setattr(skills, "get_skill", lambda n: _skill(n))
    monkeypatch.setattr(skills, "duplicate_skill", lambda n: _skill(n + "_custom"))
    result = skills.clone_skill("bundled_one")
    assert result["ok"] is True and "bundled_one_custom" in result["message"]


def test_clone_skill_failure(monkeypatch):
    monkeypatch.setattr(skills, "get_skill", lambda n: _skill(n))
    monkeypatch.setattr(skills, "duplicate_skill", lambda n: None)
    assert skills.clone_skill("bundled_one")["ok"] is False


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    monkeypatch.setattr(skills, "skill_rows", lambda: [
        {"name": "my_skill", "display_name": "My Skill", "icon": "⚡", "description": "a skill",
         "source": "user", "enabled": True, "tokens": 12, "usage_count": 5,
         "last_used": "2026-06-19", "hub": {}},
    ])
    from row_bot.web import readiness
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps", lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def test_skills_subtab_renders_list(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/skills")
    body = asyncio.run(go()).text
    assert "Skill Library" in body
    assert "My Skill" in body and "Edit" in body and "Delete" in body
    assert "Create Skill" in body


def test_new_editor_returns_form(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/skills/new")
    body = asyncio.run(go()).text
    assert "New skill" in body
    assert 'name="instructions"' in body and 'name="display_name"' in body


def test_skills_new_full_page_load_renders_shell_with_css(console_app):
    # A view sub-route (the editor) reached by reload/direct nav (no HX-Request)
    # must render the full shell with <head>/CSS, not the bare editor fragment.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/skills/new")
    body = asyncio.run(go()).text
    assert '<link rel="stylesheet" href="/static/css/tokens.css">' in body
    assert 'id="console"' in body
    assert "New skill" in body  # editor content still present inside the shell


def test_edit_editor_escapes_quotes_in_xdata(console_app, monkeypatch):
    # H1: instructions containing " must not split the x-data attribute.
    monkeypatch.setattr(skills, "get_skill", lambda n: _skill(n, instr='say "hi"'))
    monkeypatch.setattr(skills, "estimate_skill_tokens", lambda n: 1)
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/skills/edit?name=x")
    body = asyncio.run(go()).text
    assert "Edit skill" in body
    assert "&#34;" in body            # the quote is entity-encoded, not raw
    assert 'text: "say' not in body   # no raw unescaped quote inside x-data


def test_delete_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/tools/skills/delete", data={"name": "my_skill"})
    assert asyncio.run(go()).status_code == 403


def test_delete_with_csrf_runs(console_app, monkeypatch):
    monkeypatch.setattr(skills, "get_skill", lambda n: types.SimpleNamespace(name=n))
    monkeypatch.setattr(skills, "delete_skill", lambda n: True)
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/tools/skills/delete",
                                data={"name": "my_skill"}, headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert "Deleted" in resp.text


# ── Phase 5: Option D — every GET returns the full shell ─────────────────────
# Option D collapsed the htmx-vs-full split: both paths now return the full
# shell (stylesheet + #console) wrapping the route's content. One assertion per
# route — full shell + content marker.

_TOKENS_CSS = '<link rel="stylesheet" href="/static/css/tokens.css">'


def test_skills_new_route_renders_full_shell(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/skills/new", headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert "New skill" in body and 'name="instructions"' in body
    assert _TOKENS_CSS in body and 'id="console"' in body


def test_skills_edit_route_renders_full_shell(console_app, monkeypatch):
    monkeypatch.setattr(skills, "get_skill", lambda n: _skill(n))
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/skills/edit?name=my_skill", headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert "Edit skill" in body and 'name="instructions"' in body
    assert _TOKENS_CSS in body and 'id="console"' in body
