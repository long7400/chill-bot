"""``/api/v1/documents*`` read + gated destructive writes (Phase 6, slice 2) — JWT-gated.

REST twin of the HTMX documents sub-tab. The read maps the console view's
``documents_data`` to a response model. The two genuinely-irreversible documents
ops (Deep Review D5) — **clear-all** (drops the vector store + extracted
knowledge) and **rebuild-vectors** (reloads the embedding model, can take
minutes) — are gated behind the two-step ``:prepare`` / ``:execute`` confirm
token reused from the workflows slice.

The destructive service funcs are ``async def`` (they offload blocking
model/index work to a thread via ``asyncio.to_thread``), so the execute routes
use :func:`confirm_store.execute_async` (the gate's async twin) rather than the
sync :func:`confirm_store.execute`. Sync op (tracker clear-all) uses the sync
variant in its own router.

The data funcs are view-coupled (their deps are imported into the view
namespace and the console tests stub them there), so the lift to ``services/``
is deferred to the Phase 8 teardown (RT14 lifts *pure* funcs only); the import
is deferred to the handler so mounting the API does not pull the console.

Lives on the protected router, so ``require_api_auth`` gates every route (RT5).
The gated routes additionally inject ``claims`` to bind the confirm token to the
operator that prepared it.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status

from row_bot.api import confirm_store
from row_bot.api.deps import require_api_auth
from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.documents import (
    DocumentsDataResponse,
    DocumentsPrepareRequest,
)
from row_bot.api.v1.schemas.workflows import (
    ActionResponse,
    ConfirmImpact,
    ConfirmResponse,
)

router = APIRouter(tags=["documents"])

_CONFIRM_HEADER = "X-Confirm-Token"
_TARGET_ALL = "*"  # global ops; the (op, target) bind is by op, target is a sentinel

# Op strings persisted on the confirm token (op binds the token to one action).
_CLEAR_ALL_OP = "documents:clear-all"
_REBUILD_VECTORS_OP = "documents:rebuild-vectors"

# Op-keyed impact summaries shown to the operator at :prepare time.
_IMPACTS = {
    "clear-all": ConfirmImpact(
        name="All documents",
        message=(
            "Permanently delete every indexed document AND its extracted "
            "knowledge. This cannot be undone."
        ),
    ),
    "rebuild-vectors": ConfirmImpact(
        name="Document vectors",
        message=(
            "Rebuild the document vector store from the vault (loads the "
            "embedding model; may take minutes)."
        ),
    ),
}


def _subject(claims: dict) -> str:
    """JWT subject for binding a confirm token to the operator that prepared it."""
    return claims.get("sub") or "operator"


def _action(result: dict) -> ActionResponse:
    return ActionResponse(
        ok=bool(result.get("ok")), message=str(result.get("message", ""))
    )


# ── Read ──────────────────────────────────────────────────────────────────────


@router.get(
    "/documents",
    response_model=DocumentsDataResponse,
    summary="Documents sub-tab state: indexed files, embedding config, rebuild flags.",
)
@to_api_exception
def documents_overview() -> DocumentsDataResponse:
    from row_bot.web.views import documents as console_documents

    return DocumentsDataResponse(**console_documents.documents_data())


# ── Gated destructive ops (:prepare / :execute, D5/RT1) ───────────────────────


@router.post(
    "/documents:prepare",
    response_model=ConfirmResponse,
    summary="Prepare a destructive documents op — returns a short-lived confirm token + impact.",
)
@to_api_exception
def prepare_documents_op(
    body: DocumentsPrepareRequest, claims: dict = Depends(require_api_auth)
) -> ConfirmResponse:
    impact = _IMPACTS[body.op]
    op = _CLEAR_ALL_OP if body.op == "clear-all" else _REBUILD_VECTORS_OP
    rec = confirm_store.prepare(
        op=op,
        target_id=_TARGET_ALL,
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


async def _execute_documents_op(*, op: str, token: str, claims: dict, run) -> ActionResponse:
    """Shared :execute body for the two gated documents ops.

    ``run`` is an async callable returning the service ``{ok,message}`` dict.
    A rejected token (unknown / expired / subject / op-or-target mismatch) is a
    409; an executed or replayed token is a 200 with the (cached) result — the
    guarded op already ran, so the outcome is returned verbatim (parity with the
    workflows gated delete, incl. a terminal ``ok:False``).
    """
    if not token:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="confirmation required: POST /documents:prepare first",
        )
    out = await confirm_store.execute_async(
        op=op,
        target_id=_TARGET_ALL,
        subject=_subject(claims),
        token=token,
        run=run,
    )
    if out["status"] == "rejected":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"invalid or expired confirm token: {out['reason']}",
        )
    return _action(out["result"])


@router.delete(
    "/documents",
    response_model=ActionResponse,
    summary="Clear all documents + extracted knowledge (requires a confirm token).",
)
@to_api_exception
async def clear_all_documents(
    request: Request, claims: dict = Depends(require_api_auth)
) -> ActionResponse:
    from row_bot.web.views import documents as console_documents

    token = request.headers.get(_CONFIRM_HEADER, "")
    return await _execute_documents_op(
        op=_CLEAR_ALL_OP,
        token=token,
        claims=claims,
        run=lambda: console_documents.clear_all(),
    )


@router.post(
    "/documents:rebuild-vectors",
    response_model=ActionResponse,
    summary="Rebuild the document vector store (requires a confirm token).",
)
@to_api_exception
async def rebuild_documents_vectors(
    request: Request, claims: dict = Depends(require_api_auth)
) -> ActionResponse:
    from row_bot.web.views import documents as console_documents

    token = request.headers.get(_CONFIRM_HEADER, "")
    return await _execute_documents_op(
        op=_REBUILD_VECTORS_OP,
        token=token,
        claims=claims,
        run=lambda: console_documents.rebuild_vectors(),
    )
