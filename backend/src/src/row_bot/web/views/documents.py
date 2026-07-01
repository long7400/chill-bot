"""Documents sub-tab (Phase 6e) — embedding engine + indexed document store.

Parity slice of the old "Documents" settings tab: embedding-config form (provider
+ local/cloud model + dimension + batch size + auto-unload), rebuild document /
memory vectors, upload & index, per-document delete, and clear-all. Every heavy
op (vectorize / rebuild / remove / rebuild_index) runs off the event loop via
``asyncio.to_thread`` — they load embedding models and can take minutes.

Secret rule: no API keys are displayed here. The only secret-adjacent value is
the cloud-model ``api_key`` ENV NAME (OPENAI_API_KEY / GOOGLE_API_KEY) referenced
by ``CLOUD_MODELS`` — rendered as the env name only, never a value. No AppState
(A2); all state flows through ``documents`` / ``embedding_config`` /
``knowledge_graph`` / ``document_extraction``.
"""

from __future__ import annotations

import asyncio
import logging
import pathlib

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot import documents
from row_bot import document_extraction
from row_bot import embedding_config
from row_bot.data_paths import get_row_bot_data_dir

from row_bot.web.console import _templates, action_fragment

logger = logging.getLogger(__name__)

SUPPORTED_EXT = ".pdf,.docx,.doc,.txt,.md,.html,.htm,.epub"


def _clear_runtime_cache() -> None:
    try:
        documents.release_document_embedding_resources("embedding settings changed")
    except Exception:
        pass


def _cloud_env_name(key: str) -> str:
    """The env-var NAME a cloud embedding model references (never the value)."""
    spec = embedding_config.CLOUD_MODELS.get(key) or {}
    return str(spec.get("api_key") or "")


def documents_data() -> dict:
    processed = sorted(documents.load_processed_files() or [])
    emb_cfg = embedding_config.get_embedding_config()
    status = documents.document_vector_status()
    return {
        "indexed_count": len(processed),
        "files": [{"name": f} for f in processed],
        "embedding": emb_cfg,
        "embedding_label": embedding_config.describe_active_embedding(emb_cfg),
        "stale": bool(status.get("stale")),
        "exists": bool(status.get("exists")),
        "local_options": {k: v.get("label", k) for k, v in embedding_config.LOCAL_MODELS.items()},
        "cloud_options": {k: v.get("label", k) for k, v in embedding_config.CLOUD_MODELS.items()},
        "cloud_env_names": {k: _cloud_env_name(k) for k in embedding_config.CLOUD_MODELS},
        "extraction": document_extraction.get_extraction_status(),
        "queue_length": document_extraction.get_queue_length(),
        "supported_ext": SUPPORTED_EXT,
    }


# ── Write fns (heavy ops off-loop) ───────────────────────────────────────────

def save_embedding(form) -> dict:
    updates = {
        "provider": (form.get("provider") or "").strip() or None,
        "local_model": (form.get("local_model") or "").strip() or None,
        "cloud_model": (form.get("cloud_model") or "").strip() or None,
        "batch_size": _int_or_none(form.get("batch_size")),
        "auto_unload": str(form.get("auto_unload")).lower() in ("on", "true", "1", "yes"),
    }
    dim_raw = (form.get("dimension") or "").strip()
    updates["dimension"] = _int_or_none(dim_raw) if dim_raw else None
    try:
        embedding_config.save_embedding_config({k: v for k, v in updates.items() if v is not None})
    except Exception as exc:
        logger.warning("save_embedding_config failed: %s", exc)
        return {"ok": False, "message": f"Could not save: {exc}"}
    _clear_runtime_cache()
    return {"ok": True, "message": "Embedding settings saved."}


def _int_or_none(raw) -> int | None:
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


async def rebuild_vectors() -> dict:
    try:
        count = await asyncio.to_thread(documents.rebuild_vector_store_from_vault)
    except Exception as exc:
        logger.warning("rebuild document vectors failed: %s", exc)
        return {"ok": False, "message": f"Rebuild failed: {exc}"}
    return {"ok": True, "message": f"Rebuilt document vectors ({count} chunks)."}


