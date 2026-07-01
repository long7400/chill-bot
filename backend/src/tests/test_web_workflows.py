"""Phase 7a Workflows — a NEW area (red-team A5: feature gate, not parity).

Covers: list/active/history/approvals data mapping, the editor (new vs edit),
create/update save (prompt parsing + safety-mode clamp), run-now (off-loop,
not-found + already-running guards), stop/toggle/duplicate/delete/approve-deny,
and integration (area + live fragment render, poll-trigger only while active,
CSRF on writes). All engine I/O is stubbed on the ``row_bot.tasks`` module the
service layer holds, so no real agent/sqlite runs.

The read + write data/mutator funcs live in ``row_bot.services.workflows``
(RT14/RT6/D4 lift); this module targets the service layer directly — it does
NOT import a moved func from ``web.views``. The console view is a thin
re-exporter + a ``save_workflow(form)`` adapter over ``save_workflow_from_kwargs``,
exercised here through the real HTMX routes in the integration section.
"""

from __future__ import annotations

import asyncio
import re

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.services import workflows as svc
from row_bot.web import register

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


def _task(**over):
    base = {
        "id": "t1", "name": "Daily digest", "icon": "⚡", "description": "news",
        "enabled": True, "schedule": "0 9 * * *", "at": None, "trigger": None,
        "prompts": ["summarize", "email"], "steps": [], "safety_mode": "approve",
        "last_status": "completed",
    }
    base.update(over)
    return base


@pytest.fixture(autouse=True)
def _stub_tasks(monkeypatch):
    """Default-empty stubs on the tasks module object the service layer holds."""
    monkeypatch.setattr(svc.tasks, "list_tasks", lambda: [])
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: None)
    monkeypatch.setattr(svc.tasks, "get_running_tasks", lambda: {})
    monkeypatch.setattr(svc.tasks, "get_running_task_thread", lambda tid: None)
    monkeypatch.setattr(svc.tasks, "get_recent_runs", lambda limit=10: [])
    monkeypatch.setattr(svc.tasks, "get_pending_approvals", lambda: [])
    monkeypatch.setattr(svc.tasks, "get_global_approval_mode", lambda: "block")
    monkeypatch.setattr(svc.tasks, "get_task_approval_mode", lambda t: t.get("safety_mode", "block"))
    monkeypatch.setattr(svc.tasks, "create_task", lambda **kw: "newid12345")
    monkeypatch.setattr(svc.tasks, "update_task", lambda tid, **kw: None)
    monkeypatch.setattr(svc.tasks, "delete_task", lambda tid: None)
    monkeypatch.setattr(svc.tasks, "duplicate_task", lambda tid: "dup12345")
    monkeypatch.setattr(svc.tasks, "stop_task", lambda tid: True)
    monkeypatch.setattr(svc.tasks, "respond_to_approval",
                        lambda token, approved, note="", source="web": True)
    monkeypatch.setattr(svc.tasks, "_prepare_task_thread", lambda t: "thread1")
    monkeypatch.setattr(svc.tasks, "run_task_background", lambda *a, **kw: None)
    monkeypatch.setattr(svc, "get_enabled_tools", lambda: [])
    yield


# ── Data mapping ─────────────────────────────────────────────────────────────

def test_workflows_data_maps_rows_and_trigger_labels(monkeypatch):
    monkeypatch.setattr(svc.tasks, "list_tasks", lambda: [
        _task(),                           # schedule
        _task(id="t2", schedule=None, at="2026-06-20T09:00:00"),   # at
        _task(id="t3", schedule=None, at=None, trigger={"type": "webhook"}),  # trigger
        _task(id="t4", schedule=None, at=None, trigger=None),      # manual
    ])
    data = svc.workflows_data()
    labels = {r["id"]: r["trigger"] for r in data["rows"]}
    assert labels["t1"].startswith("schedule ·")
    assert labels["t2"].startswith("at ·")
    assert labels["t3"] == "trigger · webhook"
    assert labels["t4"] == "manual"
    steps = {r["id"]: r["step_count"] for r in data["rows"]}
    assert steps["t1"] == 2  # len(prompts)
    assert data["has_active"] is False and data["has_pending"] is False


