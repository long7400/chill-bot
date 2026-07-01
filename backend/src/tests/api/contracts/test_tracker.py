"""Phase 6 slice 2: ``GET /api/v1/tracker`` + gated destructive clear-all.

Mirrors the Phase 6 workflows write-contract discipline (RT11 — the running
service func is the parity oracle):

1. **JWT gate** — every tracker route is 401 without a token (RT5).
2. **Read contract** — ``GET /tracker`` returns the live ``tracker_data`` shape
   validated against :class:`TrackerDataResponse`.
3. **Gated destructive op** — clear-all honors the two-step ``:prepare`` /
   ``:execute`` confirm model (Deep Review D5 / RT1): no token → 428; valid →
   executed; replay → idempotent 200 (runs once); bad / expired token → 409.

The destructive service func is sync (quick sqlite DELETEs, no blocking model
work) and is monkeypatched to a deterministic stub on the console view module,
so the gate contract — not the sqlite op — is what these tests exercise. The
confirm-token DB is isolated per test by ``api_env``.
"""

from __future__ import annotations

from row_bot.api.v1.schemas.tracker import TrackerDataResponse
from row_bot.api.v1.schemas.workflows import ActionResponse, ConfirmResponse
from row_bot.web.views import tracker as console_tracker

from tests.api.conftest import async_client, make_api_app, run


def _stub_clear(monkeypatch, calls):
    def clear_all():
        calls["clear"] += 1
        return {"ok": True, "message": "All tracker data deleted."}

    monkeypatch.setattr(console_tracker, "clear_all", clear_all)


def _data():
    """A representative ``tracker_data()`` shape for the read contract test."""
    return {
        "enabled": True,
        "tool_present": True,
        "tool_description": "Habit / health tracker.",
        "tracker_count": 2,
        "total_entries": 5,
        "trackers": [
            {"id": 1, "name": "Steps", "type_badge": "count",
             "entry_count": 3, "last_entry": "2026-06-24"},
            {"id": 2, "name": "Water", "type_badge": "count (ml)",
             "entry_count": 2, "last_entry": "never"},
        ],
        "error": "",
    }


# ── RT5: every tracker route is JWT-gated ─────────────────────────────────────


def test_get_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/tracker")

    assert run(go()).status_code == 401


def test_prepare_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/tracker:prepare")

    assert run(go()).status_code == 401


def test_delete_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.delete("/api/v1/tracker",
                                  headers={"X-Confirm-Token": "anything"})

    assert run(go()).status_code == 401


# ── read contract ─────────────────────────────────────────────────────────────


def test_tracker_read_returns_validated_shape(monkeypatch, api_app, auth_headers):
    monkeypatch.setattr(console_tracker, "tracker_data", _data)

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/tracker", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = TrackerDataResponse(**resp.json())
    assert parsed.enabled is True
    assert parsed.tracker_count == 2
    assert parsed.total_entries == 5
    assert [t.name for t in parsed.trackers] == ["Steps", "Water"]
    assert parsed.trackers[1].type_badge == "count (ml)"
    assert parsed.error == ""


# ── prepare ───────────────────────────────────────────────────────────────────


def test_prepare_returns_scoped_token(monkeypatch, api_app, auth_headers):
    _stub_clear(monkeypatch, {"clear": 0})

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/tracker:prepare", headers=auth_headers)

    parsed = ConfirmResponse(**run(go()).json())
    assert parsed.op == "tracker:clear-all"
    assert parsed.target_id == "*"
    assert parsed.ttl == 60
    assert parsed.impact.name == "All tracker data"
    assert "cannot be undone" in parsed.impact.message


# ── gated execute: clear-all ──────────────────────────────────────────────────


def _prepare(api_app, auth_headers):
    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/tracker:prepare", headers=auth_headers)

    return ConfirmResponse(**run(go()).json()).confirm_token


def test_clear_without_confirm_token_is_428(monkeypatch, api_app, auth_headers):
    _stub_clear(monkeypatch, {"clear": 0})

    async def go():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/tracker", headers=auth_headers)

    assert run(go()).status_code == 428


def test_clear_with_token_runs_once(monkeypatch, api_app, auth_headers):
    calls = {"clear": 0}
    _stub_clear(monkeypatch, calls)
    token = _prepare(api_app, auth_headers)

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/tracker", headers={
                **auth_headers, "X-Confirm-Token": token,
            })

    resp = run(execute())
    assert resp.status_code == 200
    assert ActionResponse(**resp.json()).ok is True
    assert calls["clear"] == 1


def test_clear_replay_is_idempotent(monkeypatch, api_app, auth_headers):
    calls = {"clear": 0}
    _stub_clear(monkeypatch, calls)
    token = _prepare(api_app, auth_headers)
    headers = {**auth_headers, "X-Confirm-Token": token}

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/tracker", headers=headers)

    first = run(execute())
    second = run(execute())
    assert first.status_code == 200 and second.status_code == 200
    assert ActionResponse(**second.json()).ok is True
    assert calls["clear"] == 1  # NOT cleared twice


def test_clear_with_bad_token_is_409(monkeypatch, api_app, auth_headers):
    _stub_clear(monkeypatch, {"clear": 0})

    async def go():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/tracker", headers={
                **auth_headers, "X-Confirm-Token": "never-issued",
            })

    assert run(go()).status_code == 409


def test_clear_with_expired_token_is_409(monkeypatch, api_env, api_app, auth_headers):
    monkeypatch.setenv("ROW_BOT_CONFIRM_TTL", "-1")
    _stub_clear(monkeypatch, {"clear": 0})
    token = _prepare(api_app, auth_headers)

    async def execute():
        async with async_client(api_app) as c:
            return await c.delete("/api/v1/tracker", headers={
                **auth_headers, "X-Confirm-Token": token,
            })

    assert run(execute()).status_code == 409


# ── OpenAPI publishes the tracker routes ──────────────────────────────────────


def test_openapi_lists_tracker_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    paths = run(go())["paths"]
    assert "get" in paths["/api/v1/tracker"]
    assert "post" in paths["/api/v1/tracker:prepare"]
    assert "delete" in paths["/api/v1/tracker"]
