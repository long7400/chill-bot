"""Pydantic contracts for the ``/api/v1/documents*`` surface (Phase 6, slice 2).

Shapes are driven from the **live** ``row_bot.web.views.documents.documents_data``
result (RT11 — the running data func is the parity oracle, not an inferred
literal). The read body is the same resource state the Jinja
``console/groups/documents.html`` template renders, frozen as a response model so
the OpenAPI spec, the HTMX area, and downstream clients share one truth.

The destructive ops (clear-all, rebuild-vectors) are gated behind the two-step
``:prepare`` / ``:execute`` confirm token reused from the workflows slice; the
``:prepare`` body selects the op (:class:`DocumentsPrepareRequest`). Free-form
config blobs (the active embedding config, extraction status) are typed
``dict[str, Any]`` rather than over-modelled — their nested shape belongs to the
embedding/extraction subsystems, not this resource contract.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel


class DocumentFileRef(BaseModel):
    """One indexed document (mirrors ``documents_data()["files"]``)."""

    name: str


class DocumentsDataResponse(BaseModel):
    """``GET /api/v1/documents`` body — the documents sub-tab state."""

    indexed_count: int
    files: list[DocumentFileRef]
    embedding: dict[str, Any]
    embedding_label: str
    stale: bool
    exists: bool
    local_options: dict[str, str]
    cloud_options: dict[str, str]
    cloud_env_names: dict[str, str]
    extraction: dict[str, Any]
    queue_length: int
    supported_ext: str


class DocumentsPrepareRequest(BaseModel):
    """Body for ``POST /api/v1/documents:prepare`` — selects the destructive op.

    The two documents ops that are genuinely irreversible (Deep Review D5) share
    one ``:prepare`` route; the op binds the minted confirm token so a clear-all
    token cannot execute rebuild-vectors (op mismatch → 409).
    """

    op: Literal["clear-all", "rebuild-vectors"]
