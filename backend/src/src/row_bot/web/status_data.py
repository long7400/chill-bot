"""Pure status-pill data for the console (Phase 3).

Wraps :mod:`row_bot.ui.status_checks` (the source of truth) into serializable
pill dicts and ports the 5-minute cache + single-flight coalesce so a 30s
client poll never stacks heavy checks (red-team F5:
``await asyncio.to_thread`` + ``wait_for`` timeout; one slow check must not
starve the event loop).

Deliberately NiceGUI-free so it is unit-testable and safe for HTMX handlers
(red-team A2 — handlers never touch ``AppState``).
"""

from __future__ import annotations

import asyncio
import time

from row_bot.ui.status_checks import CheckResult, run_all_checks, run_light_checks

# 5-minute cache for heavy checks.
_CACHE_TTL = 300.0
# Bound a light-check refresh so a hung check can't stall the poll endpoint.
_LIGHT_TIMEOUT = 10.0

_cache: dict[str, CheckResult] = {}
_cache_time: float = 0.0
_refresh_task: asyncio.Task[list[CheckResult]] | None = None


def to_pill(result: CheckResult) -> dict:
    """Project a CheckResult into a JSON-safe pill DTO for templates."""
    return {
        "name": result.name,
        "status": result.status,  # ok | warn | error | inactive
        "label": result.status_label,
        "detail": result.detail,
        "tab": result.settings_tab,
        "color": result.dot_color,
    }


def _stale() -> bool:
    return not _cache or time.time() - _cache_time > _CACHE_TTL


def cached_pills() -> list[dict]:
    return [to_pill(r) for r in _cache.values()]


def placeholder_pills() -> list[dict]:
    return [to_pill(CheckResult("System", "inactive", "Checking status…"))]


def unavailable_pills() -> list[dict]:
    """Degraded fallback when the check layer itself raises (handler-caught)."""
    return [to_pill(CheckResult("System", "warn", "Status check unavailable — will retry."))]


async def refresh_light() -> list[dict]:
    """Return light-check pills, running them single-flight + timeout-bounded.

    Cache-fresh polls skip the run entirely; concurrent polls share one in-flight
    task (``asyncio.shield``); a timeout returns the last good cache instead of
    stacking requests. A check that exceeds the timeout still seeds the cache
    when it eventually completes (background ``add_done_callback``), so a slow
    check re-runs at most once per TTL rather than once per poll (red-team F5).
    """
    global _cache, _cache_time, _refresh_task

    if _cache and not _stale():
        return cached_pills()

    if _refresh_task is None or _refresh_task.done():
        _refresh_task = asyncio.create_task(asyncio.to_thread(run_light_checks))

        def _seed(task: asyncio.Task) -> None:
            # Warm the cache in the background so a timed-out-but-completing
            # run still pays off. Retrieving exception() avoids an unhandled-
            # exception warning when the check layer raises.
            global _cache, _cache_time
            if task.cancelled() or task.exception() is not None:
                return
            results = task.result()
            _cache = {r.name: r for r in results}
            _cache_time = time.time()

        _refresh_task.add_done_callback(_seed)

    try:
        results = await asyncio.wait_for(asyncio.shield(_refresh_task), timeout=_LIGHT_TIMEOUT)
    except asyncio.TimeoutError:
        # The shielded task keeps running; _seed will warm the cache on finish.
        return cached_pills() if _cache else placeholder_pills()

    _cache = {r.name: r for r in results}
    _cache_time = time.time()
    return cached_pills()


def force_full() -> list[dict]:
    """Run every check synchronously (explicit diagnosis click only)."""
    global _cache, _cache_time
    results = run_all_checks()
    _cache = {r.name: r for r in results}
    _cache_time = time.time()
    return [to_pill(r) for r in results]


# ───────────────────────────────────────────────────────────────────────────
# Health ribbon projection (Phase 2). Pure: turns the polled pill list into
# drill-able domain groups + an aggregate headline for the persistent MONITOR
# ribbon. The ribbon surfaces the live-polled subset; the full per-area
# readiness board lives on Overview (readiness.area_cards).
# ───────────────────────────────────────────────────────────────────────────

