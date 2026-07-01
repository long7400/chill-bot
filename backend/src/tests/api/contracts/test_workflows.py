"""Phase 5 read slice: ``GET /api/v1/workflows*`` (4 routes).

Repeats the M0.5 ``status`` template per the schema-from-live-call discipline
(Deep Review D5 / RT11):

1. **Drive the schema from a live service-func call** — stub the task engine
   deterministically, invoke the real ``services.workflows`` data funcs, and
   assert the Pydantic contracts accept their dicts verbatim. The parity oracle
   is the running data func, not an inferred literal.
2. **Assert the JWT gate** — every route lives on the protected router, so it is
   401 without a token (RT5).
3. **Assert the contract** over HTTP — JSON parses as the response model with the
   deterministic values the stubs produce.

The task engine is stubbed on the ``row_bot.tasks`` module object
``services.workflows`` holds (the same object the console view stubs in
``test_web_workflows``), so no real sqlite/agent runs.
"""

from __future__ import annotations

from row_bot.api.v1.schemas.workflows import (
    LiveRunsResponse,
    WorkflowEditorState,
    WorkflowsListResponse,
)
from row_bot.services import workflows

from tests.api.conftest import async_client, make_api_app, run


def _task(**over):
    base = {
        "id": "t1", "name": "Daily digest", "icon": "⚡", "description": "news",
        "enabled": True, "schedule": "daily:09:00", "at": None, "trigger": None,
        "prompts": ["summarize", "email"], "steps": [], "safety_mode": "approve",
        "last_status": "completed",
    }
    base.update(over)
    return base


def _seed():
    return [_task()]


def _stub_tasks(monkeypatch) -> None:
    """Deterministic task-engine stubs on the module ``services.workflows`` holds."""
    t = workflows.tasks
    monkeypatch.setattr(t, "list_tasks", _seed)
    monkeypatch.setattr(
        t, "get_task",
        lambda tid: next((x for x in _seed() if x["id"] == tid), None),
    )
    monkeypatch.setattr(t, "get_running_tasks", lambda: {
        "th1": {"task_id": "t1", "name": "Daily digest", "icon": "⚡",
                "total": 2, "step": 1, "step_label": "working",
                "started_at": "2026-06-24T01:00:00"},
    })
    monkeypatch.setattr(t, "get_recent_runs", lambda limit=15: [{
        "task_name": "Daily digest", "task_icon": "⚡", "status": "completed",
        "started_at": "2026-06-24T01:00:00", "finished_at": "2026-06-24T01:05:00",
        "steps_total": 2, "steps_done": 2, "status_message": "ok",
    }])
    monkeypatch.setattr(t, "get_pending_approvals", lambda: [{
        "id": "a1", "resume_token": "tok", "task_name": "Daily digest",
        "task_icon": "⚡", "message": "approve?", "requested_at": "2026-06-24T01:00:00",
    }])
    monkeypatch.setattr(t, "get_global_approval_mode", lambda: "approve")
    monkeypatch.setattr(
        t, "get_task_approval_mode",
        lambda task: task.get("safety_mode", "approve"),
    )


# ── RT11: schemas promoted from live service-func calls ───────────────────────


def test_live_workflows_data_promotes_to_contract(monkeypatch):
    _stub_tasks(monkeypatch)
    parsed = WorkflowsListResponse(**workflows.workflows_data())
    assert parsed.global_mode == "approve"
    assert parsed.has_active is True
    assert parsed.has_pending is True
    [row] = parsed.rows
    assert row.id == "t1"
    assert row.name == "Daily digest"
    assert row.trigger == "schedule · daily:09:00"
    assert row.step_count == 2          # prompts-derived (no steps)
    assert row.safety_mode == "approve"
    assert row.last_status == "completed"


def test_live_editor_state_promotes_to_contract(monkeypatch):
    _stub_tasks(monkeypatch)
    new = WorkflowEditorState(**workflows.editor_state(""))
    assert new.is_new is True
    assert new.not_found is False
    edit = WorkflowEditorState(**workflows.editor_state("t1"))
    assert edit.is_new is False
    assert edit.name == "Daily digest"
    assert edit.prompts_text == "summarize\nemail"
    assert edit.schedule == "daily:09:00"
    ghost = WorkflowEditorState(**workflows.editor_state("ghost"))
    assert ghost.not_found is True
    assert ghost.is_new is False


def test_live_runs_promotes_to_contract(monkeypatch):
    _stub_tasks(monkeypatch)
    parsed = LiveRunsResponse(**workflows.live_data())
    assert len(parsed.active) == 1
    assert parsed.active[0].progress == "1/2"
    assert parsed.active[0].task_id == "t1"
    [hist] = parsed.history
    assert hist.duration == "5m 0s"
    assert hist.progress == "2/2"
    [appr] = parsed.approvals
    assert appr.resume_token == "tok"
    assert parsed.has_active is True and parsed.has_pending is True


# ── RT5: the workflow routes are JWT-gated ────────────────────────────────────


def test_list_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/workflows")

    assert run(go()).status_code == 401


def test_live_runs_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/workflows/runs/live")

    assert run(go()).status_code == 401


def test_editor_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/workflows/t1/editor")

    assert run(go()).status_code == 401


# ── Contract over HTTP (authed) ───────────────────────────────────────────────


def test_list_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub_tasks(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/workflows", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("application/json")
    parsed = WorkflowsListResponse(**resp.json())
    assert parsed.rows[0].id == "t1"
    assert parsed.has_active is True


def test_live_runs_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub_tasks(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/workflows/runs/live", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = LiveRunsResponse(**resp.json())
    assert parsed.active[0].progress == "1/2"
    assert parsed.approvals[0].resume_token == "tok"


def test_new_editor_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub_tasks(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/workflows/new", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = WorkflowEditorState(**resp.json())
    assert parsed.is_new is True
    assert parsed.not_found is False


def test_edit_editor_with_token_returns_contract(monkeypatch, api_app, auth_headers):
    _stub_tasks(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/workflows/t1/editor", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = WorkflowEditorState(**resp.json())
    assert parsed.name == "Daily digest"
    assert parsed.prompts_text == "summarize\nemail"


def test_edit_unknown_id_reports_not_found(monkeypatch, api_app, auth_headers):
    _stub_tasks(monkeypatch)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/workflows/ghost/editor", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = WorkflowEditorState(**resp.json())
    assert parsed.not_found is True


# ── OpenAPI publishes the routes ──────────────────────────────────────────────


def test_openapi_lists_workflow_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    spec = run(go())
    for path in (
        "/api/v1/workflows",
        "/api/v1/workflows/runs/live",
        "/api/v1/workflows/new",
        "/api/v1/workflows/{task_id}/editor",
    ):
        assert path in spec["paths"]
        assert "get" in spec["paths"][path]
