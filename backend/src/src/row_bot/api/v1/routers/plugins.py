"""``GET /api/v1/plugins/{id}/config`` (Phase 5) — JWT-gated plugin config panel.

REST twin of the HTMX plugin config view (``/area/tools/plugins/{id}/config``).
The config-panel context is read from the console plugins view's
``plugin_state_view`` — view-coupled (deps + tests stub on the view namespace),
so the lift to ``services/`` is deferred to Phase 8; the import is deferred to
the handler. Unknown plugin id → 404 (``plugin_state_view`` returns ``None`` —
the resource does not exist).

Lives on the protected router (RT5). Sync registry reads → plain ``def`` (RT10).
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.plugins import PluginConfig

router = APIRouter(tags=["plugins"])


@router.get(
    "/plugins/{plugin_id}/config",
    response_model=PluginConfig,
    summary="Config-panel context for one plugin (masked keys + typed config).",
)
@to_api_exception
def plugin_config(plugin_id: str) -> PluginConfig:
    from row_bot.web.views import plugins as console_plugins

    state = console_plugins.plugin_state_view(plugin_id)
    if state is None:
        raise HTTPException(status_code=404, detail="Unknown plugin.")
    return PluginConfig(**state)
