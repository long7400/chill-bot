"""Phase 6 slice 2: ``GET /api/v1/documents`` + gated destructive writes.

Mirrors the Phase 6 workflows write-contract discipline (RT11 — the running
service func is the parity oracle):

1. **JWT gate** — every documents route is 401 without a token (RT5).
2. **Read contract** — ``GET /documents`` returns the live ``documents_data``
   shape validated against :class:`DocumentsDataResponse`.
3. **Gated destructive ops** — clear-all + rebuild-vectors honor the two-step
   ``:prepare`` / ``:execute`` confirm model (Deep Review D5 / RT1): no token →
   428; valid token → executed; replay → idempotent 200 (op runs once); bad /
   expired token → 409; a clear-all token at the rebuild-vectors route → op
   mismatch → 409.

The destructive service funcs are async and are monkeypatched to deterministic
stubs on the console view module (no real vector-store / embedding-model work),
so the gate contract — not the heavy op — is what these tests exercise. The
confirm-token DB is isolated per test by ``api_env`` pointing
``ROW_BOT_DATA_DIR`` at a tmp dir.
"""

from __future__ import annotations

from row_bot.api.v1.schemas.documents import DocumentsDataResponse
from row_bot.api.v1.schemas.workflows import ActionResponse, ConfirmResponse
from row_bot.web.views import documents as console_documents

from tests.api.conftest import async_client, make_api_app, run


def _stub_ops(monkeypatch, calls):
    """Async stubs for the two gated documents ops; record call counts."""

    async def clear_all():
        calls["clear_all"] += 1
        return {"ok": True, "message": "All documents and extracted knowledge cleared."}

    async def rebuild_vectors():
        calls["rebuild"] += 1
        return {"ok": True, "message": "Rebuilt document vectors (3 chunks)."}

    monkeypatch.setattr(console_documents, "clear_all", clear_all)
    monkeypatch.setattr(console_documents, "rebuild_vectors", rebuild_vectors)


def _data():
    """A representative ``documents_data()`` shape for the read contract test."""
    return {
        "indexed_count": 2,
        "files": [{"name": "a.pdf"}, {"name": "b.txt"}],
        "embedding": {"provider": "local"},
        "embedding_label": "local mini",
        "stale": False,
        "exists": True,
        "local_options": {"mini": "Mini"},
        "cloud_options": {},
        "cloud_env_names": {},
        "extraction": {"running": False},
        "queue_length": 0,
        "supported_ext": ".pdf,.docx,.txt,.md",
    }


# ── RT5: every documents route is JWT-gated ───────────────────────────────────


def test_get_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/documents")

    assert run(go()).status_code == 401


def test_prepare_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/documents:prepare", json={"op": "clear-all"})

    assert run(go()).status_code == 401


def test_delete_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.delete("/api/v1/documents",
                                  headers={"X-Confirm-Token": "anything"})

    assert run(go()).status_code == 401


def test_rebuild_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/documents:rebuild-vectors",
                                headers={"X-Confirm-Token": "anything"})

    assert run(go()).status_code == 401


# ── read contract ─────────────────────────────────────────────────────────────


def test_documents_read_returns_validated_shape(monkeypatch, api_app, auth_headers):
    monkeypatch.setattr(console_documents, "documents_data", _data)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/documents", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = DocumentsDataResponse(**resp.json())
    assert parsed.indexed_count == 2
    assert [f.name for f in parsed.files] == ["a.pdf", "b.txt"]
    assert parsed.exists is True
    assert parsed.embedding == {"provider": "local"}


# ── prepare ───────────────────────────────────────────────────────────────────


def test_prepare_clear_all_returns_scoped_token(monkeypatch, api_app, auth_headers):
    _stub_ops(monkeypatch, {"clear_all": 0, "rebuild": 0})

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/documents:prepare", headers=auth_headers,
                                json={"op": "clear-all"})

    resp = run(go())
    assert resp.status_code == 200
    parsed = ConfirmResponse(**resp.json())
    assert parsed.op == "documents:clear-all"
    assert parsed.target_id == "*"
    assert parsed.ttl == 60
    assert parsed.impact.name == "All documents"
    assert "cannot be undone" in parsed.impact.message


