"""Workflow read-data helpers (RT14 lift from ``web/views/workflows.py``).

Pure projections over the task engine (``row_bot.tasks``) — the list view, the
live-poll payload (active runs + recent history + pending approvals), and the
editor form state. Both the HTMX workflows area and the ``/api/v1/workflows``
read routers import these, so the console can be torn down (sub-project #3)
without taking the API's data layer with it (Deep Review D4).

Nothing here touches the console, Jinja, or a ``Request``; the functions return
plain dicts the REST schemas map and the Jinja templates render. The task engine
itself is a pure SQLite + APScheduler module (red-team A2), so these are
sync-blocking — REST routes declare them plain ``def`` and let FastAPI's
threadpool carry the I/O off the event loop (RT10).
"""

from __future__ import annotations

import asyncio
import logging

from row_bot import tasks
from row_bot.tools.registry import get_enabled_tools

logger = logging.getLogger(__name__)

_HISTORY_LIMIT = 15
# Icon picker for the editor (matches the skills fallback).
_ICON_OPTIONS = ["⚡", "📝", "🔍", "🛠️", "🎯", "📅", "📈", "🔔", "🧪", "📦"]


def _describe_trigger(t: dict) -> str:
    """Human label for how a workflow fires (schedule / at / trigger / manual)."""
    if t.get("schedule"):
        return f"schedule · {t['schedule']}"
    if t.get("at"):
        return f"at · {(t['at'] or '')[:16].replace('T', ' ')}"
    trig = t.get("trigger")
    if isinstance(trig, dict) and trig.get("type"):
        return f"trigger · {trig['type']}"
    return "manual"


def _duration(start_iso: str | None, end_iso: str | None) -> str:
    """Render a run duration from two ISO timestamps (best-effort)."""
    from datetime import datetime

    try:
        if not (start_iso and end_iso):
            return ""
        delta = datetime.fromisoformat(end_iso) - datetime.fromisoformat(start_iso)
        secs = int(delta.total_seconds())
        if secs < 0:
            return ""
        if secs < 60:
            return f"{secs}s"
        return f"{secs // 60}m {secs % 60}s"
    except Exception:
        return ""


def _task_row(t: dict) -> dict:
    steps = t.get("steps") or []
    prompts = t.get("prompts") or []
    return {
        "id": t.get("id", ""),
        "name": t.get("name", "(unnamed)"),
        "icon": t.get("icon", "⚡"),
        "description": t.get("description", ""),
        "enabled": bool(t.get("enabled", True)),
        "trigger": _describe_trigger(t),
        "step_count": len(steps) if steps else len(prompts),
        "safety_mode": tasks.get_task_approval_mode(t),
        "last_status": t.get("last_status") or "",
    }


def workflows_data() -> dict:
    """Pure: the workflows list + global approval mode + live flags."""
    rows = [_task_row(t) for t in tasks.list_tasks()]
    has_active = bool(tasks.get_running_tasks())
    has_pending = bool(tasks.get_pending_approvals())
    return {
        "rows": rows,
        "global_mode": tasks.get_global_approval_mode(),
        "has_active": has_active,
        "has_pending": has_pending,
    }


def active_runs() -> list[dict]:
    """In-memory active runs (thread_id-keyed) flattened to a render list."""
    out = []
    for thread_id, info in tasks.get_running_tasks().items():
        total = info.get("total", 0) or 0
        step = info.get("step", 0) or 0
        out.append({
            "thread_id": thread_id,
            "task_id": info.get("task_id", ""),
            "name": info.get("name", "?"),
            "icon": info.get("icon", "⚡"),
            "progress": (f"{step}/{total}" if total else f"{step}"),
            "step_label": info.get("step_label", ""),
            "started_at": (info.get("started_at") or "")[:19].replace("T", " "),
        })
    return out


def recent_runs(limit: int = _HISTORY_LIMIT) -> list[dict]:
    out = []
    for r in tasks.get_recent_runs(limit=limit):
        total = r.get("steps_total", 0) or 0
        done = r.get("steps_done", 0) or 0
        out.append({
            "task_name": r.get("task_name") or "(deleted)",
            "task_icon": r.get("task_icon") or "⚡",
            "status": r.get("status") or "",
            "started_at": (r.get("started_at") or "")[:19].replace("T", " "),
            "duration": _duration(r.get("started_at"), r.get("finished_at")),
            "progress": (f"{done}/{total}" if total else ""),
            "message": r.get("status_message") or "",
        })
    return out