def test_active_runs_flattens_running(monkeypatch):
    monkeypatch.setattr(svc.tasks, "get_running_tasks", lambda: {
        "th1": {"task_id": "t1", "name": "Daily", "icon": "⚡", "step": 2,
                "total": 5, "step_label": "working", "started_at": "2026-06-20T10:00:00"},
    })
    [run] = svc.active_runs()
    assert run["thread_id"] == "th1" and run["progress"] == "2/5"
    assert run["step_label"] == "working" and "T" not in run["started_at"]


def test_recent_runs_duration_and_progress(monkeypatch):
    monkeypatch.setattr(svc.tasks, "get_recent_runs", lambda limit=10: [{
        "task_name": "Daily", "task_icon": "⚡", "status": "completed",
        "started_at": "2026-06-20T10:00:00", "finished_at": "2026-06-20T10:00:45",
        "steps_done": 2, "steps_total": 2, "status_message": "",
    }])
    [row] = svc.recent_runs()
    assert row["duration"] == "45s" and row["progress"] == "2/2"
    assert row["status"] == "completed"


def test_pending_approvals_data_maps(monkeypatch):
    monkeypatch.setattr(svc.tasks, "get_pending_approvals", lambda: [{
        "id": "a1", "resume_token": "tok", "task_name": "Daily", "task_icon": "⚡",
        "message": "allow shell?", "requested_at": "2026-06-20T10:00:00",
    }])
    [a] = svc.pending_approvals_data()
    assert a["resume_token"] == "tok" and a["message"] == "allow shell?"


def test_editor_state_new_vs_edit(monkeypatch):
    new = svc.editor_state("")
    assert new["is_new"] is True and new["prompts_text"] == ""


def test_editor_state_not_found():
    # get_task None (default stub) + a real id → not_found, not a blank editor
    state = svc.editor_state("ghost")
    assert state["not_found"] is True and state["is_new"] is False


def test_editor_state_edit_populates(monkeypatch):
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: _task())
    edit = svc.editor_state("t1")
    assert edit["is_new"] is False and edit["not_found"] is False
    assert edit["prompts_text"] == "summarize\nemail"
    assert edit["safety_mode"] == "approve"


# ── Save (create / update / validation) — *_from_kwargs core (RT6) ────────────

def test_save_create_parses_prompts(monkeypatch):
    captured: dict = {}
    monkeypatch.setattr(svc.tasks, "create_task",
                        lambda **kw: captured.update(kw) or "newid")
    result = svc.save_workflow_from_kwargs(
        name="Bot", prompts_text="  a  \nb\n", icon="🛠️",
        schedule="0 9 * * *", safety_mode="approve", enabled=True)
    assert result["ok"] is True
    assert captured["prompts"] == ["a", "b"]          # stripped, blanks dropped
    assert captured["safety_mode"] == "approve" and captured["enabled"] is True


def test_save_update_calls_update_task(monkeypatch):
    calls: list = []
    monkeypatch.setattr(svc.tasks, "update_task", lambda tid, **kw: calls.append((tid, kw)))
    result = svc.save_workflow_from_kwargs(task_id="t1", name="Bot", prompts_text="x")
    assert result["ok"] is True and calls[0][0] == "t1"
    assert calls[0][1]["prompts"] == ["x"]


def test_save_rejects_empty_name():
    assert svc.save_workflow_from_kwargs(name="   ")["ok"] is False


def test_save_clamps_bad_safety_mode(monkeypatch):
    captured: dict = {}
    monkeypatch.setattr(svc.tasks, "create_task", lambda **kw: captured.update(kw) or "x")
    svc.save_workflow_from_kwargs(name="Bot", safety_mode="EVIL")
    assert captured["safety_mode"] == "block"         # unknown → block


def test_save_normalizes_bare_cron(monkeypatch):
    captured: dict = {}
    monkeypatch.setattr(svc.tasks, "create_task", lambda **kw: captured.update(kw) or "x")
    svc.save_workflow_from_kwargs(name="Bot", schedule="0 9 * * *")
    # bare 5-field cron is auto-prefixed so the engine actually registers a job
    assert captured["schedule"] == "cron:0 9 * * *"


def test_save_accepts_prefixed_schedule(monkeypatch):
    captured: dict = {}
    monkeypatch.setattr(svc.tasks, "create_task", lambda **kw: captured.update(kw) or "x")
    svc.save_workflow_from_kwargs(name="Bot", schedule="daily:09:00")
    assert captured["schedule"] == "daily:09:00"


