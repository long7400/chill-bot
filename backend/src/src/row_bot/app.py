"""Row-Bot admin console server.

A plain Starlette ASGI app served by uvicorn (NiceGUI was dropped in Phase 9).
The HTMX/Alpine console registers onto this app via ``row_bot.web.register``.

Run:   python app.py              →   http://localhost:8080
    ROW_BOT_PORT=8081 python app.py → http://localhost:8081
"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import builtins
import logging
import os
import sys
import time

_APP_BOOT_STARTED = time.perf_counter()
_LAUNCH_SESSION_ID = os.environ.get("ROW_BOT_LAUNCH_SESSION_ID", "")
_FIRST_LAUNCHER_PING_LOGGED = False
_DISCORD_BENIGN_VOICE_LOGGERS = (
    "discord.client",
    "discord.gateway",
)

# ── Configure root logger (same as production app) ──────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
    stream=sys.stderr,
)
for _noisy in ("httpx", "httpcore", "urllib3", "asyncio", "multipart",
               "watchfiles", "uvicorn.error", "uvicorn.access",
               "sentence_transformers", "transformers", "huggingface_hub",
               "googleapiclient", "googleapiclient.discovery_cache",
               "primp", "ddgs", "ddgs.ddgs",
               "streamlit", "kaleido", "choreographer", "pyngrok",
               "pyngrok.process", "pyngrok.process.ngrok"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)
for _discord_noisy in _DISCORD_BENIGN_VOICE_LOGGERS:
    logging.getLogger(_discord_noisy).setLevel(logging.ERROR)

os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")
from row_bot.brand import APP_DISPLAY_NAME, APP_HOST_ENV, APP_PING_ID, APP_USER_AGENT
from row_bot.data_paths import get_row_bot_data_dir
from row_bot.version import __version__ as _app_version
os.environ.setdefault("USER_AGENT", APP_USER_AGENT)

logger = logging.getLogger(__name__)


def _app_boot_event(event: str, **fields) -> None:
    elapsed_ms = (time.perf_counter() - _APP_BOOT_STARTED) * 1000.0
    compact = " ".join(f"{key}={value}" for key, value in fields.items() if value is not None)
    logger.info(
        "app.boot.%s elapsed_ms=%.1f session=%s%s%s",
        event,
        elapsed_ms,
        _LAUNCH_SESSION_ID,
        " " if compact else "",
        compact,
    )


_app_boot_event("module_logger_ready", python=sys.executable, cwd=os.getcwd())

try:
    from row_bot.migration.row_bot_legacy_rebrand import ensure_legacy_rebrand_migration

    _migration_result = ensure_legacy_rebrand_migration()
    if _migration_result.get("status") in {"completed", "already_completed"}:
        _migration_status = str(_migration_result.get("status") or "").replace("_", " ")
        _migration_report = _migration_result.get("report_path", "")
        if _migration_report:
            logger.info("%s data migration %s; report=%s", APP_DISPLAY_NAME, _migration_status, _migration_report)
        else:
            logger.info("%s data migration %s", APP_DISPLAY_NAME, _migration_status)
    for _warning in _migration_result.get("warnings", [])[:5]:
        logger.warning("%s migration warning: %s", APP_DISPLAY_NAME, _warning)
except Exception:
    logger.exception("%s data migration failed", APP_DISPLAY_NAME)
    raise


def _safe_console_print(message: object) -> None:
    text = str(message)
    encoding = getattr(sys.stdout, "encoding", None) or "utf-8"
    try:
        builtins.print(text)
    except UnicodeEncodeError:
        builtins.print(text.encode(encoding, errors="replace").decode(encoding, errors="replace"))

from row_bot.stability import (
    install_asyncio_exception_handler,
    mark_shutdown,
    record_client_error,
    setup_stability_monitoring,
    start_performance_monitor,
    stop_performance_monitor,
)

setup_stability_monitoring()

try:
    from row_bot.startup_diagnostics import preflight_optional_native_packages

    preflight_optional_native_packages(logger)
except Exception:
    logger.debug("Startup diagnostics failed", exc_info=True)

from fastapi import FastAPI
from row_bot.app_port import get_app_port

# The root ASGI app. FastAPI is a Starlette subclass, so the existing lifespan,
# middleware, ``add_route``/``mount`` registrations, and the HTMX console all
# carry over unchanged; uvicorn still serves it from the ``__main__`` block.
# The versioned JSON REST surface (``/api/v1``) is mounted on this same root
# (not a sub-app) so FastAPI dependency overrides propagate app-wide.
#
# Starlette 1.x uses a single async ``lifespan`` context manager instead of
# the legacy on_startup/on_shutdown lists. ``on_startup`` / ``on_shutdown``
# (defined below) are reused verbatim — late-bound at server start.
@asynccontextmanager
async def _lifespan(_app):  # noqa: ARG001
    await on_startup()
    yield
    await on_shutdown()


app = FastAPI(
    lifespan=_lifespan,
    # OpenAPI for the /api/v1 JSON surface only. /docs and /redoc are disabled
    # so no unauthenticated API browser leaks at root — the HTMX console stays
    # the sole root surface (byte-identical to pre-swap).
    openapi_url="/api/v1/openapi.json",
    docs_url=None,
    redoc_url=None,
)

# Wire the versioned JSON REST API onto the root app. /api/v1 is already
# ungated by ConsoleGateMiddleware (web/security.py _UNGATED_PREFIXES); the
# real auth gate is the JWT dependency each protected route declares (Phase 3).
from row_bot.api import mount as _mount_api  # noqa: E402

_mount_api(app)
_APP_PORT = get_app_port()
_APP_HOST = os.environ.get(APP_HOST_ENV) or None


# ── UI package ───────────────────────────────────────────────────────────────
from row_bot.ui.state import (
    AppState,
)
from row_bot.ui.helpers import (
    is_first_run,
)

# ── Backend imports ──────────────────────────────────────────────────────────
from row_bot.models import (
    get_current_model, is_cloud_available,
)
from row_bot.api_keys import apply_keys
from row_bot.memory_extraction import (
    mark_user_activity, schedule_idle_extraction, start_periodic_extraction,
)
from row_bot.dream_cycle import start_dream_loop
from row_bot.tasks import (
    ensure_task_schema,
    seed_default_tasks,
    start_task_scheduler,
)

# ── Channels ─────────────────────────────────────────────────────────────────
from row_bot.channels import config as _ch_config
from row_bot.channels import registry as _ch_registry


# ═════════════════════════════════════════════════════════════════════════════
# SINGLETON STATE
# ═════════════════════════════════════════════════════════════════════════════

state = AppState()
state.show_onboarding = is_first_run()


# ═════════════════════════════════════════════════════════════════════════════
# OAUTH TOKEN HEALTH
# ═════════════════════════════════════════════════════════════════════════════

def _check_oauth_tokens(_st=None) -> list[str]:
    """Check Gmail & Calendar OAuth tokens if those tools are enabled.

    Attempts silent refresh when possible.  Returns a list of warning
    strings (empty if everything is healthy).  If *_st* is provided,
    warnings are also appended to ``_st.startup_warnings``.
    """
    from row_bot.tools import registry as _reg
    warnings: list[str] = []

    for tool_name, display in [("gmail", "Gmail"), ("calendar", "Calendar"), ("x", "X (Twitter)")]:
        if not _reg.is_enabled(tool_name):
            continue
        tool = _reg.get_tool(tool_name)
        if tool is None or not tool.is_authenticated():
            continue
        try:
            status, detail = tool.check_token_health()
            if status in ("valid", "refreshed"):
                label = "token healthy" if status == "valid" else "token refreshed"
                _safe_console_print(f"[oauth] ✅ {display} {label}")
            elif status == "expired":
                msg = f"⚠️ {display} token expired — re-authenticate in Settings → Accounts"
                warnings.append(msg)
                _safe_console_print(f"[oauth] {msg}")
            elif status == "error":
                msg = f"⚠️ {display} token error: {detail}"
                warnings.append(msg)
                _safe_console_print(f"[oauth] {msg}")
        except Exception as exc:
            logger.warning("OAuth check failed for %s: %s", display, exc)

    if _st is not None:
        _st.startup_warnings.extend(warnings)
    return warnings


def _check_github_account_health(_st=None) -> list[str]:
    """Check configured GitHub credentials without warning for anonymous use."""
    warnings: list[str] = []
    try:
        import row_bot.github_account as github_account

        status = github_account.get_verified_github_account_status(use_cache=True)
        if status.source and status.state in {
            github_account.GITHUB_STATE_INVALID_TOKEN,
            github_account.GITHUB_STATE_RATE_LIMITED,
            github_account.GITHUB_STATE_SECONDARY_LIMITED,
            github_account.GITHUB_STATE_OFFLINE,
        }:
            msg = f"GitHub account needs attention: {status.settings_message or status.message}"
            warnings.append(msg)
            _safe_console_print(f"[github] {msg}")
        elif status.connected:
            user = f" as {status.user}" if status.user else ""
            _safe_console_print(f"[github] GitHub API healthy{user}")
    except Exception as exc:
        logger.warning("GitHub account health check failed: %s", exc)

    if _st is not None:
        _st.startup_warnings.extend(warnings)
    return warnings


def _periodic_oauth_check():
    """Background OAuth health check — runs every 6 hours."""
    warnings = _check_oauth_tokens()
    warnings.extend(_check_github_account_health())
    if warnings:
        from row_bot.notifications import notify as _oauth_notify
        for msg in warnings:
            _oauth_notify("Account Issue", msg, sound="default",
                          icon="⚠️", toast_type="warning")


# ═════════════════════════════════════════════════════════════════════════════
# STARTUP / SHUTDOWN
# ═════════════════════════════════════════════════════════════════════════════

async def on_startup():
    import row_bot.ui.state as _st

    _st.startup_ready = False
    _st.startup_status = "Starting Row-Bot..."
    if os.environ.get("ROW_BOT_CONSOLE_ROOT", "").strip().lower() == "nicegui":
        logger.warning(
            "ROW_BOT_CONSOLE_ROOT=nicegui ignored — NiceGUI was removed in Phase 9; "
            "rollback by reverting the Phase 9 commits."
        )
    _app_boot_event("startup_shell_ready", port=_APP_PORT)
    logger.info(
        "%s startup shell ready; scheduling background startup (session=%s)",
        APP_DISPLAY_NAME,
        os.environ.get("ROW_BOT_LAUNCH_SESSION_ID", ""),
    )
    asyncio.create_task(_run_startup_sequence_guarded(), name="row-bot-startup-sequence")


async def _run_startup_sequence_guarded():
    try:
        await _run_startup_sequence()
    except Exception as exc:
        import row_bot.ui.state as _st

        _st.startup_status = f"Startup error: {exc}"
        _st.startup_warnings.append(str(exc))
        logger.exception("%s background startup failed", APP_DISPLAY_NAME)


async def _run_startup_sequence():
    _app_boot_event("startup_sequence_start")
    install_asyncio_exception_handler()
    start_performance_monitor()
    # Attach persistent file logging (daily JSONL to the Row-Bot data dir).
    from row_bot.logging_config import setup_file_logging
    setup_file_logging()

    try:
        from row_bot.startup_diagnostics import preflight_required_runtime_packages
        preflight_required_runtime_packages(logger)
    except Exception:
        logger.debug("Required runtime diagnostics failed", exc_info=True)

    # Kill orphaned ngrok processes from previous runs
    from row_bot.tunnel import kill_stale_ngrok
    kill_stale_ngrok()

    import row_bot.ui.state as _st

    logger.info("%s startup initiated", APP_DISPLAY_NAME)
    try:
        from row_bot.data_paths import describe_data_paths
        logger.info("%s data paths: %s", APP_DISPLAY_NAME, describe_data_paths())
    except Exception:
        logger.debug("Could not describe %s data paths", APP_DISPLAY_NAME, exc_info=True)

    def _set(msg: str):
        _st.startup_status = msg
        _app_boot_event("startup_phase", status=msg)
        _safe_console_print(f"[startup] {msg}")

    _set("🔑 Applying API keys…")
    await asyncio.to_thread(apply_keys)

    from row_bot.models import fetch_context_catalog
    _set("📊 Fetching context catalog…")
    await asyncio.to_thread(fetch_context_catalog)

    if is_cloud_available():
        _set("☁️ Loading cached model catalog...")
        state.current_model = get_current_model()

    _set("🔄 Scheduling memory extraction…")
    await asyncio.to_thread(start_periodic_extraction)
    await asyncio.to_thread(schedule_idle_extraction)

    _set("🌙 Starting dream cycle daemon…")
    await asyncio.to_thread(start_dream_loop)

    _set("⬆ Starting release-status scheduler…")
    try:
        from row_bot.updater import start_update_scheduler
        await asyncio.to_thread(start_update_scheduler)
    except Exception as exc:
        logger.warning("Updater scheduler failed to start (non-fatal): %s", exc)

    _set("⚡ Loading workflows…")
    try:
        await asyncio.to_thread(ensure_task_schema)
        await asyncio.to_thread(lambda: (seed_default_tasks(), start_task_scheduler()))
    except Exception as exc:
        logger.warning("Workflow startup skipped after task DB repair failure: %s", exc)
        _st.startup_warnings.append(
            "Workflow data is temporarily unavailable. "
            "Run launcher.py --reset-tasks-db if it does not recover after restart."
        )

    # Resolve the JWT signing secret + open the token store now so a missing/
    # empty secret fails fast at startup (Phase 3 RT3/RT13) instead of on the
    # first auth request. The secret is persistent (env > keyring > 0600 file).
    _set("⚡ Preparing API auth…")
    try:
        from row_bot.api import auth as _api_auth

        await asyncio.to_thread(_api_auth.bootstrap)
    except Exception as exc:
        logger.exception("API auth bootstrap failed: %s", exc)
        _st.startup_warnings.append(
            "API auth is unavailable: token mint/refresh will fail until the "
            "JWT signing secret is configured."
        )

    # Reverse-proxy invariant: the /api/v1/auth/token mint is gated by
    # require_loopback on request.client.host. Behind a proxy that is only safe
    # if uvicorn reports the REAL client IP — which needs uvicorn's default
    # proxy_headers=True + forwarded_allow_ips including the proxy peer, plus
    # Caddy setting X-Forwarded-For. A non-loopback bind means the mint's safety
    # then depends entirely on that proxy, so surface it (see docs/api-auth.md
    # "Reverse-proxy invariant"). Loopback bind (the default) is safe out-of-box.
    from row_bot.web.security import is_loopback_peer as _is_loopback_host

    if _APP_HOST and not _is_loopback_host(_APP_HOST):
        _st.startup_warnings.append(
            f"API bound to non-loopback host '{_APP_HOST}': the "
            "/api/v1/auth/token loopback mint relies on a fronting proxy with "
            "uvicorn proxy_headers + X-Forwarded-For (see docs/api-auth.md "
            "'Reverse-proxy invariant'). Verify before exposing externally."
        )

    try:
        from row_bot.providers.model_catalog_cache import schedule_model_catalog_refresh_jobs
        await asyncio.to_thread(schedule_model_catalog_refresh_jobs)
    except Exception as exc:
        logger.warning("Model catalog refresh scheduler failed to start (non-fatal): %s", exc)

    _set("🔌 Starting MCP servers…")
    try:
        from row_bot.mcp_client.runtime import discover_enabled_servers
        await asyncio.to_thread(discover_enabled_servers)
    except Exception as exc:
        logger.warning("MCP startup skipped (non-fatal): %s", exc)

    # Pre-warm agent graph so first thread switch is fast
    _set("🧠 Building agent graph…")
    try:
        from row_bot.agent import get_agent_graph
        await asyncio.to_thread(get_agent_graph)
    except Exception as exc:
        logger.warning("Agent graph pre-warm failed (non-fatal): %s", exc)

    # ── Load Plugins ────────────────────────────────────────────────────────
    _set("🔌 Loading plugins…")
    try:
        from row_bot.plugins import load_plugins
        results = await asyncio.to_thread(load_plugins)
        loaded = sum(1 for r in results if r.success)
        failed = sum(1 for r in results if not r.success)
        if loaded or failed:
            _safe_console_print(f"[startup] 🔌 Plugins: {loaded} loaded, {failed} failed")
        for r in results:
            if not r.success and r.error:
                _st.startup_warnings.append(f"⚠️ Plugin '{r.plugin_id}' failed: {r.error}")
    except Exception as exc:
        logger.warning("Plugin loading failed (non-fatal): %s", exc)

    # Auto-start channels via registry
    _set("📡 Starting channels…")
    # Ensure channel modules are imported so they self-register
    import row_bot.channels.telegram # noqa: F401
    import row_bot.channels.slack # noqa: F401
    import row_bot.channels.sms # noqa: F401
    import row_bot.channels.discord_channel # noqa: F401
    import row_bot.channels.whatsapp # noqa: F401
    try:
        from row_bot.channels.auth_store import migrate_legacy_channel_secrets
        migrated = await asyncio.to_thread(
            migrate_legacy_channel_secrets,
            _ch_registry.all_channels(),
        )
        if migrated.get("migrated"):
            _safe_console_print(
                f"[startup] 🔐 Migrated {migrated['migrated']} channel credential(s) "
                "to channel keyring"
            )
        if migrated.get("failed"):
            logger.warning(
                "Channel credential migration skipped %s field(s); legacy fallback remains active",
                migrated["failed"],
            )
    except Exception as exc:
        logger.warning(
            "Channel credential migration skipped; legacy fallback remains active: %s",
            exc,
        )
    for _ch in _ch_registry.all_channels():
        if _ch_config.get(_ch.name, "auto_start", False):
            try:
                ok = await _ch.start()
                if ok:
                    _safe_console_print(f"[startup] ✅ {_ch.display_name} auto-started")
                else:
                    _st.startup_warnings.append(
                        f"⚠️ {_ch.display_name} failed to auto-start — check Settings → Channels"
                    )
            except Exception as exc:
                _st.startup_warnings.append(
                    f"⚠️ {_ch.display_name} failed to auto-start: {exc}"
                )

    # Auto-start tunnel if it was enabled before restart
    _main_app_tunnel = _ch_config.get("tunnel", "tunnel_main_app", False)
    if isinstance(_main_app_tunnel, list) and _main_app_tunnel:
        _main_app_tunnel = _main_app_tunnel[0] is True
        _ch_config.set("tunnel", "tunnel_main_app", _main_app_tunnel)
    if _main_app_tunnel is True:
        try:
            from row_bot.tunnel import tunnel_manager
            if tunnel_manager.is_available():
                tunnel_manager.start_tunnel(_APP_PORT, label="main_app")
                _safe_console_print(f"[startup] ✅ Main-app tunnel auto-started on port {_APP_PORT}")
        except Exception as exc:
            _st.startup_warnings.append(f"⚠️ Tunnel failed to auto-start: {exc}")

    # ── Proactive OAuth token health check ───────────────────────────
    await asyncio.to_thread(_check_oauth_tokens, _st)
    await asyncio.to_thread(_check_github_account_health, _st)

    # Schedule periodic re-check every 6 hours
    try:
        from row_bot.tasks import _get_scheduler
        _sched = _get_scheduler()
        _sched.add_job(
            _periodic_oauth_check,
            trigger="interval",
            hours=6,
            id="oauth_token_health",
            replace_existing=True,
            coalesce=True,
            max_instances=1,
        )
        _safe_console_print("[startup] ⏱️ OAuth periodic check scheduled (every 6 h)")
    except Exception as exc:
        logger.warning("Could not schedule periodic OAuth check: %s", exc)

    try:
        from datetime import datetime, timedelta
        from row_bot.tasks import _get_scheduler
        from row_bot.threads import cleanup_old_checkpoints

        def _run_checkpoint_cleanup() -> None:
            try:
                from row_bot.memory_extraction import is_app_idle
                if not is_app_idle():
                    logger.info("Checkpoint cleanup deferred; app is active")
                    return
                cleanup_old_checkpoints()
            except Exception:
                logger.debug("Checkpoint cleanup failed", exc_info=True)

        _sched = _get_scheduler()
        _sched.add_job(
            _run_checkpoint_cleanup,
            trigger="interval",
            hours=6,
            id="checkpoint_cleanup",
            replace_existing=True,
            coalesce=True,
            max_instances=1,
            next_run_time=datetime.now() + timedelta(minutes=10),
        )
        _safe_console_print("[startup] 🧹 Checkpoint cleanup scheduled (idle, every 6 h)")
    except Exception as exc:
        logger.warning("Could not schedule checkpoint cleanup: %s", exc)

    # PTY bridge is started lazily when the user first opens the
    # terminal panel (ui/terminal_widget._wire_pty).  This ensures the
    # initial shell prompt flows through the registered xterm.js
    # callback instead of being consumed before the UI connects.
    _safe_console_print("[startup] 💻 Terminal bridge deferred to first panel open")

    # ── Idle browser-tab eviction ────────────────────────────────────
    try:
        from row_bot.tasks import _get_scheduler
        from row_bot.tools.browser_tool import get_session_manager as _get_bs_mgr

        def _evict_idle_browser_tabs() -> None:
            try:
                closed = _get_bs_mgr().evict_idle(ttl_seconds=600.0)
                if closed:
                    logger.info("browser: evicted %d idle tab(s)", closed)
            except Exception:
                logger.debug("browser idle eviction failed", exc_info=True)

        _sched = _get_scheduler()
        _sched.add_job(
            _evict_idle_browser_tabs,
            trigger="interval",
            minutes=5,
            id="browser_idle_eviction",
            replace_existing=True,
            coalesce=True,
            max_instances=1,
        )
        _safe_console_print("[startup] ⏱️ Browser idle-tab eviction scheduled (every 5 min, 10 min TTL)")
    except Exception as exc:
        logger.warning("Could not schedule browser idle eviction: %s", exc)

    _set("✅ Ready")
    _st.startup_ready = True
    _app_boot_event("startup_sequence_complete")
    logger.info("%s startup complete", APP_DISPLAY_NAME)


# ── Webhook API Route ────────────────────────────────────────────────────────

from starlette.requests import Request
from starlette.staticfiles import StaticFiles
from starlette.responses import JSONResponse

from row_bot.utils.text import strip_surrogates


def _scrub_surrogates(value):
    """Recursively strip lone UTF-16 surrogates so the payload survives UTF-8.

    Mirrors the deleted socketio-only ``_patch_json_serializer._strip``:
    walks ``str``/``dict``/``list``/``tuple`` and removes surrogate code
    points (which ``orjson``/UTF-8 reject) via ``strip_surrogates``.  Other
    types (numbers, bools, None, objects) pass through untouched.
    """
    if isinstance(value, str):
        return strip_surrogates(value)
    if isinstance(value, dict):
        # Scrub keys too — a lone surrogate in a JSON key would still raise
        # UnicodeEncodeError at encode time. strip_surrogates no-ops on non-str,
        # so int/bool keys (e.g. webhook result maps) pass through unchanged.
        return {_scrub_surrogates(key): _scrub_surrogates(val) for key, val in value.items()}
    if isinstance(value, list):
        return [_scrub_surrogates(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_scrub_surrogates(item) for item in value)
    return value


class SafeJSONResponse(JSONResponse):
    """``JSONResponse`` that scrubs lone surrogates before UTF-8 encoding.

    Starlette's ``render`` forces ``ensure_ascii=False`` then ``.encode(
    "utf-8")``, which raises ``UnicodeEncodeError`` (→ HTTP 500) on a lone
    surrogate.  Server-derived fields such as ``startup_status`` or plugin
    warnings can carry surrogates scraped from PDFs/web pages, so every
    dynamic ``/api/*`` payload is returned through this subclass.
    """

    def render(self, content) -> bytes:
        return super().render(_scrub_surrogates(content))


async def _launcher_ping_handler(request: Request) -> SafeJSONResponse:  # noqa: ARG001
    """Identify this process to the desktop launcher."""
    global _FIRST_LAUNCHER_PING_LOGGED
    if not _FIRST_LAUNCHER_PING_LOGGED:
        _FIRST_LAUNCHER_PING_LOGGED = True
        _app_boot_event("first_launcher_ping", port=_APP_PORT)
    return SafeJSONResponse({"app": APP_PING_ID, "version": _app_version, "port": _APP_PORT})


async def _startup_state_handler(request: Request) -> SafeJSONResponse:  # noqa: ARG001
    """Expose startup state for the browser-side splash handoff."""
    import row_bot.ui.state as _st

    return SafeJSONResponse({
        "ready": bool(_st.startup_ready),
        "status": str(_st.startup_status or ""),
        "warnings": len(_st.startup_warnings),
    })


async def _webhook_handler(request: Request) -> SafeJSONResponse:
    """Handle POST /api/webhook/{task_id} for webhook-triggered tasks."""
    task_id = request.path_params.get("task_id", "")
    secret = request.query_params.get("secret")
    try:
        payload = await request.json()
    except Exception:
        payload = {}
    from row_bot.tasks import handle_webhook
    result = handle_webhook(task_id, secret=secret, payload=payload)
    status_code = 200 if result.get("status") == "ok" else 400
    return SafeJSONResponse(result, status_code=status_code)


async def _client_error_handler(request: Request) -> SafeJSONResponse:
    """Capture browser-side JavaScript errors for local diagnostics."""
    try:
        payload = await request.json()
    except Exception:
        payload = {}
    if isinstance(payload, dict) and payload.get("kind") == "activity":
        mark_user_activity(str(payload.get("event") or "client activity"))
    record_client_error(payload if isinstance(payload, dict) else {"payload": payload})
    return SafeJSONResponse({"ok": True})


_shutdown_cleanup_started = False


async def _cleanup_runtime(reason: str = "shutdown") -> None:
    """Stop long-lived helpers before the process exits."""
    global _shutdown_cleanup_started
    if _shutdown_cleanup_started:
        return
    _shutdown_cleanup_started = True

    cleanup_started = time.perf_counter()
    stop_performance_monitor()
    mark_shutdown(reason)
    _safe_console_print(f"[shutdown] Cleaning up sessions ({reason})...")
    try:
        # Stop channels before tunnels so webhook/socket clients can close cleanly.
        for _ch in _ch_registry.all_channels():
            try:
                if _ch.is_running():
                    await asyncio.wait_for(_ch.stop(), timeout=10)
                    _safe_console_print(f"[shutdown] {_ch.display_name} channel stopped")
            except asyncio.TimeoutError:
                _safe_console_print(f"[shutdown] {_ch.display_name} channel cleanup timed out")
            except Exception as exc:
                _safe_console_print(f"[shutdown] {_ch.display_name} channel cleanup error: {exc}")
    except Exception as exc:
        _safe_console_print(f"[shutdown] Channel registry cleanup error: {exc}")
    try:
        from row_bot.tools.browser_tool import get_session_manager as _get_bsm
        _get_bsm().kill_all()
        _safe_console_print("[shutdown] Browser session closed")
    except Exception as exc:
        _safe_console_print(f"[shutdown] Browser cleanup error: {exc}")
    try:
        from row_bot.tools.shell_tool import get_session_manager as _get_ssm
        _get_ssm().kill_all()
        _safe_console_print("[shutdown] Shell sessions closed")
    except Exception as exc:
        _safe_console_print(f"[shutdown] Shell cleanup error: {exc}")
    try:
        from row_bot.terminal_bridge import TerminalBridge
        if TerminalBridge.has_instance():
            TerminalBridge.destroy()
            _safe_console_print("[shutdown] Terminal bridge destroyed")
    except Exception as exc:
        _safe_console_print(f"[shutdown] Terminal bridge cleanup error: {exc}")
    try:
        from row_bot.tunnel import tunnel_manager
        tunnel_manager.stop_all()
        _safe_console_print("[shutdown] Tunnels closed")
    except Exception as exc:
        _safe_console_print(f"[shutdown] Tunnel cleanup error: {exc}")
    try:
        from row_bot.mcp_client.runtime import shutdown as _mcp_shutdown
        _mcp_shutdown()
        _safe_console_print("[shutdown] MCP sessions closed")
    except Exception as exc:
        _safe_console_print(f"[shutdown] MCP cleanup error: {exc}")
    _safe_console_print(f"[shutdown] Done in {(time.perf_counter() - cleanup_started):.1f}s")


async def _launcher_shutdown_handler(request: Request) -> JSONResponse:
    """Local launcher hook used for managed admin shutdown."""
    # Loopback-only shutdown — DNS-rebinding safe via ipaddress.is_loopback
    # (replaces the old ".endswith('127.0.0.1')" string check).
    from row_bot.web.security import is_loopback_peer

    if not is_loopback_peer(request.client.host if request.client else None):
        return JSONResponse({"ok": False, "error": "localhost only"}, status_code=403)

    async def _shutdown_soon() -> None:
        await asyncio.sleep(0.1)
        await _cleanup_runtime("launcher")
        logger.info("Launcher shutdown complete; exiting process")
        os._exit(0)

    asyncio.create_task(_shutdown_soon())
    return JSONResponse({"ok": True})


app.add_route("/api/launcher-ping", _launcher_ping_handler, methods=["GET"])
app.add_route("/api/startup-state", _startup_state_handler, methods=["GET"])
app.add_route("/api/launcher-shutdown", _launcher_shutdown_handler, methods=["POST"])
app.add_route("/api/webhook/{task_id}", _webhook_handler, methods=["POST"])
app.add_route("/api/client-error", _client_error_handler, methods=["POST"])


async def on_shutdown():
    await _cleanup_runtime()


# ═════════════════════════════════════════════════════════════════════════════
# ENTRY POINT
# ═════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    # HTMX/Alpine admin console at "/": register() mounts /static and adds every
    # console route (rebased from /* to /* in Phase 9c).
    from row_bot.web import register as _register_console
    _register_console(app)

    from row_bot.buddy.assets import buddy_static_dir

    _buddy_static_dir = buddy_static_dir()
    _buddy_static_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/_buddy", StaticFiles(directory=str(_buddy_static_dir)))

    # Serve per-thread media files (generated videos, etc.)
    from row_bot.threads import _MEDIA_DIR
    app.mount("/_media", StaticFiles(directory=str(_MEDIA_DIR)))

    # Serve user-downloaded font cache
    _font_cache = str(get_row_bot_data_dir() / "font_cache")
    if os.path.isdir(_font_cache):
        app.mount("/_fonts/cache", StaticFiles(directory=_font_cache))

    # The launcher (launcher.py) opens the browser; uvicorn only serves the
    # ASGI app. Reload is off — the launcher supervises the process.
    import uvicorn

    uvicorn.run(app, host=_APP_HOST or "127.0.0.1", port=_APP_PORT)
