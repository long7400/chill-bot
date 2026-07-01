"""Overview readiness board data (Phase 4).

Groups the surviving status checks into the 6 non-Overview areas, computes a
worst-status headline per card, and surfaces recent warn/error log events +
incomplete onboarding steps. Pure on purpose (no NiceGUI, no ``AppState``) so
it is unit-testable and safe for HTMX handlers (red-team A2).

Coverage invariant (red-team F3/C2/C3): every check in
``ui.status_checks.ALL_CHECKS`` appears in EXACTLY ONE area — enforced by
``tests/test_web_readiness.py``. ``check_tts`` (Phase 2) and ``check_buddy``
(Phase 8) are gone.
"""

from __future__ import annotations

import time

from row_bot.logging_config import read_recent_logs
from row_bot.ui.onboarding_state import SETUP_STEPS, onboarding_progress
from row_bot.ui.status_checks import (
    CheckResult,
    check_active_model,
    check_calendar_oauth,
    check_channels,
    check_cloud_api,
    check_disk_space,
    check_document_store,
    check_dream_cycle,
    check_faiss_index,
    check_github_oauth,
    check_gmail_oauth,
    check_logging,
    check_mcp,
    check_memory_extraction,
    check_network,
    check_ollama,
    check_plugins,
    check_search_tools,
    check_skills,
    check_task_scheduler,
    check_threads_db,
    check_tools,
    check_tracker,
    check_tunnel,
    check_wiki_vault,
    check_x_oauth,
)
from row_bot.web import status_data

# Area slug -> ordered check functions. The 6 cards (Overview is the board).
AREA_CHECKS: dict[str, list] = {
    "models-providers": [check_ollama, check_active_model, check_cloud_api],
    "channels": [check_channels, check_tunnel],
    "tools": [
        check_gmail_oauth, check_calendar_oauth, check_x_oauth, check_github_oauth,
        check_search_tools, check_tools, check_skills, check_mcp, check_plugins,
    ],
    "knowledge-memory": [
        check_memory_extraction, check_faiss_index, check_document_store,
        check_wiki_vault, check_threads_db, check_dream_cycle, check_tracker,
    ],
    "workflows": [check_task_scheduler],
    "system": [check_disk_space, check_network, check_logging],
}

AREA_TITLES: dict[str, str] = {
    "models-providers": "Models & Providers",
    "channels": "Channels",
    "tools": "Tools & Integrations",
    "knowledge-memory": "Knowledge & Memory",
    "workflows": "Workflows",
    "system": "System",
}

# Severity (worst wins) + the label/color shown on each card headline.
_SEVERITY = {"ok": 0, "inactive": 1, "warn": 2, "error": 3}
_STATUS_META = {
    "ok": ("Ready", "#21BA45"),
    "inactive": ("Not configured", "#9aa3ad"),
    "warn": ("Warning", "#FFB300"),
    "error": ("Error", "#F04848"),
}

_CACHE_TTL = 300.0
_cards_cache: list | None = None
_cards_cache_time: float = 0.0


def worst_status(results: list[CheckResult]) -> str:
    """Most severe status among results (error > warn > inactive > ok)."""
    if not results:
        return "inactive"
    return max((r.status for r in results), key=lambda s: _SEVERITY.get(s, 0))


def _run_checks(checks: list) -> list[CheckResult]:
    results: list[CheckResult] = []
    for fn in checks:
        try:
            result = fn()
            if isinstance(result, list):
                results.extend(result)
            else:
                results.append(result)
        except Exception as exc:
            results.append(CheckResult(getattr(fn, "__name__", "check"), "error", str(exc)))
    return results


def area_cards() -> list[dict]:
    """6 readiness cards (worst headline + every sub-check), cached 5 min."""
    global _cards_cache, _cards_cache_time
    if _cards_cache and time.time() - _cards_cache_time <= _CACHE_TTL:
        return _cards_cache

    cards: list[dict] = []
    for area, checks in AREA_CHECKS.items():
        results = _run_checks(checks)
        worst = worst_status(results)
        label, color = _STATUS_META.get(worst, ("Unknown", "#9aa3ad"))
        cards.append({
            "area": area,
            "title": AREA_TITLES.get(area, area),
            "worst": worst,
            "worst_label": label,
            "worst_color": color,
            "checks": [status_data.to_pill(r) for r in results],
        })

    _cards_cache = cards
    _cards_cache_time = time.time()
    return cards


def cached_cards() -> list | None:
    """Last computed cards (None if never run) — fallback after a board timeout."""
    return _cards_cache


def degraded_cards() -> list[dict]:
    """Placeholder cards shown when a board refresh times out (red-team F5)."""
    return [
        {
            "area": area,
            "title": AREA_TITLES.get(area, area),
            "worst": "inactive",
            "worst_label": "Checking…",
            "worst_color": "#9aa3ad",
            "checks": [],
        }
        for area in AREA_CHECKS
    ]


def degraded_steps() -> dict:
    total = len(SETUP_STEPS)
    return {"done": 0, "total": total, "percent": 0, "complete": False, "steps": []}


def recent_events(limit: int = 15) -> list[dict]:
    """Recent WARNING/ERROR log lines (the persisted structured log)."""
    try:
        # Scan a generous window: warn/error density is low vs INFO, so a tiny
        # read would under-report. 200 lines matches the full-log view.
        entries = read_recent_logs(max(limit * 4, 200))
    except Exception:
        return []
    return [
        e for e in entries
        if (e.get("level") or "").upper() in {"WARNING", "ERROR"}
    ][:limit]


# Onboarding step slug -> the HTMX area route each step's [Open] action loads
# into #content (Phase 8a). Maps the guided checklist to the real config area.
STEP_ROUTES: dict[str, str] = {
    "models": "/area/models-providers",
    "knowledge": "/area/knowledge-memory/knowledge",
    "workflows": "/area/workflows",
    "recipes": "/area/tools/skills",
    "channels": "/area/channels",
    "accounts": "/area/tools/accounts",
    "tools": "/area/tools/search",
    "extensions": "/area/tools/mcp",
    "final": "/",
}


def next_steps() -> dict:
    """Incomplete onboarding steps with a per-step ``route`` for the [Open] action."""
    state = onboarding_progress()
    actionable = set(state.get("completed_steps", [])) | set(state.get("skipped_steps", []))
    effective = list(SETUP_STEPS)
    remaining = [s for s in effective if s not in actionable]
    done = sum(1 for s in effective if s in actionable)
    total = len(effective)
    return {
        "done": done,
        "total": total,
        "percent": int((done / total) * 100) if total else 100,
        "complete": done >= total,
        "steps": [
            {
                "key": s,
                "title": SETUP_STEPS[s]["title"],
                "description": SETUP_STEPS[s]["description"],
                "route": STEP_ROUTES.get(s, ""),
            }
            for s in remaining if s in SETUP_STEPS
        ],
    }
