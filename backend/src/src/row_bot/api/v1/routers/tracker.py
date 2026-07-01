"""``/api/v1/tracker*`` read + gated destructive write (Phase 6, slice 2) — JWT-gated.

REST twin of the HTMX tracker sub-tab. The read maps the console view's
``tracker_data`` to a response model. The single genuinely-irreversible tracker
op (Deep Review D5) — **clear-all** (drops every tracker + every entry from the
LOCAL-ONLY sqlite store) — is gated behind the two-step ``:prepare`` /
``:execute`` confirm token reused from the workflows slice.

Unlike the documents router, the tracker destructive service func is a plain
sync ``def`` (it does quick sqlite DELETEs, no blocking model work), so the
execute route uses the sync :func:`confirm_store.execute` and is a plain ``def``
handler (FastAPI threadpool — RT10).

The data func is view-coupled (it lazy-imports the tracker tool in-func), so the
lift to ``services/`` is deferred to the Phase 8 teardown; the import is deferred
to the handler so mounting the API does not pull the console.

Lives on the protected router, so ``require_api_auth`` gates every route (RT5).
The gated routes additionally inject ``claims`` to bind the confirm token to the
operator that prepared it.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status

from row_bot.api import confirm_store
from row_bot.api.deps import require_api_auth
from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.tracker import TrackerDataResponse
from row_bot.api.v1.schemas.workflows import (
    ActionResponse,
    ConfirmImpact,
    ConfirmResponse,
)

router = APIRouter(tags=["tracker"])

_CONFIRM_HEADER = "X-Confirm-Token"
_TARGET_ALL = "*"  # global op; the (op, target) bind is by op, target is a sentinel
_CLEAR_ALL_OP = "tracker:clear-all"

_IMPACT = ConfirmImpact(
    name="All tracker data",
    message="Permanently delete every tracker and all its entries. This cannot be undone.",
)


def _subject(claims: dict) -> str:
    """JWT subject for binding a confirm token to the operator that prepared it."""
    return claims.get("sub") or "operator"


def _action(result: dict) -> ActionResponse:
    return ActionResponse(
        ok=bool(result.get("ok")), message=str(result.get("message", ""))
    )


# ── Read ──────────────────────────────────────────────────────────────────────


@router.get(
    "/tracker",
    response_model=TrackerDataResponse,
    summary="Tracker sub-tab state: enable flag, per-tracker cards, entry totals.",
)
@to_api_exception
def tracker_overview() -> TrackerDataResponse:
    from row_bot.web.views import tracker as console_tracker

    return TrackerDataResponse(**console_tracker.tracker_data())


# ── Gated destructive op (:prepare / :execute, D5/RT1) ────────────────────────


@router.post(
    "/tracker:prepare",
    response_model=ConfirmResponse,
    summary="Prepare to clear all tracker data — returns a short-lived confirm token + impact.",
)
@to_api_exception
def prepare_clear_tracker(claims: dict = Depends(require_api_auth)) -> ConfirmResponse:
    rec = confirm_store.prepare(
        op=_CLEAR_ALL_OP,
        target_id=_TARGET_ALL,
        subject=_subject(claims),
        impact=_IMPACT.model_dump(),
    )
    return ConfirmResponse(
        confirm_token=rec["confirm_token"],
        op=rec["op"],
        target_id=rec["target_id"],
        expires_at=rec["expires_at"],
        ttl=rec["ttl"],
        impact=_IMPACT,
    )


@router.delete(
    "/tracker",
    response_model=ActionResponse,
    summary="Clear all tracker data (requires a confirm token).",
)
@to_api_exception
def clear_tracker(
    request: Request, claims: dict = Depends(require_api_auth)
) -> ActionResponse:
    from row_bot.web.views import tracker as console_tracker

    token = request.headers.get(_CONFIRM_HEADER, "")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="confirmation required: POST /tracker:prepare first",
        )
    out = confirm_store.execute(
        op=_CLEAR_ALL_OP,
        target_id=_TARGET_ALL,
        subject=_subject(claims),
        token=token,
        run=lambda: console_tracker.clear_all(),
    )
    if out["status"] == "rejected":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"invalid or expired confirm token: {out['reason']}",
        )
    # executed or replayed → idempotent 200 with the (cached) result.
    return _action(out["result"])
