"""Phase 3 status data — pill DTO + cache single-flight (mocked checks).

Real health checks are environment-dependent (Ollama reachability, channels),
so run_light_checks / run_all_checks are monkeypatched. The contract under test
is the DTO shape and the 5-minute cache that prevents a 30s poll from stacking.
"""

from __future__ import annotations

import asyncio
import time

import pytest

from row_bot.ui.status_checks import CheckResult
from row_bot.web import status_data


@pytest.fixture(autouse=True)
def _reset_status_cache():
    status_data._cache.clear()
    status_data._cache_time = 0.0
    status_data._refresh_task = None
    yield
    status_data._cache.clear()
    status_data._cache_time = 0.0
    status_data._refresh_task = None


def test_to_pill_projects_all_fields():
    result = CheckResult("Ollama", "ok", "Server reachable", settings_tab="Models")
    pill = status_data.to_pill(result)
    assert pill == {
        "name": "Ollama",
        "status": "ok",
        "label": "Healthy",
        "detail": "Server reachable",
        "tab": "Models",
        "color": result.dot_color,
    }


def test_placeholder_pills_are_inactive():
    pills = status_data.placeholder_pills()
    assert len(pills) == 1
    assert pills[0]["status"] == "inactive"


def test_refresh_light_caches_within_ttl(monkeypatch):
    calls = {"count": 0}

    def fake_light():
        calls["count"] += 1
        return [CheckResult("A", "ok", "x"), CheckResult("B", "warn", "y")]

    monkeypatch.setattr(status_data, "run_light_checks", fake_light)

    first = asyncio.run(status_data.refresh_light())
    second = asyncio.run(status_data.refresh_light())

    assert len(first) == 2 and {p["status"] for p in first} == {"ok", "warn"}
    assert second == first  # cache hit
    assert calls["count"] == 1  # did not re-run within TTL


def test_force_full_runs_all_checks(monkeypatch):
    monkeypatch.setattr(
        status_data,
        "run_all_checks",
        lambda: [CheckResult("Network", "error", "boom")],
    )
    pills = status_data.force_full()
    assert pills[0]["name"] == "Network"
    assert pills[0]["status"] == "error"


def test_refresh_light_seeds_cache_after_timeout(monkeypatch):
    # Red-team F5: a check slower than the timeout must still warm the cache
    # (via the background done-callback), so it re-runs at most once per TTL,
    # not once per poll.
    def slow_light():
        time.sleep(0.15)
        return [CheckResult("Slow", "ok", "eventually done")]

    monkeypatch.setattr(status_data, "run_light_checks", slow_light)
    monkeypatch.setattr(status_data, "_LIGHT_TIMEOUT", 0.04)

    async def go():
        first = await status_data.refresh_light()  # foreground times out
        await asyncio.sleep(0.30)  # let the shielded task + callback finish
        return first, status_data.cached_pills()

    first, warmed = asyncio.run(go())
    assert first == status_data.placeholder_pills()  # cache empty at timeout
    assert len(warmed) == 1 and warmed[0]["name"] == "Slow"  # callback warmed it


# ── Phase 2: health-ribbon projection (ribbon_view) ──────────────────────

def _pill(name, status, tab=""):
    """Minimal pill DTO for ribbon_view (only status + tab drive the projection)."""
    return {"name": name, "status": status, "label": status.title(),
            "detail": "", "tab": tab, "color": "#000"}


def test_ribbon_view_groups_pills_by_area_and_worst_status():
    pills = [
        _pill("Model", "ok", "Models"),
        _pill("Ollama", "warn", "Models"),    # warn beats ok within the group
        _pill("Telegram", "ok", "Channels"),
        _pill("MCP", "error", "MCP"),         # MCP → tools area
    ]
    view = status_data.ribbon_view(pills)
    assert [g["area"] for g in view["groups"]] == ["models-providers", "channels", "tools"]
    models = view["groups"][0]
    assert models["worst"] == "warn"
    assert models["ready"] == 1 and models["total"] == 2
    assert models["route"] == "/area/models-providers"
    assert models["title"] == "Models & Providers"
    assert view["groups"][2]["worst"] == "error"   # error is most severe


def test_ribbon_view_aggregate_headline_levels():
    ready = status_data.ribbon_view([_pill("Model", "ok", "Models")])
    assert ready["headline"]["level"] == "ready"
    assert ready["headline"]["not_setup_label"] == ""

    degraded = status_data.ribbon_view([
        _pill("Model", "ok", "Models"),
        _pill("Telegram", "warn", "Channels"),
    ])
    assert degraded["headline"]["level"] == "degraded"
    assert degraded["headline"]["label"].startswith("Degraded: 1 area")
    assert degraded["headline"]["degraded"] == 1

    down = status_data.ribbon_view([_pill("MCP", "error", "MCP")])
    assert down["headline"]["level"] == "down"
    assert down["headline"]["label"].startswith("Down: 1 area")
    assert down["headline"]["down"] == 1


def test_ribbon_view_inactive_never_degrades_but_is_noted():
    view = status_data.ribbon_view([_pill("Cloud API", "inactive", "Providers")])
    assert view["headline"]["level"] == "ready"
    assert view["headline"]["not_setup"] == 1
    assert view["headline"]["not_setup_label"] == "1 not set up"


def test_ribbon_view_unknown_tab_falls_back_to_system():
    view = status_data.ribbon_view([_pill("Mystery", "warn", "nope")])
    assert [g["area"] for g in view["groups"]] == ["system"]
    assert view["groups"][0]["worst"] == "warn"
    assert view["headline"]["level"] == "degraded"


def test_degraded_view_is_a_single_warned_system_group():
    view = status_data.degraded_view()
    assert view["headline"]["level"] == "degraded"
    assert [g["area"] for g in view["groups"]] == ["system"]


def test_workflows_pill_drills_to_workflows_area():
    # Regression: check_task_scheduler emits settings_tab="Workflows"; the ribbon
    # must bucket it under the workflows area (not the empty-tab system fallback).
    view = status_data.ribbon_view([_pill("Workflows", "ok", "Workflows")])
    assert [g["area"] for g in view["groups"]] == ["workflows"]
    assert view["groups"][0]["route"] == "/area/workflows"

