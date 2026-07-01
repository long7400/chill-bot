"""Plugins sub-tab (Phase 6b) — installed plugin management.

Parity slice of the old ``plugins/ui_settings.py`` tab: a card per discovered
plugin (enable toggle, tool/skill counts, missing-required-key warning, load
status), a per-plugin config panel (masked API keys + typed config fields),
reload, and uninstall. The marketplace browser and the Tool-Recipes section are
deferred (Browse disabled; recipes omitted) — they are operational extras.

Secret rule (red-team S3): plugin API keys render via ``masked_plugin_status``
(has_secret + fingerprint, never the value). Writes go through
``set_plugin_secret`` (the only place plaintext may enter); Clear via
``delete_plugin_secret``. ``_FORBIDDEN_IMPORTS`` (loader.py) is load-time
validation — the console never relaxes it. Uninstall validates ``plugin_id``
against ``_ID_RE`` before any ``rmtree`` (path-traversal guard). No AppState
(red-team A2): all state flows through ``plugins.state``/``registry``/``loader``.
``load_plugins`` runs off the event loop (importlib exec + threads).
"""

from __future__ import annotations

import asyncio
import logging
import shutil

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.plugins import loader as plugin_loader
from row_bot.plugins import registry as plugin_registry
from row_bot.plugins import state as plugin_state
from row_bot.plugins.manifest import _ID_RE

from row_bot.web.console import _templates, shell_response, action_fragment
from row_bot.web.secrets import masked_plugin_status

logger = logging.getLogger(__name__)


def _clear_agent_cache() -> None:
    try:
        from row_bot.agent import clear_agent_cache
        clear_agent_cache()
    except Exception:
        pass


def _load_outcome(plugin_id: str) -> dict:
    for result in plugin_loader.get_load_results():
        if result.plugin_id == plugin_id:
            return {"success": result.success, "error": result.error or "",
                    "warnings": list(result.warnings or [])}
    return {"success": True, "error": "", "warnings": []}


def _missing_keys(plugin_id: str, api_keys: dict) -> list[str]:
    """Labels of required API keys that aren't saved (parity: _get_missing_keys)."""
    missing = []
    for key_name, spec in (api_keys or {}).items():
        if not (spec or {}).get("required"):
            continue
        if not plugin_state.get_plugin_secret(plugin_id, key_name):
            missing.append((spec.get("label") or key_name))
    return missing


def _key_fields(plugin_id: str, api_keys: dict) -> list[dict]:
    fields = []
    for key_name, spec in (api_keys or {}).items():
        status = masked_plugin_status(plugin_id, key_name)
        fields.append({
            "key": key_name,
            "label": (spec or {}).get("label") or key_name,
            "required": bool((spec or {}).get("required")),
            "placeholder": (spec or {}).get("placeholder") or "",
            "has_secret": status["has_secret"],
            "fingerprint": status["fingerprint"],
            "source_label": status["source_label"],
        })
    return fields


def _config_fields(plugin_id: str, config_schema: dict) -> list[dict]:
    fields = []
    for key, spec in (config_schema or {}).items():
        spec = spec or {}
        ftype = spec.get("type") or "text"
        fields.append({
            "key": key,
            "label": spec.get("label") or key,
            "type": ftype,
            "options": spec.get("options") or [],
            "current": plugin_state.get_plugin_config(plugin_id, key, spec.get("default")),
        })
    return fields


def _card(manifest) -> dict:
    pid = manifest.id
    settings = getattr(manifest, "settings", {}) or {}
    api_keys = settings.get("api_keys") or {}
    config_schema = settings.get("config") or {}
    load = _load_outcome(pid)
    return {
        "id": pid,
        "name": manifest.name,
        "version": manifest.version,
        "icon": getattr(manifest, "icon", "🔌") or "🔌",
        "description": manifest.description or "",
        "author": getattr(manifest.author, "name", "") if manifest.author else "",
        "license": getattr(manifest, "license", "") or "",
        "enabled": plugin_state.is_plugin_enabled(pid),
        "tool_count": manifest.tool_count,
        "skill_count": manifest.skill_count,
        "missing_keys": _missing_keys(pid, api_keys),
        "load_ok": load["success"],
        "load_error": load["error"],
        "has_settings": bool(api_keys or config_schema),
    }


def plugin_cards() -> list[dict]:
    return [_card(m) for m in plugin_registry.get_loaded_manifests()]


def plugin_state_view(plugin_id: str) -> dict | None:
    """Config-panel context for one plugin (masked keys + typed config)."""
    manifest = plugin_registry.get_manifest(plugin_id)
    if manifest is None:
        return None
    settings = getattr(manifest, "settings", {}) or {}
    return {
        "id": plugin_id,
        "name": manifest.name,
        "version": manifest.version,
        "icon": getattr(manifest, "icon", "🔌") or "🔌",
        "description": manifest.description or "",
        "author": getattr(manifest.author, "name", "") if manifest.author else "",
        "license": getattr(manifest, "license", "") or "",
        "tools": [{"name": t.name, "display_name": getattr(t, "display_name", t.name),
                    "description": getattr(t, "description", "")}
                  for t in plugin_registry.get_plugin_tools(plugin_id)],
        "skills": plugin_registry.get_plugin_skills(plugin_id),
        # "key_fields" (not "keys") — Jinja resolves plugin.keys as dict.keys.
        "key_fields": _key_fields(plugin_id, settings.get("api_keys") or {}),
        "config_fields": _config_fields(plugin_id, settings.get("config") or {}),
    }


