"""Regression: lone UTF-16 surrogates in dynamic /api/* state must not 500.

The socketio-only ``_patch_json_serializer._strip`` was removed when NiceGUI
was dropped (Phase 9), so Starlette's ``JSONResponse.render`` (which forces
``ensure_ascii=False`` then ``.encode("utf-8")``) raises ``UnicodeEncodeError``
on a lone surrogate — surfacing as an HTTP 500.  ``SafeJSONResponse`` scrubs
surrogates recursively before encoding, so ``/api/startup-state`` (and every
other dynamic ``/api/*`` handler) returns 200 with the surrogate stripped.

Drives the real ``row_bot.app`` ASGI app in-process via ``httpx.ASGITransport``
(loopback), matching the pattern used by the other ``tests/test_web_*.py``
suites (sync test wrapper + ``asyncio.run``).
"""

from __future__ import annotations

import asyncio

import httpx

import row_bot.app as app_module
import row_bot.ui.state as ui_state


def _client():
    # Loopback transport over the real ASGI app (no plugin/fixture needed).
    transport = httpx.ASGITransport(app=app_module.app, client=("127.0.0.1", 0))
    return httpx.AsyncClient(transport=transport, base_url="http://testserver")


def test_startup_state_strips_lone_surrogate():
    """A lone surrogate in startup_status must be stripped, not raise 500."""
    original_status = ui_state.startup_status
    original_warnings = ui_state.startup_warnings
    ui_state.startup_status = "Boot ok \ud800 trailing text"
    ui_state.startup_warnings = []

    async def go():
        async with _client() as c:
            return await c.get("/api/startup-state")

    try:
        response = asyncio.run(go())
    finally:
        ui_state.startup_status = original_status
        ui_state.startup_warnings = original_warnings

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "Boot ok  trailing text"
    assert "\ud800" not in body["status"]


def test_scrub_strips_nested_surrogates():
    """Surrogates nested inside list/dict/tuple fields are scrubbed too."""
    nested = {
        "warnings": ["bad \ud800 one", "good", {"deep": ["x\udc00y"]}],
        "status": "a\udfff",
        "tuples": ("p\ud800q", ["r"]),
    }
    scrubbed = app_module._scrub_surrogates(nested)
    assert scrubbed == {
        "warnings": ["bad  one", "good", {"deep": ["xy"]}],
        "status": "a",
        "tuples": ("pq", ["r"]),
    }


def test_scrub_strips_surrogates_in_dict_keys():
    """A lone surrogate in a dict KEY is scrubbed too — a key surrogate would
    still raise UnicodeEncodeError at encode time even with scrubbed values."""
    scrubbed = app_module._scrub_surrogates({"good\ud800key": "v", "ok": "w\ud800x"})
    assert scrubbed == {"goodkey": "v", "ok": "wx"}


def test_startup_state_preserves_clean_data():
    """Clean (surrogate-free) state round-trips unchanged."""
    original_status = ui_state.startup_status
    original_warnings = ui_state.startup_warnings
    ui_state.startup_status = "✅ Ready"
    ui_state.startup_warnings = []

    async def go():
        async with _client() as c:
            return await c.get("/api/startup-state")

    try:
        response = asyncio.run(go())
    finally:
        ui_state.startup_status = original_status
        ui_state.startup_warnings = original_warnings

    assert response.status_code == 200
    body = response.json()
    assert body == {"ready": False, "status": "✅ Ready", "warnings": 0}


def test_scrub_leaves_non_containers_untouched():
    """Non-container values (ints, bools, None, objects) pass through as-is."""
    assert app_module._scrub_surrogates(42) == 42
    assert app_module._scrub_surrogates(3.5) == 3.5
    assert app_module._scrub_surrogates(True) is True
    assert app_module._scrub_surrogates(None) is None
    sentinel = object()
    assert app_module._scrub_surrogates(sentinel) is sentinel
