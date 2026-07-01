"""``/api/v1/workflows*`` reads (Phase 5) + writes (Phase 6) — JWT-gated.

REST twins of the HTMX workflows area. Read handlers map the pure data funcs
from ``row_bot.services.workflows`` to response models; write handlers call the
lifted mutators (``save_workflow_from_kwargs`` / ``run_now`` / ``stop`` /
``toggle`` / ``duplicate`` / ``respond``) and surface their ``{"ok","message"}``
dicts as :class:`ActionResponse` — no new business logic, the running func is
the parity oracle (RT11).

Sync mutators are plain ``def`` (FastAPI threadpool); ``run_now`` is ``async def``
(``asyncio.to_thread``) — RT10 (never block the loop, never hand-wrap a sync
func). Every handler is wrapped in :func:`to_api_exception` so an unexpected
raise is a JSON 500, not Starlette's HTML 500 (RT17); deliberate 4xx/409/428 are
``HTTPException`` and pass through verbatim.

Destructive **workflow delete** is gated behind a two-step ``:prepare`` /
``:execute`` confirm token (Deep Review D5 / RT1) — the server had no confirm
gate before (the console relied on a client-side ``hx-confirm`` JS prompt).
``POST /workflows/{id}:prepare`` mints a ≤60s single-use token + impact;
``DELETE /workflows/{id}`` consumes it via the ``X-Confirm-Token`` header.

Lives on the protected router, so ``require_api_auth`` gates every route (RT5).
``/workflows/runs/live`` is the prime SSE candidate (Phase 7); until then it is a
poll endpoint returning the same payload the console polls every 10s.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status

from row_bot.api import confirm_store
from row_bot.api.deps import require_api_auth
from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.workflows import (
    ActionResponse,
    ConfirmImpact,
    ConfirmResponse,
    LiveRunsResponse,
    WorkflowEditorState,
    WorkflowSaveRequest,
    WorkflowToggleRequest,
    WorkflowsListResponse,
)
from row_bot.services import workflows

router = APIRouter(tags=["workflows"])

_CONFIRM_HEADER = "X-Confirm-Token"
_WORKFLOW_DELETE_OP = "workflow:delete"


def _subject(claims: dict) -> str:
    """JWT subject for binding a confirm token to the operator that prepared it."""
    return claims.get("sub") or "operator"


def _action(result: dict) -> ActionResponse:
    return ActionResponse(
        ok=bool(result.get("ok")), message=str(result.get("message", ""))
    )


def _raise_if_failed(result: dict) -> ActionResponse:
    """Map a service ``{ok,message}`` result: ok→200 body, else HTTP 400 + message."""
    if not result.get("ok"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(result.get("message", "request failed")),
        )
    return _action(result)


# ── Reads ─────────────────────────────────────────────────────────────────────


@router.get(
    "/workflows",
    response_model=WorkflowsListResponse,
    summary="List workflows + live flags.",
)
@to_api_exception
def list_workflows() -> WorkflowsListResponse:
    return WorkflowsListResponse(**workflows.workflows_data())


@router.get(
    "/workflows/runs/live",
    response_model=LiveRunsResponse,
    summary="Live-poll payload: active runs, recent history, pending approvals.",
)
@to_api_exception
def live_runs() -> LiveRunsResponse:
    return LiveRunsResponse(**workflows.live_data())


@router.get(
    "/workflows/new",
    response_model=WorkflowEditorState,
    summary="Blank editor form state for a new workflow.",
)
@to_api_exception
def new_workflow() -> WorkflowEditorState:
    return WorkflowEditorState(**workflows.editor_state(""))


@router.get(
    "/workflows/{task_id}/editor",
    response_model=WorkflowEditorState,
    summary="Editor form state for an existing workflow id.",
)
@to_api_exception
def edit_workflow(task_id: str) -> WorkflowEditorState:
    return WorkflowEditorState(**workflows.editor_state(task_id))


# ── Writes ────────────────────────────────────────────────────────────────────


@router.post(
    "/workflows",
    response_model=ActionResponse,
    summary="Create or update a workflow (update when task_id is present).",
)
@to_api_exception
def save_workflow(body: WorkflowSaveRequest) -> ActionResponse:
    result = workflows.save_workflow_from_kwargs(
        task_id=body.task_id,
        name=body.name,
        prompts_text=body.prompts,
        icon=body.icon,
        description=body.description,
        schedule=body.schedule,
        safety_mode=body.safety_mode,
        enabled=body.enabled,
    )
    return _raise_if_failed(result)


@router.post(
    "/workflows/runs/{thread_id}:stop",
    response_model=ActionResponse,
    summary="Request a running workflow to stop.",
)
@to_api_exception
def stop_run(thread_id: str) -> ActionResponse:
    return _raise_if_failed(workflows.stop(thread_id))


@router.post(
    "/workflows/runs/{resume_token}:approve",
    response_model=ActionResponse,
    summary="Approve a pending run-step approval.",
)
@to_api_exception
def approve_run(resume_token: str) -> ActionResponse:
    return _raise_if_failed(workflows.respond(resume_token, True))


@router.post(
    "/workflows/runs/{resume_token}:deny",
    response_model=ActionResponse,
    summary="Deny a pending run-step approval.",
)
@to_api_exception
def deny_run(resume_token: str) -> ActionResponse:
    return _raise_if_failed(workflows.respond(resume_token, False))


@router.post(
    "/workflows/{task_id}:run",
    response_model=ActionResponse,
    summary="Start a workflow run now.",
)
@to_api_exception
async def run_workflow(task_id: str) -> ActionResponse:
    return _raise_if_failed(await workflows.run_now(task_id))


@router.post(
    "/workflows/{task_id}:toggle",
    response_model=ActionResponse,
    summary="Enable or disable a workflow.",
)
@to_api_exception
def toggle_workflow(task_id: str, body: WorkflowToggleRequest) -> ActionResponse:
    return _raise_if_failed(workflows.toggle(task_id, body.enabled))


@router.post(
    "/workflows/{task_id}:duplicate",
    response_model=ActionResponse,
    summary="Duplicate a workflow.",
)
@to_api_exception
def duplicate_workflow(task_id: str) -> ActionResponse:
    return _raise_if_failed(workflows.duplicate(task_id))


# ── Gated destructive delete (:prepare / :execute, D5/RT1) ────────────────────


@router.post(
    "/workflows/{task_id}:prepare",
    response_model=ConfirmResponse,
    summary="Prepare to delete a workflow — returns a short-lived confirm token + impact.",
)
@to_api_exception
def prepare_delete_workflow(
    task_id: str, claims: dict = Depends(require_api_auth)
) -> ConfirmResponse:
    state = workflows.editor_state(task_id)
    if state["not_found"]:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Workflow not found."
        )
    impact = ConfirmImpact(
        name=state["name"],
        message=f"Permanently delete workflow “{state['name']}”. This cannot be undone.",
    )
    rec = confirm_store.prepare(
        op=_WORKFLOW_DELETE_OP,
        target_id=task_id,
        subject=_subject(claims),
        impact=impact.model_dump(),
    )
    return ConfirmResponse(
        confirm_token=rec["confirm_token"],
        op=rec["op"],
        target_id=rec["target_id"],
        expires_at=rec["expires_at"],
        ttl=rec["ttl"],
        impact=impact,
    )


@router.delete(
    "/workflows/{task_id}",
    response_model=ActionResponse,
    summary="Delete a workflow (requires a confirm token from :prepare).",
)
@to_api_exception
def delete_workflow(
    task_id: str,
    request: Request,
    claims: dict = Depends(require_api_auth),
) -> ActionResponse:
    token = request.headers.get(_CONFIRM_HEADER, "")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="confirmation required: POST /workflows/{id}:prepare first",
        )
    out = confirm_store.execute(
        op=_WORKFLOW_DELETE_OP,
        target_id=task_id,
        subject=_subject(claims),
        token=token,
        run=lambda: workflows.delete(task_id),
    )
    if out["status"] == "rejected":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"invalid or expired confirm token: {out['reason']}",
        )
    # executed or replayed → idempotent 200 with the (cached) result.
    return _action(out["result"])
