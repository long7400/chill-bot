"""Phase 6e Tracker — enable toggle + listing + delete-all. No sync concept
exists in the source (scope reduction). sqlite conn opened/closed per call.
"""

from __future__ import annotations

import asyncio
import re
import sqlite3
import types

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.views import tracker

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


def _real_db(tmp_path):
    """Build a throwaway tracker.db with one tracker + 2 entries."""
    db = tmp_path / "tracker.db"
    conn = sqlite3.connect(str(db))
    conn.execute("CREATE TABLE trackers (id, name, type, unit, icon, created_at)")
    conn.execute("CREATE TABLE entries (id, tracker_id, timestamp)")
    conn.execute("INSERT INTO trackers VALUES (1, 'Steps', 'counter', 'steps', '👣', '2026-06-01')")
    conn.execute("INSERT INTO entries VALUES (1, 1, '2026-06-19T10:00:00')")
    conn.execute("INSERT INTO entries VALUES (2, 1, '2026-06-18T09:00:00')")
    conn.commit()
    conn.close()
    return db


@pytest.fixture(autouse=True)
def _stub_registry(monkeypatch):
    monkeypatch.setattr(tracker, "get_tool", lambda n: types.SimpleNamespace(description="Track habits."))
    monkeypatch.setattr(tracker, "is_enabled", lambda n: True)
    yield


def test_tracker_data_maps_rows_and_counts(monkeypatch, tmp_path):
    db = _real_db(tmp_path)
    monkeypatch.setattr("row_bot.tools.tracker_tool._get_db",
                        lambda: sqlite3.connect(str(db)))
    data = tracker.tracker_data()
    assert data["enabled"] is True and data["tool_present"] is True
    assert data["tracker_count"] == 1 and data["total_entries"] == 2
    [row] = data["trackers"]
    assert row["name"] == "Steps" and row["entry_count"] == 2
    assert row["last_entry"] == "2026-06-19"  # timestamp sliced to date
    assert "counter (steps)" in row["type_badge"]


def test_tracker_data_db_failure_is_error_not_500(monkeypatch):
    def boom():
        raise RuntimeError("no db")
    monkeypatch.setattr("row_bot.tools.tracker_tool._get_db", boom)
    data = tracker.tracker_data()
    assert data["error"] and data["trackers"] == []


def test_toggle_rejects_when_tool_missing(monkeypatch):
    monkeypatch.setattr(tracker, "get_tool", lambda n: None)
    monkeypatch.setattr(tracker, "set_enabled", lambda *a: pytest.fail("must not toggle"))
    assert tracker.toggle(True)["ok"] is False


def test_toggle_persists(monkeypatch):
    toggled: list = []
    monkeypatch.setattr(tracker, "set_enabled", lambda n, v: toggled.append((n, v)))
    assert tracker.toggle(False)["ok"] is True
    assert toggled == [("tracker", False)]


def test_clear_all_deletes_entries_and_trackers(monkeypatch, tmp_path):
    db = _real_db(tmp_path)
    monkeypatch.setattr("row_bot.tools.tracker_tool._get_db",
                        lambda: sqlite3.connect(str(db)))
    assert tracker.clear_all()["ok"] is True
    # Verify both tables emptied.
    conn = sqlite3.connect(str(db))
    assert conn.execute("SELECT COUNT(*) FROM entries").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM trackers").fetchone()[0] == 0
    conn.close()


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch, tmp_path):
    db = _real_db(tmp_path)
    monkeypatch.setattr("row_bot.tools.tracker_tool._get_db", lambda: sqlite3.connect(str(db)))
    from row_bot.web import readiness
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps", lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def test_tracker_subtab_renders(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/knowledge-memory/tracker")
    body = asyncio.run(go()).text
    assert "Tracker" in body and "Steps" in body
    assert "2 entries" in body and "counter (steps)" in body
    # No sync control — the tracker has no sync concept (scope reduction).
    assert "last-sync" not in body.lower() and "manual sync" not in body.lower()


def test_toggle_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/knowledge-memory/tracker/toggle", data={"enabled": "on"})
    assert asyncio.run(go()).status_code == 403


def test_clear_all_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/knowledge-memory/tracker/clear-all")
    assert asyncio.run(go()).status_code == 403
