"""Phase 6d Knowledge — vis-network graph data/render, dream-now (off-loop +
disabled gate), entity edit/save/delete, CSRF. The graph JS is ported verbatim
from graph_panel.py (red-team A3); tests assert the data payload + canvas + the
vis-network lib reference are emitted, not the JS behavior (that's browser-side).
"""

from __future__ import annotations

import asyncio
import re

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.views import knowledge

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')

_NODES = [{"id": "e1", "label": "Alice", "color": "#4FC3F7", "_type": "person",
           "_description": "a person", "_degree": 1, "_source": "chat", "_updated_at": None}]
_EDGES = [{"id": "e1__e2__knows", "from": "e1", "to": "e2", "label": "knows"}]


@pytest.fixture(autouse=True)
def _stub_graph(monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.graph_to_vis_json",
                        lambda **k: {"nodes": _NODES, "edges": _EDGES, "center": "e1",
                                     "stats": {"total_entities": 5, "shown_nodes": 1, "shown_edges": 1}})
    monkeypatch.setattr("row_bot.knowledge_graph._VIS_TYPE_COLORS", {"person": "#4FC3F7"})
    monkeypatch.setattr("row_bot.knowledge_graph.get_graph_stats",
                        lambda: {"entity_types": {"person": 3, "place": 2}, "connected_components": 1})
    monkeypatch.setattr("row_bot.knowledge_graph.count_relations", lambda: 4)
    monkeypatch.setattr("row_bot.memory.count_memories", lambda: 9)
    monkeypatch.setattr("row_bot.dream_cycle.is_enabled", lambda: True)
    monkeypatch.setattr("row_bot.dream_cycle.get_dream_status", lambda: {"enabled": True, "last_run": None})
    monkeypatch.setattr("row_bot.tools.registry.is_enabled", lambda name: name == "memory")
    yield


# ── Data + render ────────────────────────────────────────────────────────────

def test_knowledge_state_shape():
    state = knowledge.knowledge_state()
    assert state["total_entities"] == 5
    assert state["memory_count"] == 9 and state["relations_count"] == 4
    assert state["memory_enabled"] is True and state["dream_enabled"] is True
    assert state["graph"]["nodes"] == _NODES
    assert state["type_colors"] == {"person": "#4FC3F7"}


def test_render_fragment_emits_canvas_and_payload():
    html = knowledge.render_fragment(_fake_req())
    assert 'id="graph-container"' in html
    assert "RB_NODES" in html and "/static/vis-network.min.js" in html
    assert "Alice" in html                     # node label in the JSON payload
    assert "Dream" in html and "🌙" not in html   # text-only label (Phase 4 dropped the emoji)
    assert "G.esc" in html                     # detail-card innerHTML is HTML-escaped (XSS hardening)
    # Phase 4 dark-focus register + on-token graph chrome.
    assert 'id="graph-skel"' in html                       # physics skeleton
    assert "G.setLoading" in html and "var TOK" in html    # aria-busy hook + token map
    assert "💬" not in html and "📄" not in html and "✏️" not in html   # emoji buttons gone
    assert "Chat" in html and "Documents" in html          # text-only source pills


def test_render_empty_state(monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.graph_to_vis_json",
                        lambda **k: {"nodes": [], "edges": [], "center": None,
                                     "stats": {"total_entities": 0, "shown_nodes": 0, "shown_edges": 0}})
    html = knowledge.render_fragment(_fake_req())
    assert "memory map will appear" in html
    assert 'id="graph-container"' not in html   # no canvas on empty state
    assert "rb-graph-empty" in html             # Phase 4 on-token empty state


# ── Write fns ────────────────────────────────────────────────────────────────

def test_toggle_memory(monkeypatch):
    toggled: list = []
    monkeypatch.setattr("row_bot.tools.registry.set_enabled", lambda n, v: toggled.append((n, v)))
    assert knowledge.toggle_memory(False)["ok"] is True
    assert toggled == [("memory", False)]


def test_dream_now_disabled_gate(monkeypatch):
    monkeypatch.setattr("row_bot.dream_cycle.is_enabled", lambda: False)
    result = asyncio.run(knowledge.dream_now())
    assert result["ok"] is False and "disabled" in result["message"]


def test_dream_now_runs_off_thread(monkeypatch):
    called: list = []
    def fake_cycle(on_status=None):
        called.append(1)
        return {"summary": "merged 2"}
    monkeypatch.setattr("row_bot.dream_cycle.run_dream_cycle", fake_cycle)
    result = asyncio.run(knowledge.dream_now())
    assert result["ok"] is True and "merged 2" in result["message"] and called == [1]