def test_prepare_rebuild_returns_scoped_token(monkeypatch, api_app, auth_headers):
    _stub_ops(monkeypatch, {"clear_all": 0, "rebuild": 0})

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/documents:prepare", headers=auth_headers,
                                json={"op": "rebuild-vectors"})

    parsed = ConfirmResponse(**run(go()).json())
    assert parsed.op == "documents:rebuild-vectors"
    assert parsed.impact.name == "Document vectors"


def test_prepare_rejects_unknown_op_with_422(api_app, auth_headers):
    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/documents:prepare", headers=auth_headers,
                                json={"op": "nuke-everything"})

    assert run(go()).status_code == 422  # Literal["clear-all","rebuild-vectors"]


# ── gated execute: clear-all ──────────────────────────────────────────────────


def _prepare(api_app, auth_headers, op):
    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/documents:prepare", headers=auth_headers,
                                json={"op": op})

    return ConfirmResponse(**run(go()).json()).confirm_token


def test_clear_all_without_confirm_token_is_428(monkeypatch, api_app, auth_headers):
    _stub_ops(monkeypatch, {"clear_all": 0, "rebuild": 0})

    async def go():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/documents", headers=auth_headers)

    assert run(go()).status_code == 428


def test_clear_all_with_token_runs_once(monkeypatch, api_app, auth_headers):
    calls = {"clear_all": 0, "rebuild": 0}
    _stub_ops(monkeypatch, calls)
    token = _prepare(api_app, auth_headers, "clear-all")

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/documents", headers={
                **auth_headers, "X-Confirm-Token": token,
            })

    resp = run(execute())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True
    assert calls["clear_all"] == 1


def test_clear_all_replay_is_idempotent(monkeypatch, api_app, auth_headers):
    calls = {"clear_all": 0, "rebuild": 0}
    _stub_ops(monkeypatch, calls)
    token = _prepare(api_app, auth_headers, "clear-all")
    headers = {**auth_headers, "X-Confirm-Token": token}

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/documents", headers=headers)

    first = run(execute())
    second = run(execute())  # client retries after a lost 200
    assert first.status_code == 200 and second.status_code == 200
    assert ActionResponse(**second.json()).ok is True
    assert calls["clear_all"] == 1  # NOT cleared twice (single-use + replay)


def test_clear_all_with_bad_token_is_409(monkeypatch, api_app, auth_headers):
    _stub_ops(monkeypatch, {"clear_all": 0, "rebuild": 0})

    async def go():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/documents", headers={
                **auth_headers, "X-Confirm-Token": "never-issued",
            })

    assert run(go()).status_code == 409


def test_clear_all_with_expired_token_is_409(monkeypatch, api_env, api_app, auth_headers):
    monkeypatch.setenv("ROW_BOT_CONFIRM_TTL", "-1")  # token already expired at prepare
    _stub_ops(monkeypatch, {"clear_all": 0, "rebuild": 0})
    token = _prepare(api_app, auth_headers, "clear-all")

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/documents", headers={
                **auth_headers, "X-Confirm-Token": token,
            })

    assert run(execute()).status_code == 409


# ── gated execute: rebuild-vectors + op-mismatch ──────────────────────────────


def test_rebuild_with_token_runs_once(monkeypatch, api_app, auth_headers):
    calls = {"clear_all": 0, "rebuild": 0}
    _stub_ops(monkeypatch, calls)
    token = _prepare(api_app, auth_headers, "rebuild-vectors")

    async def execute():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/documents:rebuild-vectors", headers={
                **auth_headers, "X-Confirm-Token": token,
            })

    resp = run(execute())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True
    assert calls["rebuild"] == 1


def test_clear_all_token_at_rebuild_route_is_409(monkeypatch, api_app, auth_headers):
    """A token minted for clear-all cannot execute rebuild-vectors (op mismatch)."""
    calls = {"clear_all": 0, "rebuild": 0}
    _stub_ops(monkeypatch, calls)
    token = _prepare(api_app, auth_headers, "clear-all")  # clear-all token

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/documents:rebuild-vectors", headers={
                **auth_headers, "X-Confirm-Token": token,
            })

    assert run(go()).status_code == 409
    assert calls["rebuild"] == 0  # rejected before the op ran


# ── OpenAPI publishes the documents routes ────────────────────────────────────


def test_openapi_lists_documents_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    paths = run(go())["paths"]
    assert "get" in paths["/api/v1/documents"]
    assert "post" in paths["/api/v1/documents:prepare"]
    assert "delete" in paths["/api/v1/documents"]
    assert "post" in paths["/api/v1/documents:rebuild-vectors"]