def pending_approvals_data() -> list[dict]:
    out = []
    for a in tasks.get_pending_approvals():
        out.append({
            "id": a.get("id", ""),
            "resume_token": a.get("resume_token", ""),
            "task_name": a.get("task_name") or "(deleted)",
            "task_icon": a.get("task_icon") or "⚡",
            "message": a.get("message") or "",
            "requested_at": (a.get("requested_at") or "")[:19].replace("T", " "),
        })
    return out


def editor_state(task_id: str) -> dict:
    """Form state for the editor (empty when task_id is blank → new)."""
    if not task_id:
        return {
            "task_id": "", "name": "", "icon": "⚡", "description": "",
            "prompts_text": "", "schedule": "",
            "safety_mode": tasks.get_global_approval_mode(),
            "enabled": True, "is_new": True, "not_found": False, "icons": _ICON_OPTIONS,
        }
    t = tasks.get_task(task_id)
    if not t:
        # Unknown id (e.g. deleted between load and edit): refuse rather than
        # render a blank editor that Save would silently no-op against.
        return {
            "task_id": task_id, "name": "", "icon": "⚡", "description": "",
            "prompts_text": "", "schedule": "", "safety_mode": "block",
            "enabled": True, "is_new": False, "not_found": True, "icons": _ICON_OPTIONS,
        }
    prompts = t.get("prompts") or []
    icons = list(_ICON_OPTIONS)
    if t.get("icon") and t["icon"] not in icons:
        icons.insert(0, t["icon"])
    return {
        "task_id": task_id,
        "name": t.get("name", ""),
        "icon": t.get("icon", "⚡"),
        "description": t.get("description", ""),
        "prompts_text": "\n".join(prompts),
        "schedule": t.get("schedule") or "",
        "safety_mode": tasks.get_task_approval_mode(t),
        "enabled": bool(t.get("enabled", True)),
        "is_new": False,
        "not_found": False,
        "icons": icons,
    }


def live_data() -> dict:
    """Live-poll payload: active runs, recent history, pending approvals."""
    return {
        "active": active_runs(),
        "history": recent_runs(),
        "approvals": pending_approvals_data(),
        "has_active": bool(tasks.get_running_tasks()),
        "has_pending": bool(tasks.get_pending_approvals()),
    }


# ── Write operations ─────────────────────────────────────────────────────────
# Lifted from ``web/views/workflows.py`` (RT6/D4). The form-decoding-free
# ``*_from_kwargs`` core is what the REST handlers call; the console view keeps a
# thin ``save_workflow(form)`` adapter over ``save_workflow_from_kwargs`` and
# re-exports the primitive mutators so its routes resolve unchanged. Nothing
# here touches Jinja or a ``Request`` — pure projections over the task engine.

_APPROVAL_MODES = ("block", "approve", "allow_all")
# Accepted schedule prefixes (the engine's ``_parse_schedule`` native forms).
_SCHEDULE_PREFIXES = ("daily:", "weekly:", "interval:", "interval_minutes:", "cron:")


def _normalize_schedule(raw) -> tuple[str | None, str]:
    """Validate + normalize an editor schedule string.

    Accepts the engine's prefixed forms (``daily:HH:MM``, ``weekly:DAY:HH:MM``,
    ``interval:HOURS``, ``interval_minutes:MINS``, ``cron:EXPR``) OR a bare
    5-field cron expression (auto-prefixed with ``cron:``). Empty clears the
    schedule. Returns ``(normalized_or_None, error_message)`` — a non-empty
    error means the value is rejected before it reaches the engine (otherwise a
    malformed schedule would be stored and silently never fire — the engine's
    ``_parse_schedule`` returns None for anything it cannot parse).
    """
    value = (raw or "").strip()
    if not value:
        return None, ""
    if not value.lower().startswith(_SCHEDULE_PREFIXES):
        if len(value.split()) == 5:                     # bare 5-field cron
            value = f"cron:{value}"
        else:
            return None, (
                "Schedule must be daily:HH:MM, weekly:DAY:HH:MM, interval:HOURS, "
                "interval_minutes:MINS, cron:EXPR, or a 5-field cron expression."
            )
    if tasks._parse_schedule(value) is None:
        return None, f"Invalid schedule: {value}"
    return value, ""


