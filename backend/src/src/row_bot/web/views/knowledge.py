"""Knowledge sub-tab (Phase 6d) — the interactive vis-network memory graph.

Red-team A3: ``ui/graph_panel.py`` is entirely NiceGUI-coupled (ui.* + run.io_bound
+ ui.run_javascript), so it cannot be ported verbatim. This rebuilds it as a
Jinja fragment that reuses the EXISTING ``static/vis-network.min.js`` +
``knowledge_graph.graph_to_vis_json()`` (the genuinely pure data fn) + the
``_VIS_TYPE_COLORS`` styling map. The vis-network JS module itself is
framework-agnostic — only its delivery changes (a ``<script>`` block in the
fragment instead of ``ui.run_javascript``), and the detail-card Edit action is
a boosted link to the entity editor.

Scope (graph sub-tab): memory-graph canvas (search/type/source filters, user-hub
+ orphan toggles, fit/show-all, node detail, 2-hop refocus), Enable Memory
toggle, entities/relations stats, Dream Now (run_dream_cycle off the event loop),
and a Create/Edit + Delete entity editor. The Dream-Cycle config section and the
Wiki Vault section are separate settings surfaces, deferred. No secrets (entity
text is the operator's own extracted memory); no AppState (A2).
"""

from __future__ import annotations

import asyncio
import logging

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.web.console import _templates, shell_response, action_fragment

logger = logging.getLogger(__name__)

_MAX_NODES = 250  # graph_panel.py:27 cap — keeps the inline JSON payload bounded.


def _clear_agent_cache() -> None:
    try:
        from row_bot.agent import clear_agent_cache
        clear_agent_cache()
    except Exception:
        pass


def graph_data() -> dict:
    """The vis-network payload (nodes/edges/center/stats). Pure data fn reuse."""
    import row_bot.knowledge_graph as kg

    return kg.graph_to_vis_json(max_nodes=_MAX_NODES)


def knowledge_state() -> dict:
    """Render context: graph payload + stats + memory/dream flags."""
    import row_bot.knowledge_graph as kg
    from row_bot import memory
    from row_bot import dream_cycle
    from row_bot.tools.registry import is_enabled

    data = graph_data()
    stats = data.get("stats", {})
    try:
        graph_stats = kg.get_graph_stats()
    except Exception:
        graph_stats = {}
    return {
        "graph": data,
        "type_colors": kg._VIS_TYPE_COLORS,
        "total_entities": stats.get("total_entities", 0),
        "memory_enabled": bool(is_enabled("memory")),
        "memory_count": _safe(memory.count_memories),
        "relations_count": _safe(kg.count_relations),
        "graph_stats": graph_stats,
        "dream_enabled": bool(dream_cycle.is_enabled()),
        "dream_status": _safe_dream_status(),
    }


def _safe(fn) -> int:
    try:
        return int(fn() or 0)
    except Exception:
        return 0


def _safe_dream_status() -> dict:
    try:
        from row_bot import dream_cycle
        return dream_cycle.get_dream_status() or {}
    except Exception:
        return {}


# ── Write fns ────────────────────────────────────────────────────────────────

def toggle_memory(enabled: bool) -> dict:
    from row_bot.tools.registry import set_enabled
    set_enabled("memory", bool(enabled))
    return {"ok": True, "message": f"Memory {'enabled' if enabled else 'disabled'}."}


async def dream_now() -> dict:
    from row_bot import dream_cycle

    if not dream_cycle.is_enabled():
        return {"ok": False, "message": "Dream cycle is disabled."}
    try:
        result = await asyncio.to_thread(dream_cycle.run_dream_cycle, None)
    except Exception as exc:
        logger.warning("dream cycle failed: %s", exc)
        return {"ok": False, "message": f"Dream cycle failed: {exc}"}
    summary = (result or {}).get("summary", "done")
    return {"ok": True, "message": f"Dream cycle complete — {summary}"}


def edit_state(entity_id: str) -> dict:
    import row_bot.knowledge_graph as kg

    entity = kg.get_entity(entity_id)
    if not entity:
        return {"not_found": True, "entity_id": entity_id}
    return {
        "not_found": False,
        "entity_id": entity_id,
        "subject": entity.get("subject") or entity.get("name") or "",
        "entity_type": entity.get("entity_type") or "",
        "description": entity.get("description") or "",
        "aliases": entity.get("aliases") or "",
        "tags": entity.get("tags") or "",
        "valid_types": sorted(kg.VALID_ENTITY_TYPES),
    }


def save_entity(entity_id: str, form) -> dict:
    import row_bot.knowledge_graph as kg

    if not entity_id or kg.get_entity(entity_id) is None:
        return {"ok": False, "message": "Entity not found."}
    description = (form.get("description") or "").strip()
    if not description:
        return {"ok": False, "message": "Description is required."}
    entity_type = (form.get("entity_type") or "").strip() or None
    if entity_type and entity_type not in kg.VALID_ENTITY_TYPES:
        return {"ok": False, "message": "Unknown entity type."}
    try:
        updated = kg.update_entity(
            entity_id, description,
            subject=(form.get("subject") or "").strip() or None,
            entity_type=entity_type,
            aliases=(form.get("aliases") or "").strip() or None,
            tags=(form.get("tags") or "").strip() or None,
        )
    except Exception as exc:
        logger.warning("update_entity failed: %s", exc)
        return {"ok": False, "message": "Could not save the entity."}
    if updated is None:
        return {"ok": False, "message": "Could not save the entity."}
    _clear_agent_cache()
    return {"ok": True, "message": "Entity saved."}


def remove_entity(entity_id: str) -> dict:
    import row_bot.knowledge_graph as kg

    if not entity_id or kg.get_entity(entity_id) is None:
        return {"ok": False, "message": "Entity not found."}
    if not kg.delete_entity(entity_id):
        return {"ok": False, "message": "Could not delete the entity."}
    _clear_agent_cache()
    return {"ok": True, "message": "Entity deleted."}


# ── Rendering ────────────────────────────────────────────────────────────────

def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="knowledge-memory")
    ctx.update(knowledge_state())
    ctx["edit_url_base"] = "/area/knowledge-memory/knowledge/edit"
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/knowledge.html").render(**_ctx(request, **extra))


def render_editor(request: Request, entity_id: str) -> str:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="knowledge-memory")
    ctx["editor"] = edit_state(entity_id)
    return _templates.get_template("console/groups/knowledge_edit.html").render(**ctx)


# ── Route handlers ───────────────────────────────────────────────────────────

def _bool(form_value) -> bool:
    return str(form_value).lower() in ("on", "true", "1", "yes")


async def memory_toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_memory(_bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def dream_route(request: Request) -> HTMLResponse:
    result = await dream_now()
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def edit_route(request: Request) -> HTMLResponse:
    entity_id = request.query_params.get("entity", "")
    return shell_response(request, area="knowledge-memory", content_html=render_editor(request, entity_id))


async def save_entity_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_entity(form.get("entity", ""), form)
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def delete_entity_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = remove_entity(form.get("entity", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))