async def rebuild_memory_vectors() -> dict:
    try:
        from row_bot import knowledge_graph as kg
        await asyncio.to_thread(kg.rebuild_index)
    except Exception as exc:
        logger.warning("rebuild memory vectors failed: %s", exc)
        return {"ok": False, "message": f"Rebuild failed: {exc}"}
    return {"ok": True, "message": "Memory vectors rebuilt."}


async def upload(files) -> dict:
    """Index uploaded files into the vector store + queue knowledge extraction.

    Each file is written to a persistent staging path (basename-only — no path
    traversal), vectorized off-loop, then queued for extraction. The staging
    copy persists because the extraction worker reads it asynchronously.
    """
    from row_bot.document_extraction import queue_extraction

    staging_dir = get_row_bot_data_dir() / "doc_staging"
    staged: list[str] = []
    errors: list[str] = []
    for upload in files:
        raw_name = getattr(upload, "filename", "") or ""
        safe_name = pathlib.Path(raw_name).name  # basename only
        if not safe_name:
            errors.append("a file with no name")
            continue
        try:
            # Stream to the staging file (don't buffer the whole upload in memory
            # on the event loop — a large vault export would starve/OOM it).
            staging_path = staging_dir / safe_name
            staging_dir.mkdir(parents=True, exist_ok=True)
            with staging_path.open("wb") as fh:
                while True:
                    chunk = await upload.read(1 << 20)  # 1 MiB
                    if not chunk:
                        break
                    fh.write(chunk)
            await asyncio.to_thread(documents.load_and_vectorize_document, str(staging_path), True, safe_name)
            queue_extraction(str(staging_path), safe_name)
            staged.append(safe_name)
        except Exception as exc:
            logger.warning("document upload %s failed: %s", safe_name, exc)
            errors.append(safe_name)
    if not staged and errors:
        return {"ok": False, "message": f"Failed to index: {', '.join(errors)}"}
    msg = f"Indexed {len(staged)} file(s)."
    if errors:
        msg += f" Failed: {', '.join(errors)}."
    return {"ok": True, "message": msg}


async def delete_document(name: str) -> dict:
    from row_bot import knowledge_graph as kg
    safe = pathlib.Path(name).name  # basename guard
    if not safe:
        return {"ok": False, "message": "Unknown document."}
    try:
        await asyncio.to_thread(documents.remove_document, safe)
        await asyncio.to_thread(kg.delete_entities_by_source, "document:" + safe)
    except Exception as exc:
        logger.warning("remove document %s failed: %s", safe, exc)
        return {"ok": False, "message": f"Could not remove: {exc}"}
    return {"ok": True, "message": f"Removed {safe}."}


async def clear_all() -> dict:
    from row_bot import knowledge_graph as kg
    try:
        await asyncio.to_thread(documents.reset_vector_store)
        await asyncio.to_thread(kg.delete_entities_by_source_prefix, "document:")
    except Exception as exc:
        logger.warning("clear all documents failed: %s", exc)
        return {"ok": False, "message": f"Clear failed: {exc}"}
    return {"ok": True, "message": "All documents and extracted knowledge cleared."}


# ── Rendering ────────────────────────────────────────────────────────────────

def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="knowledge-memory")
    ctx.update(documents_data())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/documents.html").render(**_ctx(request, **extra))


# ── Route handlers ───────────────────────────────────────────────────────────

async def save_embedding_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_embedding(form)
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def rebuild_vectors_route(request: Request) -> HTMLResponse:
    result = await rebuild_vectors()
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def rebuild_memory_route(request: Request) -> HTMLResponse:
    result = await rebuild_memory_vectors()
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def upload_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = await upload(form.getlist("file"))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def delete_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = await delete_document(form.get("name", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def clear_all_route(request: Request) -> HTMLResponse:
    result = await clear_all()
    return HTMLResponse(action_fragment(request, render_fragment, result))