# settings_tab (legacy) → rail area slug a ribbon cell drills into. Each light
# check's CheckResult carries a settings_tab; this routes the cell's click.
PILL_AREA: dict[str, str] = {
    "Models": "models-providers",
    "Providers": "models-providers",
    "Channels": "channels",
    "System": "system",
    "Workflows": "workflows",
    "Tools": "tools",
    "Utilities": "tools",
    "Search": "tools",
    "MCP": "tools",
    "Plugins": "tools",
    "Skills": "tools",
    "Accounts": "tools",
    "Knowledge": "knowledge-memory",
}

# Area slug → rail label (grouping title + drill text). Mirrors areas.AREAS but
# stays in this lower layer to avoid an import cycle with readiness (which
# imports status_data).
AREA_TITLES: dict[str, str] = {
    "models-providers": "Models & Providers",
    "channels": "Channels",
    "tools": "Tools & Integrations",
    "knowledge-memory": "Knowledge & Memory",
    "workflows": "Workflows",
    "system": "System",
}

# Rail order for stable ribbon grouping.
_AREA_ORDER = (
    "models-providers", "channels", "tools",
    "knowledge-memory", "workflows", "system",
)

# Pill status severity (worst wins). inactive is below warn so it never degrades
# the headline — only warn/error count against readiness (Phase 2 decision A3).
_SEVERITY = {"ok": 0, "inactive": 1, "warn": 2, "error": 3}


def _worst_status(statuses: list[str]) -> str:
    """Most severe pill status (error > warn > inactive > ok)."""
    if not statuses:
        return "inactive"
    return max(statuses, key=lambda s: _SEVERITY.get(s, 0))


def _area_for_pill(pill: dict) -> str:
    """Rail area slug a pill drills into; unknown tabs fall back to System."""
    return PILL_AREA.get(pill.get("tab", ""), "system")


def ribbon_view(pills: list[dict]) -> dict:
    """Project polled pills into ribbon domain groups + an aggregate headline.

    Groups are keyed by area slug, each with its worst status, a ready/total
    count, and the area route + title. The headline rolls the groups up:
    any error → Down, any warn (no error) → Degraded: N areas, else Ready;
    inactive-only areas are reported as "not set up", never degraded.
    """
    by_area: dict[str, list[dict]] = {}
    for pill in pills:
        by_area.setdefault(_area_for_pill(pill), []).append(pill)

    groups: list[dict] = []
    for area in _AREA_ORDER:
        members = by_area.get(area)
        if not members:
            continue
        statuses = [p["status"] for p in members]
        groups.append({
            "area": area,
            "title": AREA_TITLES.get(area, area),
            "route": f"/area/{area}",
            "worst": _worst_status(statuses),
            "ready": sum(1 for s in statuses if s == "ok"),
            "total": len(members),
            "pills": members,
        })

    degraded = sum(1 for g in groups if g["worst"] == "warn")
    down = sum(1 for g in groups if g["worst"] == "error")
    not_setup = sum(1 for g in groups if g["worst"] == "inactive")

    if down:
        level, label = "down", f"Down: {down} area{'s' if down != 1 else ''}"
    elif degraded:
        level, label = "degraded", f"Degraded: {degraded} area{'s' if degraded != 1 else ''}"
    else:
        level, label = "ready", "System ready"

    return {
        "headline": {
            "level": level,  # ready | degraded | down
            "label": label,
            "degraded": degraded,
            "down": down,
            "not_setup": not_setup,
            "not_setup_label": (
                f"{not_setup} not set up" if not_setup else ""
            ),
        },
        "groups": groups,
    }


def degraded_view() -> dict:
    """Headline + groups for a systemic poll failure (handler-caught).

    Mirrors ``unavailable_pills`` as a single degraded System signal so a check-
    layer crash surfaces as "Degraded: 1 area" rather than an empty ribbon.
    """
    return ribbon_view([{
        "name": "System",
        "status": "warn",
        "label": "Unavailable",
        "detail": "Status check unavailable — will retry.",
        "tab": "System",
        "color": "#ff9800",
    }])
