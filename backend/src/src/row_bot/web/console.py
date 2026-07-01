"""HTMX/Alpine admin console — route registry, templates, and security gate.

Phase 3 ships the navigable shell (polled status bar + 7-area left-rail +
``#content`` swap), the loopback/session/CSRF gate, and placeholder area
surfaces. Real surfaces (Overview board, Settings groups) land in Phases 4–7.

Host-agnostic: ``register`` prefers Starlette-standard ``router.add_route`` /
``router.mount`` (the convenience ``add_route`` / ``add_static_cards`` shims are
kept for any host that still exposes them), so the full stack — middleware,
routes, templates — is exercisable on a plain ``Starlette()`` instance in tests
with no lifespan.
"""

from __future__ import annotations

from html import escape as _html_escape

from starlette.middleware.sessions import SessionMiddleware
from starlette.requests import Request
from starlette.staticfiles import StaticFiles
from starlette.templating import Jinja2Templates

from row_bot.brand import APP_DISPLAY_NAME
from row_bot.runtime_paths import app_root, static_dir

from row_bot.web.security import (
    CSRF_META_NAME,
    ConsoleGateMiddleware,
    ensure_csrf,
    session_secret,
)

# templates/ lives at the repo root (APP_ROOT), mirroring the static/ layout.
TEMPLATES_DIR = app_root() / "templates"
STATIC_DIR = static_dir()

_templates = Jinja2Templates(directory=str(TEMPLATES_DIR))


def console_context(request: Request, area: str = "overview", **extra) -> dict:
    """Common template context: app name, rail areas, current area, CSRF token."""
    # Lazy import avoids a load-time cycle (areas imports this module).
    from row_bot.web.areas import AREAS, AREA_ACCESSKEYS, area_title, rail_groups

    return {
        "app_name": APP_DISPLAY_NAME,
        "areas": AREAS,
        "rail_groups": rail_groups(),
        "area_accesskeys": AREA_ACCESSKEYS,
        "area": area,
        "active": area,
        "area_title": area_title(area),
        "csrf_token": ensure_csrf(request.session),
        "csrf_meta_name": CSRF_META_NAME,
        **extra,
    }


def shell_response(request: Request, area: str, content_html: str):
    """Render the full console shell with ``content_html`` inside #content.

    Every console GET route returns this full document, so reload, direct
    navigation, and htmx-boosted clicks all render ``<head>``/CSS + the rail +
    #content. Mirrors GET /, which renders the shell with the overview board as
    its initial #content.
    """
    from row_bot.web import status_data

    ctx = console_context(request, area=area)
    ctx["pills"] = status_data.placeholder_pills()
    ctx["view"] = status_data.ribbon_view(status_data.placeholder_pills())
    ctx["content_html"] = content_html
    return _templates.TemplateResponse(request, "console/shell.html", ctx)


# Severity → (label, glyph, role). Labeled + glyphed so color is never the sole
# carrier of meaning (DESIGN §7 Toast Bus, Labeled-Color). role=alert makes
# errors assertive; everything else is polite (role=status).
_TOAST_META = {
    "ok": ("Success", "✓", "status"),
    "info": ("Info", "ℹ", "status"),
    "warn": ("Warning", "!", "status"),
    "error": ("Error", "✕", "alert"),
}


def toast_html(severity: str, message: str) -> str:
    """One out-of-band toast appended to the persistent ``#toasts`` stack.

    Async/global confirmations surface here (DESIGN §7 Toast Bus) rather than as
    inline ``.rb-flash`` (which stays for field/form errors). ``hx-swap-oob``
    appends into ``#toasts``; only POST responses emit toasts — GETs never carry
    ``hx-swap-oob`` (Option D invariant, ``test_no_console_get_emits_oob``). The
    container is ``hx-preserve``'d so toasts survive boosted navigation;
    auto-dismiss + close are wired client-side by base.html's
    ``htmx:afterSettle`` listener.
    """
    canonical = severity if severity in _TOAST_META else "info"
    label, glyph, role = _TOAST_META[canonical]
    return (
        f'<div class="rb-toast rb-toast--{canonical}" role="{role}" '
        f'hx-swap-oob="beforeend:#toasts">'
        f'<span class="rb-toast__icon" aria-hidden="true">{glyph}</span>'
        f'<span class="rb-toast__body">'
        f'<span class="rb-toast__label">{label}</span>'
        f'<span class="rb-toast__msg">{_html_escape(message)}</span>'
        f'</span>'
        f'<button class="rb-toast__close" type="button" '
        f'aria-label="Dismiss notification">×</button>'
        f'</div>'
    )


