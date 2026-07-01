"""Providers settings sub-tab (Phase 5a) — cloud API-key rows + local Ollama.

Parity slice: the 9 cloud API-key rows (masked status + Save + Clear) and the
Ollama local daemon row, plus a catalog-refresh trigger. Custom-endpoint CRUD
and the Codex device-login UI are deferred to a follow-up slice (flagged); the
Models sub-tab lands in Phase 5b.

Secret rule (red-team S3): status is masked via ``api_keys.key_status`` —
plaintext never reaches a template. Writes go through ``set_key``/``delete_key``.
The validator asymmetry from the NiceGUI tab is preserved: ollama_cloud /
openrouter / anthropic / google BLOCK on invalid; xai / minimax warn-but-save.
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.api_keys import delete_key, set_key
from row_bot.models import _ollama_base_url, _ollama_reachable, list_local_models
from row_bot.providers.auth_store import PROVIDER_API_KEY_ENV
from row_bot.providers.catalog import list_provider_definitions
from row_bot.web.console import _templates, action_fragment
from row_bot.web.secrets import masked_key_status

# Validators that refuse the save on failure (the rest warn-but-save).
_BLOCKING_VALIDATORS = {
    "validate_ollama_cloud_key",
    "validate_openrouter_key",
    "validate_anthropic_key",
    "validate_google_key",
}
# NOTE: openai / opencode_zen / opencode_go have NO validator (save unconditionally).
_VALIDATORS = {
    "OLLAMA_API_KEY": "validate_ollama_cloud_key",
    "OPENROUTER_API_KEY": "validate_openrouter_key",
    "ANTHROPIC_API_KEY": "validate_anthropic_key",
    "GOOGLE_API_KEY": "validate_google_key",
    "XAI_API_KEY": "validate_xai_key",
    "MINIMAX_API_KEY": "validate_minimax_key",
}

# Boundary allowlist — reject env values that aren't a known provider key
# (validate at the route, not just at the loopback gate).
_KNOWN_ENVS = set(PROVIDER_API_KEY_ENV.values())


def _clear_runtime_cache() -> None:
    """Drop cached agent + LLM clients so a new key takes effect immediately."""
    try:
        from row_bot.agent import clear_agent_cache
        clear_agent_cache()
    except Exception:
        pass
    try:
        from row_bot.models import clear_llm_cache
        clear_llm_cache()
    except Exception:
        pass


def provider_rows() -> list[dict]:
    """One masked-status row per cloud API provider (order = PROVIDER_API_KEY_ENV)."""
    defs = {p["id"]: p for p in list_provider_definitions()}
    rows: list[dict] = []
    for provider_id, env in PROVIDER_API_KEY_ENV.items():
        definition = defs.get(provider_id, {})
        status = masked_key_status(env)
        rows.append({
            "provider_id": provider_id,
            "name": definition.get("display_name") or provider_id,
            "env": env,
            "base_url": definition.get("base_url") or "",
            "has_secret": status["has_secret"],
            "source_label": status["source_label"],
            "fingerprint": status["fingerprint"],
        })
    return rows


def ollama_row() -> dict:
    reachable = bool(_ollama_reachable(timeout=1.0))
    return {
        "name": "Ollama (local)",
        "reachable": reachable,
        "base_url": _ollama_base_url() if reachable else "",
        "model_count": len(list_local_models()) if reachable else 0,
    }


def save_provider_key(env: str, value: str) -> dict:
    if env not in _KNOWN_ENVS:
        return {"ok": False, "message": "Unknown provider."}
    value = (value or "").strip()
    if not value:
        return {"ok": False, "message": "Enter a key first."}
    valid = True
    validator_name = _VALIDATORS.get(env)
    if validator_name:
        from row_bot import models as _models
        fn = getattr(_models, validator_name, None)
        if fn is not None:
            try:
                valid = bool(fn(value))
            except Exception:
                valid = False
            if not valid and validator_name in _BLOCKING_VALIDATORS:
                return {"ok": False, "message": "Key failed validation — not saved."}
    set_key(env, value)
    _clear_runtime_cache()
    return {"ok": True, "message": "Key saved." if valid else "Key saved (validation warning)."}


def clear_provider_key(env: str) -> dict:
    if env not in _KNOWN_ENVS:
        return {"ok": False, "message": "Unknown provider."}
    delete_key(env)
    _clear_runtime_cache()
    return {"ok": True, "message": "Key cleared."}


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context
    ctx = console_context(request, area="models-providers")
    ctx["providers"] = provider_rows()
    ctx["ollama"] = ollama_row()
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/providers.html").render(**_ctx(request, **extra))


async def subtab_providers(request: Request) -> HTMLResponse:
    return HTMLResponse(render_fragment(request))


async def save_key_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = save_provider_key(form.get("env", ""), form.get("value", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def clear_key_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = clear_provider_key(form.get("env", ""))
    return HTMLResponse(action_fragment(request, render_fragment, result))