# ── Pure write fns ───────────────────────────────────────────────────────────

def toggle(plugin_id: str, enabled: bool) -> dict:
    if plugin_registry.get_manifest(plugin_id) is None:
        return {"ok": False, "message": "Unknown plugin."}
    plugin_state.set_plugin_enabled(plugin_id, bool(enabled))
    _clear_agent_cache()
    return {"ok": True, "message": f"{plugin_id} {'enabled' if enabled else 'disabled'}."}


def save_config(plugin_id: str, form) -> dict:
    manifest = plugin_registry.get_manifest(plugin_id)
    if manifest is None:
        return {"ok": False, "message": "Unknown plugin."}
    settings = getattr(manifest, "settings", {}) or {}
    # API keys: write only non-empty submissions; empty keeps existing.
    for key_name in (settings.get("api_keys") or {}):
        value = (form.get(f"key__{key_name}") or "").strip()
        if value:
            plugin_state.set_plugin_secret(plugin_id, key_name, value)
    # Typed config fields.
    for key, spec in (settings.get("config") or {}).items():
        spec = spec or {}
        ftype = spec.get("type") or "text"
        raw = form.get(f"cfg__{key}")
        if ftype == "boolean":
            value = str(raw).lower() in ("on", "true", "1", "yes")
        elif ftype == "number":
            try:
                value = float(raw) if raw not in (None, "") else (spec.get("default") or 0)
            except (TypeError, ValueError):
                value = spec.get("default") or 0
        else:
            value = (raw or "").strip() if raw is not None else ""
            options = spec.get("options") or []
            if options and value not in [o for o in options]:
                value = spec.get("default", "")
        plugin_state.set_plugin_config(plugin_id, key, value)
    _clear_agent_cache()
    return {"ok": True, "message": f"Saved {manifest.name} configuration."}


def clear_key(plugin_id: str, key: str) -> dict:
    manifest = plugin_registry.get_manifest(plugin_id)
    if manifest is None:
        return {"ok": False, "message": "Unknown plugin."}
    api_keys = (getattr(manifest, "settings", {}) or {}).get("api_keys") or {}
    if key not in api_keys:  # allowlist: only a key this plugin declares
        return {"ok": False, "message": "Unknown key."}
    plugin_state.delete_plugin_secret(plugin_id, key)
    return {"ok": True, "message": "Key cleared."}


def uninstall(plugin_id: str) -> dict:
    if not _ID_RE.match(plugin_id or ""):
        return {"ok": False, "message": "Invalid plugin id."}
    if plugin_registry.get_manifest(plugin_id) is None:
        return {"ok": False, "message": "Unknown plugin."}
    try:
        plugin_registry.unregister_plugin(plugin_id)
        plugin_state.remove_plugin_state(plugin_id)
        target = plugin_loader.PLUGINS_DIR / plugin_id
        if target.exists():
            shutil.rmtree(target)
    except Exception as exc:
        logger.warning("uninstall %s failed: %s", plugin_id, exc)
        return {"ok": False, "message": "Could not uninstall the plugin."}
    _clear_agent_cache()
    return {"ok": True, "message": f"Uninstalled {plugin_id}."}


async def reload_all() -> dict:
    try:
        summary = await asyncio.to_thread(plugin_loader.load_plugins)
    except Exception as exc:
        logger.warning("plugin reload failed: %s", exc)
        return {"ok": False, "message": "Reload failed."}
    _clear_agent_cache()
    total = len(summary)
    failed = sum(1 for r in summary if not r.success)
    msg = f"Loaded {total} plugin(s)." + (f" {failed} failed." if failed else "")
    return {"ok": True, "message": msg}


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx["plugins"] = plugin_cards()
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/plugins.html").render(**_ctx(request, **extra))


def render_config(request: Request, plugin_id: str) -> str:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="tools")
    ctx["plugin"] = plugin_state_view(plugin_id)
    return _templates.get_template("console/groups/plugin_config.html").render(**ctx)


# ── Route handlers ───────────────────────────────────────────────────────────

def _bool(form_value) -> bool:
    return str(form_value).lower() in ("on", "true", "1", "yes")


async def toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle(form.get("plugin_id", form.get("name", "")), _bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def config_route(request: Request) -> HTMLResponse:
    plugin_id = request.path_params.get("plugin_id", "")
    return shell_response(request, area="tools", content_html=render_config(request, plugin_id))


async def save_config_route(request: Request) -> HTMLResponse:
    form = await request.form()
    plugin_id = request.path_params.get("plugin_id", "") or form.get("plugin_id", "")
    result = save_config(plugin_id, form)
    # Return to the card grid with a flash (config saved).
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def clear_key_route(request: Request) -> HTMLResponse:
    form = await request.form()
    plugin_id = request.path_params.get("plugin_id", "") or form.get("plugin_id", "")
    result = clear_key(plugin_id, form.get("key", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def uninstall_route(request: Request) -> HTMLResponse:
    form = await request.form()
    plugin_id = request.path_params.get("plugin_id", "") or form.get("plugin_id", "")
    result = uninstall(plugin_id)
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def reload_route(request: Request) -> HTMLResponse:
    result = await reload_all()
    return HTMLResponse(action_fragment(request, render_fragment, result))