def test_dream_now_failure_is_flash_not_500(monkeypatch):
    def boom(on_status=None):
        raise RuntimeError("nope")
    monkeypatch.setattr("row_bot.dream_cycle.run_dream_cycle", boom)
    result = asyncio.run(knowledge.dream_now())
    assert result["ok"] is False and "failed" in result["message"].lower()


def test_edit_state_found_and_missing(monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity",
                        lambda eid: {"subject": "Alice", "entity_type": "person", "description": "d"})
    monkeypatch.setattr("row_bot.knowledge_graph.VALID_ENTITY_TYPES", {"person", "place"})
    st = knowledge.edit_state("e1")
    assert st["not_found"] is False and st["subject"] == "Alice"
    assert "person" in st["valid_types"]
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity", lambda eid: None)
    assert knowledge.edit_state("ghost")["not_found"] is True


def test_save_entity_validates(monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.VALID_ENTITY_TYPES", {"person", "place"})
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity", lambda eid: {"subject": "x"})
    # missing description
    assert knowledge.save_entity("e1", {"description": "  "})["ok"] is False
    # unknown type
    assert knowledge.save_entity("e1", {"description": "d", "entity_type": "alien"})["ok"] is False
    # not found
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity", lambda eid: None)
    assert knowledge.save_entity("ghost", {"description": "d"})["ok"] is False


def test_save_entity_persists(monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.VALID_ENTITY_TYPES", {"person"})
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity", lambda eid: {"subject": "x"})
    updated: dict = {}
    monkeypatch.setattr("row_bot.knowledge_graph.update_entity",
                        lambda eid, desc, **kw: updated.update(kw, eid=eid, desc=desc) or {"ok": True})
    monkeypatch.setattr(knowledge, "_clear_agent_cache", lambda: None)
    result = knowledge.save_entity("e1", {"description": "new desc", "subject": "Bob", "entity_type": "person"})
    assert result["ok"] is True
    assert updated["desc"] == "new desc" and updated["subject"] == "Bob"


def test_remove_entity(monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity", lambda eid: {"subject": "x"})
    monkeypatch.setattr("row_bot.knowledge_graph.delete_entity", lambda eid: True)
    monkeypatch.setattr(knowledge, "_clear_agent_cache", lambda: None)
    assert knowledge.remove_entity("e1")["ok"] is True
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity", lambda eid: None)
    assert knowledge.remove_entity("ghost")["ok"] is False


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    # Stub knowledge_state so the render doesn't hit real graph/db.
    monkeypatch.setattr(knowledge, "knowledge_state", lambda: {
        "graph": {"nodes": _NODES, "edges": _EDGES, "center": "e1",
                  "stats": {"total_entities": 5, "shown_nodes": 1, "shown_edges": 1}},
        "type_colors": {"person": "#4FC3F7"}, "total_entities": 5,
        "memory_enabled": True, "memory_count": 9, "relations_count": 4,
        "graph_stats": {"entity_types": {"person": 3}}, "dream_enabled": True, "dream_status": {},
    })
    monkeypatch.setattr(knowledge, "_clear_agent_cache", lambda: None)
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


def _fake_req():
    import types
    req = types.SimpleNamespace()
    req.session = {}
    return req


def test_knowledge_subtab_renders_graph(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/knowledge-memory/knowledge")
    body = asyncio.run(go()).text
    assert "Knowledge" in body and 'id="graph-container"' in body
    assert "Alice" in body and "/static/vis-network.min.js" in body


def test_dream_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/knowledge-memory/knowledge/dream")
    assert asyncio.run(go()).status_code == 403


def test_edit_route_returns_form(console_app, monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity",
                        lambda eid: {"subject": "Alice", "entity_type": "person", "description": "d"})
    monkeypatch.setattr("row_bot.knowledge_graph.VALID_ENTITY_TYPES", {"person", "place"})
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/knowledge-memory/knowledge/edit?entity=e1")
    body = asyncio.run(go()).text
    assert "Edit entity" in body and 'name="description"' in body and "Alice" in body


# ── Phase 5: Option D — every GET returns the full shell ─────────────────────
# The htmx-vs-full split is moot under Option D: both paths return the full
# shell (stylesheet + #console) wrapping the route's content.

_TOKENS_CSS = '<link rel="stylesheet" href="/static/css/tokens.css">'


def test_knowledge_edit_route_renders_full_shell(console_app, monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity",
                        lambda eid: {"subject": "Alice", "entity_type": "person", "description": "d"})
    monkeypatch.setattr("row_bot.knowledge_graph.VALID_ENTITY_TYPES", {"person", "place"})
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/knowledge-memory/knowledge/edit?entity=e1",
                               headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert "Edit entity" in body and "Alice" in body
    assert _TOKENS_CSS in body and 'id="console"' in body
