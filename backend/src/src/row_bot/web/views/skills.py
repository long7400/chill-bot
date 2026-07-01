"""Skills sub-tab (Phase 6a) — the manual skill library.

Parity slice of the old "Skill Library" tab: list manual (non-tool-guide) skills
with an enable toggle, source/availability/telemetry/token badges, and
Create/Edit/Duplicate/Delete. The skills-hub flows (Browse marketplace, Audit,
Check Update, Update, Uninstall) are deferred to a follow-up slice — those
buttons render disabled with a tooltip so the capability is visibly tracked, not
silently dropped.

No secrets in skills (SKILL.md is frontmatter + plain instructions), so no
masked-sentinel rendering is needed here. CRUD is fully portable (pure
``row_bot.skills`` / ``skills_activation`` / ``skills_hub.provenance`` modules,
no ui.* / AppState). ``delete_skill`` is the one hard-destructive op and is gated
by an ``hx-confirm``; it only succeeds for user skills (returns False otherwise).
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.skills import (
    create_skill,
    delete_skill,
    duplicate_skill,
    estimate_skill_tokens,
    get_manual_skills,
    get_skill,
    is_enabled,
    load_skills,
    set_enabled,
    update_skill,
)
from row_bot.skills_activation import get_skill_telemetry

from row_bot.web.console import _templates, shell_response, action_fragment

# Editor icon picker (prepend the skill's current icon if it isn't in the list).
try:
    from row_bot.ui.constants import ICON_OPTIONS as _ICON_OPTIONS
except Exception:  # constants module shape is UI-internal; degrade gracefully.
    _ICON_OPTIONS = ["⚡", "📝", "🔍", "🛠️", "🎯"]

_MAX_INSTRUCTIONS = 20000  # guard against pathological paste; not a hard contract.


def _ensure_loaded() -> None:
    try:
        load_skills()
    except Exception:
        pass  # load_skills mutates global cache; a failure must not 500 the tab.


def _hub_record(name: str) -> dict:
    """Provenance for the Public badge + Open-Source link (defensive)."""
    try:
        from row_bot.skills_hub.provenance import load_records
        record = load_records().get(name)
    except Exception:
        return {}
    if record is None:
        return {}
    source = getattr(record, "source", "") or ""
    metadata = getattr(record, "metadata", None) or {}
    return {"source": source, "url": metadata.get("url") or ""}


def _skill_row(skill, telemetry: dict) -> dict:
    name = skill.name
    tele = telemetry.get(name, {}) or {}
    return {
        "name": name,
        "display_name": skill.display_name or name,
        "icon": skill.icon or "✨",
        "description": skill.description or "",
        "source": getattr(skill, "source", "user") or "user",
        "enabled": bool(is_enabled(name)),
        "tokens": estimate_skill_tokens(name),
        "usage_count": int(tele.get("usage_count") or 0),
        "last_used": str(tele.get("last_used") or "")[:10],
        "hub": _hub_record(name),
    }


def skill_rows() -> list[dict]:
    _ensure_loaded()
    telemetry = get_skill_telemetry()
    return [_skill_row(s, telemetry) for s in get_manual_skills()]


def icon_options(current: str = "") -> list[str]:
    """ICON_OPTIONS, with the skill's existing icon prepended if absent."""
    opts = list(_ICON_OPTIONS)
    if current and current not in opts:
        opts.insert(0, current)
    return opts


def editor_state(name: str | None) -> dict:
    """Build editor context for create (name=None) or edit (existing skill)."""
    if name:
        skill = get_skill(name)
        if skill is None:
            return {"not_found": True, "name": name}
        return {
            "editing": True,
            "name": skill.name,
            "display_name": skill.display_name or "",
            "icon": skill.icon or "✨",
            "description": skill.description or "",
            "instructions": skill.instructions or "",
            "tags": ", ".join(getattr(skill, "tags", []) or []),
            "icon_options": icon_options(skill.icon or "✨"),
            "token_estimate": len((skill.instructions or "")) // 4,
        }
    return {
        "editing": False,
        "name": "",
        "display_name": "",
        "icon": "⚡",
        "description": "",
        "instructions": "",
        "tags": "",
        "icon_options": icon_options("⚡"),
        "token_estimate": 0,
    }