def test_save_rejects_bad_schedule():
    result = svc.save_workflow_from_kwargs(name="Bot", schedule="banana")
    assert result["ok"] is False and "Schedule" in result["message"]


def test_save_clears_blank_schedule(monkeypatch):
    captured: dict = {}
    monkeypatch.setattr(svc.tasks, "create_task", lambda **kw: captured.update(kw) or "x")
    svc.save_workflow_from_kwargs(name="Bot", schedule="")
    assert captured["schedule"] is None


# ── Run-now (off-loop, guards) ────────────────────────────────────────────────

def test_run_now_fires_background_off_loop(monkeypatch):
    calls: list = []
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: _task())
    monkeypatch.setattr(svc.tasks, "_prepare_task_thread", lambda t: calls.append(("prep", t["id"])) or "th1")
    monkeypatch.setattr(svc.tasks, "run_task_background",
                        lambda tid, thread, tools: calls.append(("run", tid, thread, tools)))
    monkeypatch.setattr(svc, "get_enabled_tools",
                        lambda: [type("T", (), {"name": "shell"})()])
    result = asyncio.run(svc.run_now("t1"))
    assert result["ok"] is True and "Started" in result["message"]
    assert calls[0] == ("prep", "t1")
    assert calls[1][1] == "t1" and calls[1][2] == "th1" and calls[1][3] == ["shell"]


def test_run_now_not_found():
    assert asyncio.run(svc.run_now("ghost"))["ok"] is False


def test_run_now_already_running_guard(monkeypatch):
    fired: list = []
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: _task())
    monkeypatch.setattr(svc.tasks, "get_running_task_thread", lambda tid: "th1")
    monkeypatch.setattr(svc.tasks, "run_task_background", lambda *a, **k: fired.append(1))
    result = asyncio.run(svc.run_now("t1"))
    assert result["ok"] is False and "running" in result["message"].lower()
    assert fired == []                                  # did not double-start


# ── stop / toggle / duplicate / delete / respond ─────────────────────────────

def test_stop_result_reflects_stop_task(monkeypatch):
    monkeypatch.setattr(svc.tasks, "stop_task", lambda tid: True)
    assert svc.stop("th1")["ok"] is True
    monkeypatch.setattr(svc.tasks, "stop_task", lambda tid: False)
    assert svc.stop("th1")["ok"] is False


def test_toggle_not_found():
    assert svc.toggle("ghost", True)["ok"] is False


def test_toggle_updates(monkeypatch):
    calls: list = []
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: _task())
    monkeypatch.setattr(svc.tasks, "update_task", lambda tid, **kw: calls.append(kw))
    assert svc.toggle("t1", False)["ok"] is True
    assert calls[0] == {"enabled": False}


def test_duplicate(monkeypatch):
    assert svc.duplicate("t1")["ok"] is True
    monkeypatch.setattr(svc.tasks, "duplicate_task", lambda tid: None)
    assert svc.duplicate("t1")["ok"] is False


def test_delete_not_found():
    assert svc.delete("ghost")["ok"] is False


def test_delete_calls_delete_task(monkeypatch):
    calls: list = []
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: _task())
    monkeypatch.setattr(svc.tasks, "delete_task", lambda tid: calls.append(tid))
    assert svc.delete("t1")["ok"] is True and calls == ["t1"]


def test_respond(monkeypatch):
    assert svc.respond("tok", True)["ok"] is True
    monkeypatch.setattr(svc.tasks, "respond_to_approval",
                        lambda token, approved, note="", source="web": False)
    assert svc.respond("tok", False)["ok"] is False


# ── Console form adapter (save_workflow(form) → *_from_kwargs core) ───────────

def test_save_workflow_form_adapter_decodes_form(monkeypatch):
    """The console adapter decodes a Starlette-ish form into the typed kwargs."""
    captured: dict = {}
    monkeypatch.setattr(svc.tasks, "create_task", lambda **kw: captured.update(kw) or "x")
    from row_bot.web.views import workflows as wf
    result = wf.save_workflow({
        "name": "Bot", "prompts": "  a  \nb\n", "icon": "🛠️",
        "schedule": "0 9 * * *", "safety_mode": "approve", "enabled": "on",
    })
    assert result["ok"] is True
    assert captured["prompts"] == ["a", "b"]
    assert captured["safety_mode"] == "approve" and captured["enabled"] is True  # _bool("on")