def save_workflow_from_kwargs(
    *,
    task_id: str = "",
    name: str = "",
    prompts_text: str = "",
    icon: str = "⚡",
    description: str = "",
    schedule: str | None = None,
    safety_mode: str = "block",
    enabled: bool = False,
) -> dict:
    """Create or update a workflow from typed fields (id present → update).

    The form-decoding-free core of the old ``save_workflow(form)``: the HTMX
    console form adapter and the REST ``POST /workflows`` handler both build
    these kwargs, so validation + normalization live here once (RT6).
    """
    name = (name or "").strip()
    if not name:
        return {"ok": False, "message": "Name is required."}
    prompts = [p.strip() for p in (prompts_text or "").splitlines() if p.strip()]
    icon = (icon or "⚡").strip() or "⚡"
    description = (description or "").strip()
    schedule_norm, sched_err = _normalize_schedule(schedule)
    if sched_err:
        return {"ok": False, "message": sched_err}
    safety_mode = safety_mode if safety_mode in _APPROVAL_MODES else "block"
    tid = (task_id or "").strip()
    try:
        if tid:
            tasks.update_task(
                tid, name=name, icon=icon, description=description,
                prompts=prompts, schedule=schedule_norm,
                safety_mode=safety_mode, enabled=bool(enabled),
            )
            return {"ok": True, "message": f"Saved “{name}”."}
        tasks.create_task(
            name=name, prompts=prompts, description=description, icon=icon,
            schedule=schedule_norm, safety_mode=safety_mode, enabled=bool(enabled),
        )
        return {"ok": True, "message": f"Created “{name}”."}
    except Exception as exc:
        logger.warning("save_workflow failed: %s", exc)
        return {"ok": False, "message": f"Save failed: {exc}"}


def _run_now(task_id: str) -> tuple[bool, str]:
    """Sync run-now (called off-loop): canonical thread prep + background fire."""
    t = tasks.get_task(task_id)
    if not t:
        return False, "Workflow not found."
    if tasks.get_running_task_thread(task_id):
        return False, "Already running."
    enabled_tools = [tool.name for tool in get_enabled_tools()]
    thread_id = tasks._prepare_task_thread(t)
    tasks.run_task_background(task_id, thread_id, enabled_tools)
    return True, f"Started “{t.get('name', 'workflow')}”."


async def run_now(task_id: str) -> dict:
    ok, msg = await asyncio.to_thread(_run_now, task_id)
    return {"ok": ok, "message": msg}


def stop(thread_id: str) -> dict:
    if not thread_id:
        return {"ok": False, "message": "Missing run."}
    if tasks.stop_task(thread_id):
        return {"ok": True, "message": "Stop requested."}
    return {"ok": False, "message": "Run already finished."}


def toggle(task_id: str, enabled: bool) -> dict:
    if not tasks.get_task(task_id):
        return {"ok": False, "message": "Workflow not found."}
    tasks.update_task(task_id, enabled=bool(enabled))
    return {"ok": True, "message": f"{'Enabled' if enabled else 'Disabled'}."}


def duplicate(task_id: str) -> dict:
    new_id = tasks.duplicate_task(task_id) if task_id else None
    if not new_id:
        return {"ok": False, "message": "Could not duplicate."}
    return {"ok": True, "message": "Duplicated."}


def delete(task_id: str) -> dict:
    """Delete a workflow. The REST surface gates this behind a confirm token
    (:prepare/:execute); this core performs the actual removal (RT1/D5)."""
    if not task_id or not tasks.get_task(task_id):
        return {"ok": False, "message": "Workflow not found."}
    tasks.delete_task(task_id)
    return {"ok": True, "message": "Deleted."}


def respond(token: str, approved: bool) -> dict:
    if not token:
        return {"ok": False, "message": "Missing approval."}
    if tasks.respond_to_approval(token, approved, source="web"):
        return {"ok": True, "message": "Approved." if approved else "Denied."}
    return {"ok": False, "message": "Approval already resolved or expired."}
