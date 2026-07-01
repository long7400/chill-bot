"""Phase 6 write slice: ``POST/PATCH/DELETE /api/v1/workflows*`` + gated delete.

Mirrors the Phase 5 read-contract discipline (RT11 — the running service func is
the parity oracle) for the mutating routes:

1. **JWT gate** — every write route is 401 without a token (RT5).
2. **Contract over HTTP** — each route calls the REAL lifted mutator against a
   stubbed task engine and returns ``ActionResponse{ok,message}`` matching the
   console ``action_fragment`` result; a service ``ok:False`` maps to HTTP 400.
3. **Gated delete** — the destructive workflow delete honors the two-step
   ``:prepare`` / ``:execute`` confirm model (Deep Review D5 / RT1): no token →
   428; valid token → deleted; replay → idempotent 200; bad/expired token → 409;
   unknown id at prepare → 404.

The task engine is stubbed on the ``row_bot.tasks`` module object
``services.workflows`` holds (the same object the console + ``test_web_workflows``
stub), so no real sqlite/agent runs. The confirm-token DB is isolated per test by
``api_env`` pointing ``ROW_BOT_DATA_DIR`` at a tmp dir.
"""

from __future__ import annotations

from row_bot.api.v1.schemas.workflows import ActionResponse, ConfirmResponse
from row_bot.services import workflows

from tests.api.conftest import async_client, make_api_app, run


def _task(**over):
    base = {
        "id": "t1", "name": "Daily digest", "icon": "⚡", "description": "news",
        "enabled": True, "schedule": "daily:09:00", "at": None, "trigger": None,
        "prompts": ["summarize"], "steps": [], "safety_mode": "approve",
        "last_status": "completed",
    }
    base.update(over)
    return base


def _stub(monkeypatch, *, task=None):
    """Deterministic task-engine stubs on the module ``services.workflows`` holds."""
    t = workflows.tasks
    monkeypatch.setattr(t, "get_task", lambda tid: (task or _task()) if tid == (task or _task())["id"] else None)
    monkeypatch.setattr(t, "get_running_task_thread", lambda tid: None)
    monkeypatch.setattr(t, "create_task", lambda **kw: "newid")
    monkeypatch.setattr(t, "update_task", lambda tid, **kw: None)
    monkeypatch.setattr(t, "delete_task", lambda tid: None)
    monkeypatch.setattr(t, "duplicate_task", lambda tid: "dup12345")
    monkeypatch.setattr(t, "stop_task", lambda tid: True)
    monkeypatch.setattr(t, "respond_to_approval",
                        lambda token, approved, note="", source="web": True)
    monkeypatch.setattr(t, "_prepare_task_thread", lambda tk: "th1")
    monkeypatch.setattr(t, "run_task_background", lambda *a, **kw: None)
    monkeypatch.setattr(workflows, "get_enabled_tools", lambda: [])
    return t


# ── RT5: every write route is JWT-gated ───────────────────────────────────────


def test_save_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/workflows", json={"name": "Bot"})

    assert run(go()).status_code == 401


def test_run_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/workflows/t1:run")

    assert run(go()).status_code == 401


def test_delete_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.delete("/api/v1/workflows/t1",
                                  headers={"X-Confirm-Token": "anything"})

    assert run(go()).status_code == 401


def test_prepare_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/workflows/t1:prepare")

    assert run(go()).status_code == 401


# ── save (create / update / validation) ───────────────────────────────────────


def test_save_create_returns_action(monkeypatch, api_app, auth_headers):
    t = _stub(monkeypatch)
    created = {}
    monkeypatch.setattr(t, "create_task", lambda **kw: created.update(kw) or "newid")

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows", headers=auth_headers, json={
                "name": "Bot", "prompts": "a\nb", "schedule": "daily:09:00",
                "safety_mode": "approve", "enabled": True,
            })

    resp = run(go())
    assert resp.status_code == 200
    parsed = ActionResponse(**resp.json())
    assert parsed.ok is True and "Created" in parsed.message
    assert created["prompts"] == ["a", "b"] and created["safety_mode"] == "approve"


def test_save_update_calls_update_task(monkeypatch, api_app, auth_headers):
    t = _stub(monkeypatch)
    updated = []
    monkeypatch.setattr(t, "update_task", lambda tid, **kw: updated.append((tid, kw)))

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows", headers=auth_headers, json={
                "task_id": "t1", "name": "Bot", "prompts": "x",
            })

    resp = run(go())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True
    assert updated[0][0] == "t1" and updated[0][1]["prompts"] == ["x"]


def test_save_rejects_empty_name_with_400(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows", headers=auth_headers,
                                json={"name": "   "})

    resp = run(go())
    assert resp.status_code == 400
    assert "Name" in resp.json()["detail"]


# ── run / stop / toggle / duplicate / approve / deny ──────────────────────────