# ── Integration via httpx.ASGITransport ───────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    from row_bot.web import readiness
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps",
                        lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def test_workflows_area_renders_list(console_app, monkeypatch):
    monkeypatch.setattr(svc.tasks, "list_tasks", lambda: [_task()])
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/workflows")
    body = asyncio.run(go()).text
    assert "Workflows" in body and "+ New workflow" in body
    assert "Daily digest" in body                     # row rendered
    assert "schedule · 0 9 * * *" in body             # trigger label surfaced
    assert "Run history" in body                      # live section present


def test_live_poll_trigger_only_when_active(console_app, monkeypatch):
    # Idle: no poll trigger.
    async def idle():
        async with _client(console_app) as c:
            return await c.get("/area/workflows/live")
    idle_body = asyncio.run(idle()).text
    assert "every 10s" not in idle_body
    # Active: poll trigger present + Active runs section.
    monkeypatch.setattr(svc.tasks, "get_running_tasks", lambda: {
        "th1": {"task_id": "t1", "name": "Daily", "icon": "⚡", "step": 1,
                "total": 3, "step_label": "x", "started_at": "2026-06-20T10:00:00"}})
    async def active():
        async with _client(console_app) as c:
            return await c.get("/area/workflows/live")
    active_body = asyncio.run(active()).text
    assert "every 10s" in active_body and "Active runs" in active_body


def test_editor_new_renders(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/workflows/new")
    body = asyncio.run(go()).text
    assert "New workflow" in body and "safety_mode" in body and "Prompts" in body


def test_run_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/workflows/run", data={"task_id": "t1"})
    assert asyncio.run(go()).status_code == 403


def test_run_with_csrf_starts(console_app, monkeypatch):
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: _task())

    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/workflows/run", data={"task_id": "t1"},
                                headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert "Started" in resp.text                       # flash surfaced


# ── Phase 5: Option D — every navigation GET returns the full shell ──────────
# main/new/edit are navigation views: Option D collapses the htmx-vs-full split
# (both paths now return the full shell: stylesheet + #console wrapping content).
# /area/workflows/live is NOT a navigation view — it is a self-poll endpoint
# (templates/console/workflows/_live.html GETs it every 10s into #wf-live and
# swaps outerHTML). It returns ONLY its fragment, never the shell — so it is
# excluded from the full-shell parametrize and given its own fragment test below.

_TOKENS_CSS = '<link rel="stylesheet" href="/static/css/tokens.css">'

_WF_FULL_CASES = [
    ("/area/workflows/main", "Run history"),
    ("/area/workflows/new", "New workflow"),
]


@pytest.mark.parametrize("url,marker", _WF_FULL_CASES)
def test_workflows_get_returns_full_shell(console_app, url, marker):
    # HX-Request asserted to lock the Option D contract (no is_htmx branching).
    async def go():
        async with _client(console_app) as c:
            return await c.get(url, headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert marker in body
    assert _TOKENS_CSS in body and 'id="console"' in body


def test_workflows_edit_route_renders_full_shell(console_app, monkeypatch):
    # Edit needs an existing task so the editor renders populated.
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: _task())
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/workflows/edit?id=t1", headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert "Daily digest" in body  # task name rendered in the editor
    assert _TOKENS_CSS in body and 'id="console"' in body


def test_workflows_live_poll_returns_fragment_only(console_app, monkeypatch):
    # /area/workflows/live is a poll endpoint, not a navigation view: the live
    # panel (templates/console/workflows/_live.html) self-polls it every 10s and
    # swaps its outerHTML into #wf-live. It returns ONLY its fragment — never
    # the shell document (no stylesheet, no #console). There is no nav link to
    # it; this is the one documented exception to the Option D full-page rule.
    monkeypatch.setattr(svc.tasks, "get_running_tasks", lambda: {
        "th1": {"task_id": "t1", "name": "Daily", "icon": "⚡", "step": 1,
                "total": 3, "step_label": "x", "started_at": "2026-06-20T10:00:00"}})
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/workflows/live", headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert 'id="wf-live"' in body       # the fragment root it swaps into
    assert "Active runs" in body         # live panel content rendered
    assert _TOKENS_CSS not in body       # NOT a full document
    assert 'id="console"' not in body    # NOT the shell
