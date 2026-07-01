"""Models settings sub-tab (Phase 5b) — default brain model + context window +
catalog refresh trigger.

Image / video / vision model defaults and the full catalog browser are deferred
(flagged): image/video need their tool-enabled state wired + verified, and
vision's canonical write path runs through the live ``AppState.vision_service``
instance (red-team A2 — HTMX handlers never touch AppState). Vision lands once
AppState is extracted to a pure module (Phase 9, red-team F7/A2).

All reads/writes here go through pure module functions (``models`` /
``model_catalog_cache``) — never AppState.
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.models import (
    CONTEXT_SIZE_OPTIONS,
    CLOUD_CONTEXT_SIZE_OPTIONS,
    get_context_policy,
    get_current_model,
    set_cloud_context_size,
    set_context_size,
    set_model,
)
from row_bot.providers.model_catalog_cache import (
    is_model_catalog_refresh_running,
    start_model_catalog_refresh_background,
)
from row_bot.web.console import _templates, action_fragment

_MAX_OPTIONS = 400


def _clear_agent_cache() -> None:
    try:
        from row_bot.agent import clear_agent_cache
        clear_agent_cache()
    except Exception:
        pass


def _model_options(current: str) -> list[str]:
    from row_bot.models import list_cloud_models, list_local_models

    options = {current}
    options.update(list_local_models())
    options.update(list_cloud_models())
    return sorted(options)[:_MAX_OPTIONS]


def models_data() -> dict:
    current = get_current_model()
    policy = get_context_policy(current)
    return {
        "current_model": current,
        "model_options": _model_options(current),
        "context": {
            "policy_kind": policy.policy_kind,  # "provider" => cloud context
            "effective": policy.effective_context,
            "native_max": policy.native_max,
            "user_cap": policy.user_cap,
            "local_options": list(CONTEXT_SIZE_OPTIONS),
            "cloud_options": list(CLOUD_CONTEXT_SIZE_OPTIONS),
        },
        "catalog": {"running": bool(is_model_catalog_refresh_running())},
    }


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="models-providers")
    ctx.update(models_data())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/models.html").render(**_ctx(request, **extra))


async def subtab_models(request: Request) -> HTMLResponse:
    return HTMLResponse(render_fragment(request))


async def set_model_route(request: Request) -> HTMLResponse:
    form = await request.form()
    model = (form.get("model") or "").strip()
    if not model:
        return HTMLResponse(render_fragment(request, flash="No model selected.", flash_ok=False))
    try:
        set_model(model)
        _clear_agent_cache()
        flash, ok = "Default model updated.", True
    except Exception:
        flash, ok = "Could not set that model.", False
    return HTMLResponse(action_fragment(request, render_fragment, {"ok": ok, "message": flash}))


async def set_context_route(request: Request) -> HTMLResponse:
    form = await request.form()
    kind = form.get("kind", "local")
    try:
        size = int(form.get("size") or 0)
    except (TypeError, ValueError):
        return HTMLResponse(render_fragment(request, flash="Invalid context size.", flash_ok=False))
    try:
        if kind == "cloud":
            set_cloud_context_size(size)
        else:
            set_context_size(size)
        _clear_agent_cache()
        flash, ok = "Context window updated.", True
    except Exception:
        flash, ok = "Could not set context window.", False
    return HTMLResponse(action_fragment(request, render_fragment, {"ok": ok, "message": flash}))


async def refresh_catalog_route(request: Request) -> HTMLResponse:
    try:
        start_model_catalog_refresh_background(reason="console", force=True)
        flash, ok = "Refreshing model catalog…", True
    except Exception:
        flash, ok = "Could not start catalog refresh.", False
    return HTMLResponse(action_fragment(request, render_fragment, {"ok": ok, "message": flash}))