def test_run_starts_and_returns_action(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/t1:run", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = ActionResponse(**resp.json())
    assert parsed.ok is True and "Started" in parsed.message


def test_run_unknown_workflow_is_400(monkeypatch, api_app, auth_headers):
    t = _stub(monkeypatch)
    monkeypatch.setattr(t, "get_task", lambda tid: None)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/ghost:run", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 400
    assert "not found" in resp.json()["detail"].lower()


def test_stop_returns_action(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/runs/th1:stop", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True


def test_toggle_returns_action(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/t1:toggle", headers=auth_headers,
                                json={"enabled": False})

    resp = run(go())
    assert resp.status_code == 200
    parsed = ActionResponse(**resp.json())
    assert parsed.ok is True and "Disabled" in parsed.message


def test_duplicate_returns_action(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/t1:duplicate", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True


def test_approve_and_deny_return_action(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def approve():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/runs/tok:approve", headers=auth_headers)

    async def deny():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/runs/tok:deny", headers=auth_headers)

    a = ActionResponse(**run(approve()).json())
    d = ActionResponse(**run(deny()).json())
    assert a.ok and "Approved" in a.message
    assert d.ok and "Denied" in d.message


# ── Gated destructive delete (:prepare / :execute) ────────────────────────────


def test_delete_without_confirm_token_is_428(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/workflows/t1", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 428


def test_prepare_returns_confirm_token_and_impact(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/t1:prepare", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = ConfirmResponse(**resp.json())
    assert parsed.op == "workflow:delete"
    assert parsed.target_id == "t1"
    assert parsed.ttl == 60
    assert len(parsed.confirm_token) >= 32
    assert parsed.impact.name == "Daily digest"
    assert "cannot be undone" in parsed.impact.message


def test_prepare_unknown_workflow_is_404(monkeypatch, api_app, auth_headers):
    t = _stub(monkeypatch)
    monkeypatch.setattr(t, "get_task", lambda tid: None)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/ghost:prepare", headers=auth_headers)

    assert run(go()).status_code == 404


def test_delete_with_confirm_token_deletes(monkeypatch, api_app, auth_headers):
    t = _stub(monkeypatch)
    deleted = []
    monkeypatch.setattr(t, "delete_task", lambda tid: deleted.append(tid))

    async def prepare():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/t1:prepare", headers=auth_headers)

    token = ConfirmResponse(**run(prepare()).json()).confirm_token

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/workflows/t1", headers={
                **auth_headers, "X-Confirm-Token": token,
            })

    resp = run(execute())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True
    assert deleted == ["t1"]                  # the guarded op ran exactly once


def test_delete_replay_is_idempotent(monkeypatch, api_app, auth_headers):
    t = _stub(monkeypatch)
    deleted = []
    monkeypatch.setattr(t, "delete_task", lambda tid: deleted.append(tid))

    async def prepare():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/t1:prepare", headers=auth_headers)

    token = ConfirmResponse(**run(prepare()).json()).confirm_token
    headers = {**auth_headers, "X-Confirm-Token": token}

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/workflows/t1", headers=headers)

    first = run(execute())
    second = run(execute())                    # client retries after a lost 200
    assert first.status_code == 200 and second.status_code == 200
    assert ActionResponse(**second.json()).ok is True
    assert deleted == ["t1"]                   # NOT deleted twice (single-use + replay)


def test_delete_with_bad_token_is_409(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/workflows/t1", headers={
                **auth_headers, "X-Confirm-Token": "never-issued",
            })

    assert run(go()).status_code == 409


def test_delete_with_expired_token_is_409(monkeypatch, api_app, auth_headers):
    # A zero/negative TTL makes the token already-expired at prepare time.
    monkeypatch.setenv("ROW_BOT_CONFIRM_TTL", "-1")
    _stub(monkeypatch)

    async def prepare():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/workflows/t1:prepare", headers=auth_headers)

    token = ConfirmResponse(**run(prepare()).json()).confirm_token

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/workflows/t1", headers={
                **auth_headers, "X-Confirm-Token": token,
            })

    assert run(execute()).status_code == 409


# ── OpenAPI publishes the write routes ────────────────────────────────────────


def test_openapi_lists_workflow_write_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    paths = spec["paths"]
    assert "post" in paths["/api/v1/workflows"]
    assert "post" in paths["/api/v1/workflows/{task_id}:run"]
    assert "post" in paths["/api/v1/workflows/{task_id}:toggle"]
    assert "post" in paths["/api/v1/workflows/{task_id}:duplicate"]
    assert "post" in paths["/api/v1/workflows/{task_id}:prepare"]
    assert "delete" in paths["/api/v1/workflows/{task_id}"]
    assert "post" in paths["/api/v1/workflows/runs/{thread_id}:stop"]
    assert "post" in paths["/api/v1/workflows/runs/{resume_token}:approve"]