def action_fragment(request: Request, render_fn, result: dict, **extra) -> str:
    """Refreshed fragment body for a config write (POST).

    Success (``result["ok"]``): the refreshed fragment with NO inline flash, plus
    an OOB toast — the confirmation surfaces in the global bus (DESIGN §7) without
    duplicating as an inline banner. Failure: the message stays inline as
    ``.rb-flash`` (field/form-error grammar). Only POST responses carry the OOB
    toast (GETs never emit ``hx-swap-oob``).

    ``render_fn`` is a module's ``render_fragment(request, **extra)`` (or
    ``render_main``); it must accept ``flash`` / ``flash_ok`` kwargs for the
    error path, which every group render function does.
    """
    if result.get("ok"):
        body = render_fn(request, **extra)
        message = result.get("message")
        if message:
            body += toast_html("ok", message)
        return body
    return render_fn(request, flash=result.get("message", ""), flash_ok=False, **extra)


def register(app) -> None:
    """Wire the console onto ``app``: security middleware + static + routes.

    Idempotent — tests may call ``register`` again on the same app, so a repeat
call never double-registers.

    Middleware order matters: ``SessionMiddleware`` is added LAST so it is
    OUTERMOST and populates ``request.session`` before ``ConsoleGateMiddleware``
    (inner) reads it.
    """
    # Record the app on the project singleton so dynamic route registrators
    # (e.g. the SMS inbound webhook) can mount runtime routes without a
    # NiceGUI global. Runs on every call so the latest app is always held.
    from row_bot import server_app
    server_app.set_app(app)

    if any(getattr(route, "path", "") == "/" for route in app.routes):
        return

    app.add_middleware(ConsoleGateMiddleware)
    app.add_middleware(
        SessionMiddleware,
        secret_key=session_secret(),
        path="/",
        same_site="lax",
        https_only=True,
    )

    _mount_static(app, "/static", STATIC_DIR)

    # Lazy import so handler modules (which import this module) load cleanly.
    from row_bot.web import (
        areas as _areas,
        groups,
        overview as _overview,
        status_data,
        status_view,
    )
    from row_bot.web.views import (
        channels as _channels,
        models as _models,
        providers as _providers,
        search as _search,
        skills as _skills,
    )
    from row_bot.web.views import mcp as _mcp
    from row_bot.web.views import plugins as _plugins
    from row_bot.web.views import accounts as _accounts
    from row_bot.web.views import knowledge as _knowledge
    from row_bot.web.views import documents as _documents
    from row_bot.web.views import tracker as _tracker
    from row_bot.web.views import workflows as _workflows
    from row_bot.web.views import onboarding as _onboarding
    from row_bot.web.views import system as _system
    from row_bot.web.views import utilities as _utilities
    from row_bot.web.views import preference as _preferences

    async def _index(request: Request):
        # Initial #content is the Overview board; pills are a placeholder until
        # the status poll (load + every 30s) refreshes them.
        ctx = await _overview.overview_context(request)
        ctx["pills"] = status_data.placeholder_pills()
        # Ribbon view (headline + grouped cells) for the initial render; the
        # status poll (load + every 30s) refreshes it into #status-pills.
        ctx["view"] = status_data.ribbon_view(status_data.placeholder_pills())
        return _templates.TemplateResponse(request, "console/shell.html", ctx)

    _add_route(app, "/", _index, ["GET"])
    _add_route(app, "/status", status_view.status_fragment, ["GET"])
    _add_route(app, "/diagnosis", status_view.diagnosis_fragment, ["GET"])
    # Overview Next-Steps card actions (Phase 8a): mark done/skip + the
    # Verify-on-Telegram getMe probe (red-team F9; loopback, CSRF-gated).
    _add_route(app, "/onboarding/mark", _onboarding.mark_route, ["POST"])
    _add_route(app, "/onboarding/verify-telegram", _onboarding.verify_route, ["POST"])
    _add_route(app, "/area/{name}", _areas.area_fragment, ["GET"])
    # Workflows area (Phase 7a) GET sub-routes — registered BEFORE the 2-segment
    # {area}/{subtab} route below so the literal paths win (a flat area has no
    # subtab; the param route would otherwise shadow these and 404).
    _add_route(app, "/area/workflows/main", _workflows.main_route, ["GET"])
    _add_route(app, "/area/workflows/live", _workflows.live_route, ["GET"])
    _add_route(app, "/area/workflows/new", _workflows.new_route, ["GET"])
    _add_route(app, "/area/workflows/edit", _workflows.edit_route, ["GET"])
    # Settings group sub-tabs (Phase 5+) + per-group write actions.
    _add_route(app, "/area/{area}/{subtab}", groups.subtab_route, ["GET"])
    _add_route(app, "/area/models-providers/providers/save-key", _providers.save_key_route, ["POST"])
    _add_route(app, "/area/models-providers/providers/clear-key", _providers.clear_key_route, ["POST"])
    _add_route(app, "/area/models-providers/models/set-model", _models.set_model_route, ["POST"])
    _add_route(app, "/area/models-providers/models/set-context", _models.set_context_route, ["POST"])
    _add_route(app, "/area/models-providers/models/refresh-catalog", _models.refresh_catalog_route, ["POST"])
    # Channels area (Phase 5c) — per-channel status + start/stop/save/clear.
    _add_route(app, "/area/channels/{name}/status", _channels.status_route, ["GET"])
    _add_route(app, "/area/channels/{name}/save", _channels.save_route, ["POST"])
    _add_route(app, "/area/channels/{name}/clear", _channels.clear_route, ["POST"])
    _add_route(app, "/area/channels/{name}/start", _channels.start_route, ["POST"])
    _add_route(app, "/area/channels/{name}/stop", _channels.stop_route, ["POST"])
    # Tools group — Search sub-tab (Phase 6a).
    _add_route(app, "/area/tools/search/set-compression", _search.set_compression_route, ["POST"])
    _add_route(app, "/area/tools/search/toggle-tool", _search.toggle_tool_route, ["POST"])
    _add_route(app, "/area/tools/search/save-key", _search.save_key_route, ["POST"])
    _add_route(app, "/area/tools/search/clear-key", _search.clear_key_route, ["POST"])
    # Tools group — Skills sub-tab (Phase 6a). Hub flows deferred.
    _add_route(app, "/area/tools/skills/new", _skills.new_route, ["GET"])
    _add_route(app, "/area/tools/skills/edit", _skills.edit_route, ["GET"])
    _add_route(app, "/area/tools/skills/toggle", _skills.toggle_route, ["POST"])
    _add_route(app, "/area/tools/skills/save", _skills.save_route, ["POST"])
    _add_route(app, "/area/tools/skills/duplicate", _skills.duplicate_route, ["POST"])
    _add_route(app, "/area/tools/skills/delete", _skills.delete_route, ["POST"])
    # Tools group — MCP sub-tab (Phase 6b). Marketplace/import/install deferred.
    _add_route(app, "/area/tools/mcp/set-global", _mcp.set_global_route, ["POST"])
    _add_route(app, "/area/tools/mcp/toggle-server", _mcp.toggle_server_route, ["POST"])
    _add_route(app, "/area/tools/mcp/toggle-tool", _mcp.toggle_tool_route, ["POST"])
    _add_route(app, "/area/tools/mcp/toggle-approval", _mcp.toggle_approval_route, ["POST"])
    _add_route(app, "/area/tools/mcp/new", _mcp.new_route, ["GET"])
    _add_route(app, "/area/tools/mcp/edit", _mcp.edit_route, ["GET"])
    _add_route(app, "/area/tools/mcp/save", _mcp.save_route, ["POST"])
    _add_route(app, "/area/tools/mcp/delete", _mcp.delete_route, ["POST"])
    _add_route(app, "/area/tools/mcp/test", _mcp.test_route, ["POST"])
    _add_route(app, "/area/tools/mcp/refresh", _mcp.refresh_route, ["POST"])
    _add_route(app, "/area/tools/mcp/diagnostics", _mcp.diagnostics_route, ["GET"])
    # Tools group — Plugins sub-tab (Phase 6b). Marketplace/recipes deferred.
    _add_route(app, "/area/tools/plugins/toggle", _plugins.toggle_route, ["POST"])
    _add_route(app, "/area/tools/plugins/reload", _plugins.reload_route, ["POST"])
    _add_route(app, "/area/tools/plugins/{plugin_id}/config", _plugins.config_route, ["GET"])
    _add_route(app, "/area/tools/plugins/{plugin_id}/save", _plugins.save_config_route, ["POST"])
    _add_route(app, "/area/tools/plugins/{plugin_id}/clear-key", _plugins.clear_key_route, ["POST"])
    _add_route(app, "/area/tools/plugins/{plugin_id}/uninstall", _plugins.uninstall_route, ["POST"])
    # Tools group — Accounts sub-tab (Phase 6c). X Authenticate deferred (#14);
    # gh-CLI + ops multichecks deferred.
    _add_route(app, "/area/tools/accounts/toggle", _accounts.toggle_route, ["POST"])
    _add_route(app, "/area/tools/accounts/github/save", _accounts.github_save_route, ["POST"])
    _add_route(app, "/area/tools/accounts/github/clear", _accounts.github_clear_route, ["POST"])
    _add_route(app, "/area/tools/accounts/github/check", _accounts.github_check_route, ["POST"])
    _add_route(app, "/area/tools/accounts/google/auth", _accounts.google_auth_route, ["POST"])
    _add_route(app, "/area/tools/accounts/google/reauth", _accounts.google_reauth_route, ["POST"])
    _add_route(app, "/area/tools/accounts/google/upload", _accounts.google_upload_route, ["POST"])
    _add_route(app, "/area/tools/accounts/x/save", _accounts.x_save_route, ["POST"])
    # Knowledge & Memory group — Knowledge sub-tab (Phase 6d). vis-network graph
    # rebuilt in Jinja (red-team A3); dream-cycle config + wiki vault deferred.
    _add_route(app, "/area/knowledge-memory/knowledge/memory-toggle", _knowledge.memory_toggle_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/knowledge/dream", _knowledge.dream_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/knowledge/edit", _knowledge.edit_route, ["GET"])
    _add_route(app, "/area/knowledge-memory/knowledge/edit", _knowledge.save_entity_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/knowledge/delete", _knowledge.delete_entity_route, ["POST"])
    # Knowledge & Memory group — Documents sub-tab (Phase 6e). Heavy ops off-loop.
    _add_route(app, "/area/knowledge-memory/documents/save-embedding", _documents.save_embedding_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/documents/rebuild-vectors", _documents.rebuild_vectors_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/documents/rebuild-memory", _documents.rebuild_memory_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/documents/upload", _documents.upload_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/documents/delete", _documents.delete_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/documents/clear-all", _documents.clear_all_route, ["POST"])
    # Knowledge & Memory group — Tracker sub-tab (Phase 6e). No sync concept.
    _add_route(app, "/area/knowledge-memory/tracker/toggle", _tracker.toggle_route, ["POST"])
    _add_route(app, "/area/knowledge-memory/tracker/clear-all", _tracker.clear_all_route, ["POST"])
    # Workflows area (Phase 7a) — feature gate (red-team A5). RUN confirm-gated
    # + safety_mode surfaced (red-team S7/#8). Visual step-builder / trigger
    # wizard / webhook UI deferred. POSTs don't conflict with the GET subtab route.
    _add_route(app, "/area/workflows/save", _workflows.save_route, ["POST"])
    _add_route(app, "/area/workflows/run", _workflows.run_route, ["POST"])
    _add_route(app, "/area/workflows/stop", _workflows.stop_route, ["POST"])
    _add_route(app, "/area/workflows/toggle", _workflows.toggle_route, ["POST"])
    _add_route(app, "/area/workflows/duplicate", _workflows.duplicate_route, ["POST"])
    _add_route(app, "/area/workflows/delete", _workflows.delete_route, ["POST"])
    _add_route(app, "/area/workflows/approve", _workflows.approve_route, ["POST"])
    _add_route(app, "/area/workflows/deny", _workflows.deny_route, ["POST"])
    # System group — System sub-tab (Phase 7b). ngrok authtoken masked (S3).
    _add_route(app, "/area/system/system/tool-toggle", _system.tool_toggle_route, ["POST"])
    _add_route(app, "/area/system/system/workspace", _system.workspace_route, ["POST"])
    _add_route(app, "/area/system/system/shell-blocked", _system.shell_blocked_route, ["POST"])
    _add_route(app, "/area/system/system/ops", _system.ops_route, ["POST"])
    _add_route(app, "/area/system/system/tunnel", _system.tunnel_route, ["POST"])
    _add_route(app, "/area/system/system/tunnel-clear", _system.tunnel_clear_route, ["POST"])
    _add_route(app, "/area/system/system/log-level", _system.log_level_route, ["POST"])
    # System group — Utilities sub-tab (Phase 7b).
    _add_route(app, "/area/system/utilities/toggle", _utilities.toggle_route, ["POST"])
    # System group — Preferences sub-tab (Phase 7b). Update + Migration deferred.
    _add_route(app, "/area/system/preferences/identity", _preferences.identity_route, ["POST"])
    _add_route(app, "/area/system/preferences/self-improvement", _preferences.self_improvement_route, ["POST"])
    _add_route(app, "/area/system/preferences/window-mode", _preferences.window_mode_route, ["POST"])
    _add_route(app, "/area/system/preferences/dream-toggle", _preferences.dream_toggle_route, ["POST"])
    _add_route(app, "/area/system/preferences/dream-window", _preferences.dream_window_route, ["POST"])


def _add_route(app, path: str, handler, methods: list[str]) -> None:
    """Add a route on NiceGUI's app (add_route) or plain Starlette (router)."""
    if hasattr(app, "add_route"):
        app.add_route(path, handler, methods=methods)
    else:
        app.router.add_route(path, handler, methods=methods)


def _mount_static(app, path: str, directory) -> None:
    """Mount StaticFiles on NiceGUI's app (add_static_files) or plain Starlette."""
    if hasattr(app, "add_static_files"):
        app.add_static_files(path, str(directory))
    else:
        app.router.mount(path, StaticFiles(directory=str(directory)))
