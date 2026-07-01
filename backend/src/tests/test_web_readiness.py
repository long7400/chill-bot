"""Phase 4 readiness data — coverage invariant + pure helpers.

The coverage test (red-team F3/C2/C3) is the guard against a forgotten check:
every surviving ``check_*`` in ``ALL_CHECKS`` must appear in EXACTLY ONE area.
"""

from __future__ import annotations

import pytest

from row_bot.ui.status_checks import ALL_CHECKS, CheckResult
from row_bot.web import readiness


def test_every_check_is_in_exactly_one_area():
    cited = [fn for fns in readiness.AREA_CHECKS.values() for fn in fns]
    assert set(cited) == set(ALL_CHECKS)        # full coverage, no extras
    assert len(cited) == len(set(cited))         # no check listed twice
    assert len(cited) == len(ALL_CHECKS)         # nothing dropped


def test_area_cards_cover_the_six_areas(monkeypatch):
    # Reset cache + stub _run_checks so this structure test does not run the
    # 26 real (network/OAuth) checks.
    readiness._cards_cache = None
    readiness._cards_cache_time = 0.0
    monkeypatch.setattr(readiness, "_run_checks", lambda checks: [CheckResult("x", "ok", "d")])
    cards = readiness.area_cards()
    assert {c["area"] for c in cards} == set(readiness.AREA_TITLES)
    for card in cards:
        assert card["worst"] in {"ok", "warn", "error", "inactive"}
        assert card["worst_label"] and card["worst_color"]
        assert isinstance(card["checks"], list)


def test_worst_status_picks_most_severe():
    assert readiness.worst_status([CheckResult("a", "ok")]) == "ok"
    assert readiness.worst_status([CheckResult("a", "ok"), CheckResult("b", "warn")]) == "warn"
    assert readiness.worst_status([CheckResult("a", "ok"), CheckResult("b", "error"), CheckResult("c", "warn")]) == "error"
    assert readiness.worst_status([CheckResult("a", "inactive"), CheckResult("b", "ok")]) == "inactive"
    assert readiness.worst_status([]) == "inactive"


def test_recent_events_filters_to_warn_and_error(monkeypatch):
    monkeypatch.setattr(readiness, "read_recent_logs", lambda n: [
        {"ts": "t1", "level": "ERROR", "msg": "boom"},
        {"ts": "t2", "level": "INFO", "msg": "hi"},
        {"ts": "t3", "level": "WARNING", "msg": "careful"},
    ])
    events = readiness.recent_events(15)
    levels = {e["level"] for e in events}
    assert levels <= {"ERROR", "WARNING"}
    assert len(events) == 2


def test_recent_events_resilient_to_read_failure(monkeypatch):
    def boom(_n):
        raise OSError("log unavailable")

    monkeypatch.setattr(readiness, "read_recent_logs", boom)
    assert readiness.recent_events(15) == []


def test_next_steps_excludes_voice(monkeypatch):
    monkeypatch.setattr(readiness, "onboarding_progress", lambda: {
        "completed_steps": ["models"],
        "skipped_steps": [],
        "remaining_steps": ["knowledge", "workflows", "voice"],
        "done": 1,
        "total": 10,
        "percent": 10,
        "complete": False,
    })
    ns = readiness.next_steps()
    keys = [s["key"] for s in ns["steps"]]
    assert "voice" not in keys
    assert ns["total"] == 9  # voice excluded from the total too
    assert ns["done"] == 1
    assert ns["complete"] is False
