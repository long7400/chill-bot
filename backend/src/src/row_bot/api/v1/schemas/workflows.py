"""Pydantic contracts for the ``GET /api/v1/workflows*`` reads (Phase 5) and the
``POST/PATCH/DELETE`` writes (Phase 6).

Read shapes are driven from **live** ``row_bot.services.workflows`` calls (RT11 —
the parity oracle is the running data func, not an inferred literal), then
frozen as response models so the OpenAPI spec + the HTMX area + downstream
clients share one truth. Every read field below is produced unconditionally by
the lifted data func, so no ``Optional`` is needed; the REST body is the same
resource state the Jinja templates render.

Write bodies mirror the console editor form fields; the mutator funcs return the
``{"ok", "message"}`` dict the HTMX ``action_fragment`` rendered, surfaced here as
:class:`ActionResponse`. The destructive workflow delete is gated behind a
two-step ``:prepare`` / ``:execute`` confirm token (Deep Review D5 / RT1) whose
``:prepare`` body is :class:`ConfirmResponse`.
"""

from __future__ import annotations

from pydantic import BaseModel


class WorkflowRow(BaseModel):
    """One workflow in the list (mirrors ``services.workflows._task_row``)."""

    id: str
    name: str
    icon: str
    description: str
    enabled: bool
    trigger: str
    step_count: int
    safety_mode: str
    last_status: str


class WorkflowsListResponse(BaseModel):
    """``GET /api/v1/workflows`` body — the list view + live flags."""

    rows: list[WorkflowRow]
    global_mode: str
    has_active: bool
    has_pending: bool


class ActiveRun(BaseModel):
    """An in-flight run surfaced by the live-poll payload."""

    thread_id: str
    task_id: str
    name: str
    icon: str
    progress: str
    step_label: str
    started_at: str


class RecentRun(BaseModel):
    """A recent run-history entry."""

    task_name: str
    task_icon: str
    status: str
    started_at: str
    duration: str
    progress: str
    message: str


class PendingApproval(BaseModel):
    """A pending run-step approval awaiting operator respond."""

    id: str
    resume_token: str
    task_name: str
    task_icon: str
    message: str
    requested_at: str


class LiveRunsResponse(BaseModel):
    """``GET /api/v1/workflows/runs/live`` body — the live-poll payload."""

    active: list[ActiveRun]
    history: list[RecentRun]
    approvals: list[PendingApproval]
    has_active: bool
    has_pending: bool


class WorkflowEditorState(BaseModel):
    """``GET /api/v1/workflows/new`` and ``/{id}/editor`` body — form state.

    ``is_new`` is True for the blank editor; ``not_found`` is True when the id
    does not resolve (the editor refuses to render a blank form Save would
    silently no-op against — mirrors ``services.workflows.editor_state``).
    """

    task_id: str
    name: str
    icon: str
    description: str
    prompts_text: str
    schedule: str
    safety_mode: str
    enabled: bool
    is_new: bool
    not_found: bool
    icons: list[str]


# ── Writes (Phase 6) ─────────────────────────────────────────────────────────


class ActionResponse(BaseModel):
    """``{"ok", "message"}`` — mirrors the console ``action_fragment`` result.

    Every mutating endpoint returns this. A ``False`` ``ok`` is a client-visible
    outcome the operator should see (e.g. "Workflow not found.", "Already
    running."), mapped to HTTP 400 on non-gated writes; the gated delete returns
    the body verbatim on ``executed``/``replayed`` (idempotent).
    """

    ok: bool
    message: str


class WorkflowSaveRequest(BaseModel):
    """Body for ``POST /api/v1/workflows`` (create, or update when task_id set).

    Fields match the editor form one-for-one; ``prompts`` is the multiline text
    the core splits into steps (the same split the console performs).
    """

    task_id: str = ""
    name: str
    prompts: str = ""
    icon: str = "⚡"
    description: str = ""
    schedule: str = ""
    safety_mode: str = "block"
    enabled: bool = True


class WorkflowToggleRequest(BaseModel):
    """Body for ``POST /api/v1/workflows/{id}:toggle``."""

    enabled: bool


class ConfirmImpact(BaseModel):
    """Human-readable impact summary shown to the operator before executing."""

    name: str
    message: str


class ConfirmResponse(BaseModel):
    """``:prepare`` body — a short-lived confirm token + the impact to confirm.

    The client re-sends ``confirm_token`` in the ``X-Confirm-Token`` header on
    the guarded request (``DELETE /workflows/{id}``) within ``ttl`` seconds.
    """

    confirm_token: str
    op: str
    target_id: str
    expires_at: float
    ttl: int
    impact: ConfirmImpact | None = None
