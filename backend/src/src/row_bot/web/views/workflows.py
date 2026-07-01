"""Workflows area (Phase 7a) — the task/workflow management console.

This is a NEW area (red-team A5): there was no ``Workflows`` settings tab to
port, so the bar is a FEATURE gate (author / run / history works), not parity
against a nonexistent tab. The engine itself already exists and is fully
functional in ``row_bot.tasks`` ("task" and "workflow" are aliases) — it is a
pure SQLite + APScheduler module with ZERO ``AppState`` / ``ui.*`` coupling, so
every handler below reads/writes through it directly (red-team A2 honored).

Security — red-team S7 / #8 ("workflow run = unauth RCE via shell"):
The runner NEVER calls ``subprocess`` itself; it drives the LangGraph agent via
``invoke_agent``. Shell execution lives only in ``shell_tool.run_command`` and is
reached solely when the agent elects the shell tool during a ``prompt`` step —
and THAT path is already gated by the task's ``safety_mode``
(``block`` / ``approve`` / ``allow_all``) plus LangGraph tool interrupts that
pause the run for a human approval. So a console RUN is not unauth RCE: it is the
same trust level as the existing "Run now" buttons, on an operator-only,
loopback + session-cookie + CSRF console. We still gate RUN behind an
``hx-confirm`` and surface each task's effective ``safety_mode`` so the operator
sees the gate before running. The pending-approvals panel exposes the same
approve/deny the channels offer.

Deferred bespoke (flagged): the full visual step-builder (condition / approval /
subtask / notify step types, Mermaid preview, variable-insert menus), the trigger
wizard, one-shot ``at`` / ``notify_only`` authoring, webhook-secret management UI,
and the tools_override / skills_override / model_override pickers. The basic
editor authors prompt-list workflows (steps are auto-derived from prompts by the
engine). Schedule strings are validated + normalized to the engine's prefixed
forms (bare 5-field cron is auto-prefixed) so a malformed schedule is rejected
rather than stored and silently never fired.
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.services.workflows import (  # RT14 lift: read + write funcs in services/
    active_runs,  # noqa: F401 — re-exported so wf.<name> call sites/tests resolve
    delete,  # noqa: F401
    duplicate,  # noqa: F401
    editor_state,
    live_data,
    pending_approvals_data,  # noqa: F401 — re-exported
    recent_runs,  # noqa: F401 — re-exported
    respond,  # noqa: F401
    run_now,  # noqa: F401
    save_workflow_from_kwargs,
    stop,  # noqa: F401
    toggle,  # noqa: F401
    workflows_data,
)

from row_bot.web.console import _templates, shell_response, action_fragment


def _bool(value) -> bool:
    """Form-only helper: coerce a checkbox-ish value to bool (routes use it)."""
    return str(value).lower() in ("on", "true", "1", "yes")


# Read data helpers (workflows_data / active_runs / recent_runs /
# pending_approvals_data / editor_state / live_data) live in
# ``row_bot.services.workflows`` (RT14 lift). They are re-exported above so the
# existing ``wf.<name>`` call sites + tests keep resolving, and the stubs tests
# place on ``wf.tasks`` still apply because ``services.workflows`` shares the
# same ``row_bot.tasks`` module object.


# ── Write operations ─────────────────────────────────────────────────────────
# Primitive mutators (run_now / stop / toggle / duplicate / delete / respond)
# and the save core (save_workflow_from_kwargs) live in ``row_bot.services.workflows``
# (RT6/D4 lift) and are re-exported above. Only the form-coupled console adapter
# stays here: it decodes the Starlette form into the typed kwargs the core takes,
# so the REST handler and the console share one validation path.

def save_workflow(form) -> dict:
    """Console editor-form adapter → ``save_workflow_from_kwargs`` core (RT6)."""
    return save_workflow_from_kwargs(
        task_id=form.get("task_id"),
        name=form.get("name"),
        prompts_text=form.get("prompts"),
        icon=form.get("icon"),
        description=form.get("description"),
        schedule=form.get("schedule"),
        safety_mode=form.get("safety_mode"),
        enabled=_bool(form.get("enabled")),
    )


# ── Rendering ────────────────────────────────────────────────────────────────

def _main_ctx(request: Request, **extra) -> dict:
    """Context for the list+live fragment (the #wf-main swap target)."""
    from row_bot.web.console import console_context

    ctx = console_context(request, area="workflows")
    ctx.update(workflows_data())  # rows, global_mode, has_active, has_pending
    ctx.update(live_data())       # active, history, approvals (services.workflows)
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    """Full area page: section header + #wf-main (list + live) inline."""
    return _templates.get_template("console/workflows/workflows.html").render(**_main_ctx(request, **extra))


def render_main(request: Request, **extra) -> str:
    """List + live fragment — the swap target for every action + editor cancel."""
    return _templates.get_template("console/workflows/_main.html").render(**_main_ctx(request, **extra))


def render_live(request: Request) -> str:
    """Polling fragment: active runs + recent history + pending approvals.

    Only emits its own poll trigger while there is live activity (an active run
    or a pending approval), so idle consoles do not poll at all (red-team risk
    note). The trigger self-corrects: the moment activity clears, a poll returns
    this fragment without the trigger and polling stops.
    """
    from row_bot.web.console import console_context

    ctx = console_context(request, area="workflows")
    ctx.update(live_data())
    return _templates.get_template("console/workflows/_live.html").render(**ctx)


def render_editor(request: Request, task_id: str) -> str:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="workflows")
    ctx.update(editor_state(task_id))
    return _templates.get_template("console/workflows/_editor.html").render(**ctx)


# ── Route handlers ───────────────────────────────────────────────────────────

async def main_route(request: Request) -> HTMLResponse:
    return shell_response(request, area="workflows", content_html=render_main(request))


async def live_route(request: Request) -> HTMLResponse:
    # Poll endpoint, not a navigation view: the live panel (inline in _main) polls
    # this every 10s while runs are active and swaps itself. It must return the
    # bare fragment, never the shell (a full page here would nest the shell).
    return HTMLResponse(render_live(request))


async def new_route(request: Request) -> HTMLResponse:
    return shell_response(request, area="workflows", content_html=render_editor(request, ""))


async def edit_route(request: Request) -> HTMLResponse:
    task_id = request.query_params.get("id", "")
    return shell_response(request, area="workflows", content_html=render_editor(request, task_id))


async def save_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_workflow(form)
    return HTMLResponse(action_fragment(request, render_main, result))


async def run_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = await run_now((form.get("task_id") or "").strip())
    return HTMLResponse(action_fragment(request, render_main, result))


async def stop_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = stop((form.get("thread_id") or "").strip())
    return HTMLResponse(action_fragment(request, render_main, result))


async def toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle((form.get("task_id") or "").strip(), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_main, result))


async def duplicate_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = duplicate((form.get("task_id") or "").strip())
    return HTMLResponse(action_fragment(request, render_main, result))


async def delete_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = delete((form.get("task_id") or "").strip())
    return HTMLResponse(action_fragment(request, render_main, result))


async def approve_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = respond((form.get("resume_token") or "").strip(), True)
    return HTMLResponse(action_fragment(request, render_main, result))


async def deny_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = respond((form.get("resume_token") or "").strip(), False)
    return HTMLResponse(action_fragment(request, render_main, result))
