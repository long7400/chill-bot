"""Phase 5 read slice: ``GET /api/v1/knowledge/entities/{id}``.

RT11 live-shape promotion: stub the knowledge-graph lookup (``get_entity``) —
the underlying dependency ``edit_state`` lazy-imports — and let the REAL
``edit_state`` run, so the ``EntityEditState`` contract is validated against the
live editor shape. Unknown entity id → 200 + ``not_found=True`` (parity).
"""

from __future__ import annotations

from row_bot.api.v1.schemas.knowledge import EntityEditState
from row_bot import knowledge_graph as kg
from row_bot.web.views import knowledge as console_knowledge

from tests.api.conftest import async_client, make_api_app, run


_ENTITY = {
    "id": "e1", "subject": "Alice", "entity_type": "person",
    "description": "a contributor", "aliases": "Al", "tags": "vip",
}


def _stub(monkeypatch, entity=_ENTITY):
    monkeypatch.setattr(
        kg, "get_entity",
        lambda eid: dict(entity) if (entity is not None and eid == entity["id"]) else None,
    )


# ── RT11: schema promoted from a live edit_state call ─────────────────────────


def test_live_edit_state_promotes_to_contract(monkeypatch):
    _stub(monkeypatch)
    parsed = EntityEditState(**console_knowledge.edit_state("e1"))
    assert parsed.not_found is False
    assert parsed.entity_id == "e1"
    assert parsed.subject == "Alice"
    assert parsed.entity_type == "person"
    assert parsed.description == "a contributor"
    assert parsed.aliases == "Al"
    assert parsed.tags == "vip"
    assert parsed.valid_types == sorted(kg.VALID_ENTITY_TYPES)
    ghost = EntityEditState(**console_knowledge.edit_state("ghost"))
    assert ghost.not_found is True
    assert ghost.entity_id == "ghost"


# ── RT5: the entity route is JWT-gated ────────────────────────────────────────


def test_entity_detail_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/knowledge/entities/e1")

    assert run(go()).status_code == 401


# ── Contract over HTTP (authed) ───────────────────────────────────────────────


def test_entity_detail_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/knowledge/entities/e1", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = EntityEditState(**resp.json())
    assert parsed.subject == "Alice"
    assert parsed.tags == "vip"


def test_unknown_entity_reports_not_found(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/knowledge/entities/ghost", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert EntityEditState(**resp.json()).not_found is True


# ── M2: a store-layer raise is a JSON 500, not SEM's HTML 500 ─────────────────


def test_entity_store_error_is_json_500(monkeypatch, api_app, auth_headers):
    def _boom(_eid):
        raise RuntimeError("store down")
    monkeypatch.setattr(kg, "get_entity", _boom)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/knowledge/entities/e1", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 500
    assert resp.headers["content-type"].startswith("application/json")
    assert resp.json() == {"detail": "internal error"}


# ── OpenAPI publishes the route ───────────────────────────────────────────────


def test_openapi_lists_entity_route(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    assert "/api/v1/knowledge/entities/{entity_id}" in spec["paths"]
    assert "get" in spec["paths"]["/api/v1/knowledge/entities/{entity_id}"]