def toggle_skill(name: str, enabled: bool) -> dict:
    if get_skill(name) is None:
        return {"ok": False, "message": "Unknown skill."}
    set_enabled(name, bool(enabled))
    return {"ok": True, "message": f"{name} {'enabled' if enabled else 'disabled'}."}


def save_skill(form) -> dict:
    """Create or update. ``name`` identifies the skill; on create it must be new."""
    name = (form.get("name") or "").strip()
    display_name = (form.get("display_name") or "").strip()
    instructions = (form.get("instructions") or "").strip()
    if not name:
        return {"ok": False, "message": "A name is required."}
    if not instructions:
        return {"ok": False, "message": "Instructions are required."}
    if len(instructions) > _MAX_INSTRUCTIONS:
        return {"ok": False, "message": "Instructions are too long."}
    icon = (form.get("icon") or "✨").strip() or "✨"
    description = (form.get("description") or "").strip()
    tags = [t.strip() for t in (form.get("tags") or "").split(",") if t.strip()]
    editing = str(form.get("editing") or "").lower() in ("on", "true", "1", "yes")
    try:
        if editing and get_skill(name) is not None:
            # Only user skills are editable on disk (parity with delete_skill's
            # source guard — the UI hides Edit for bundled skills, but the route
            # must not trust the client-supplied name/editing flag).
            existing = get_skill(name)
            if getattr(existing, "source", "user") != "user":
                return {"ok": False, "message": "Only custom skills can be edited."}
            update_skill(name, display_name=display_name, icon=icon,
                         description=description, instructions=instructions, tags=tags)
            return {"ok": True, "message": f"Updated {name}."}
        create_skill(name, display_name=display_name, icon=icon,
                     description=description, instructions=instructions, tags=tags)
    except ValueError as exc:
        return {"ok": False, "message": str(exc) or "Could not save the skill."}
    except Exception:
        return {"ok": False, "message": "Could not save the skill."}
    return {"ok": True, "message": f"Created {name}."}


def remove_skill(name: str) -> dict:
    if get_skill(name) is None:
        return {"ok": False, "message": "Unknown skill."}
    if not delete_skill(name):  # only user skills are deletable
        return {"ok": False, "message": "Only custom skills can be deleted."}
    return {"ok": True, "message": f"Deleted {name}."}


def clone_skill(name: str) -> dict:
    if get_skill(name) is None:
        return {"ok": False, "message": "Unknown skill."}
    try:
        created = duplicate_skill(name)
    except Exception:
        created = None
    if created is None:
        return {"ok": False, "message": "Could not duplicate the skill."}
    return {"ok": True, "message": f"Duplicated as {created.name}."}


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx["skills"] = skill_rows()
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/skills.html").render(**_ctx(request, **extra))


def render_editor(request: Request, name: str | None = None) -> str:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx["editor"] = editor_state(name)
    return _templates.get_template("console/groups/skills_edit.html").render(**ctx)


# ── Route handlers ───────────────────────────────────────────────────────────

def _bool(form_value) -> bool:
    return str(form_value).lower() in ("on", "true", "1", "yes")


async def toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle_skill(form.get("name", ""), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def new_route(request: Request) -> HTMLResponse:
    return shell_response(request, area="tools", content_html=render_editor(request, None))


async def edit_route(request: Request) -> HTMLResponse:
    name = request.query_params.get("name", "")
    return shell_response(request, area="tools", content_html=render_editor(request, name))


async def save_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_skill(form)
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def duplicate_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = clone_skill(form.get("name", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def delete_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = remove_skill(form.get("name", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))
