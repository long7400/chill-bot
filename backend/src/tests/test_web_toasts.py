"""Phase 1 — global toast bus + loading layer.

Covers DESIGN §7 Toast Bus + Loading States:
- ``toast_html`` shape, per-severity role (status/alert), and message escaping.
- ``action_fragment``: success emits an OOB toast with NO inline flash; failure
  keeps the inline ``.rb-flash``.
- Integration: a POST confirmation surfaces as a toast (hx-swap-oob), and GETs
  never carry hx-swap-oob (Option D invariant, shared with
  test_web_console_shell.py::test_no_console_get_emits_oob).
- The shell renders the persistent ``#toasts`` container (hx-preserve), the
  diagnosis skeleton, and the aria-busy toggle listener.
"""

from __future__ import annotations

import asyncio
import re

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.console import action_fragment, toast_html

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


# ── toast_html ────────────────────────────────────────────────────────────────

def test_toast_html_ok_is_oob_status_with_label_and_message():
    out = toast_html("ok", "Key saved.")
    assert 'class="rb-toast rb-toast--ok"' in out
    assert 'role="status"' in out                 # success is polite
    assert 'hx-swap-oob="beforeend:#toasts"' in out  # appended to the bus
    assert "Success" in out                        # labeled (no color-alone)
    assert "✓" in out                              # glyph
    assert "Key saved." in out
    assert 'class="rb-toast__close"' in out        # manual dismiss affordance


@pytest.mark.parametrize("severity", ["ok", "info", "warn"])
def test_non_error_toasts_are_polite_status(severity):
    assert 'role="status"' in toast_html(severity, "x")


def test_error_toast_is_assertive_alert():
    out = toast_html("error", "Boom")
    assert 'role="alert"' in out
    assert 'rb-toast--error' in out


def test_unknown_severity_defaults_to_info():
    out = toast_html("nope", "x")
    assert 'rb-toast--info' in out


def test_toast_html_escapes_message_markup():
    out = toast_html("ok", "<script>alert(1)</script>")
    assert "<script>" not in out          # markup neutralized
    assert "&lt;script&gt;" in out        # content still readable, escaped


# ── action_fragment ───────────────────────────────────────────────────────────

def _fake_render(_request, **extra):
    # Mirrors a module render_fragment: inline .rb-flash only when flash is set.
    flash = extra.get("flash")
    if flash:
        kind = "ok" if extra.get("flash_ok") else "error"
        return f'<div class="rb-flash rb-flash--{kind}">{flash}</div>'
    return "<div>refreshed-fragment</div>"


def test_action_fragment_success_emits_toast_without_inline_flash():
    body = action_fragment(None, _fake_render, {"ok": True, "message": "Saved."})
    assert "refreshed-fragment" in body
    assert "rb-toast--ok" in body          # toast appended
    assert "rb-flash" not in body          # no duplicate inline banner


def test_action_fragment_success_without_message_has_no_toast():
    body = action_fragment(None, _fake_render, {"ok": True, "message": ""})
    assert "rb-toast" not in body
    assert "rb-flash" not in body


def test_action_fragment_failure_keeps_inline_flash_no_toast():
    body = action_fragment(None, _fake_render, {"ok": False, "message": "Bad key."})
    assert 'rb-flash--error' in body       # field/form error stays inline
    assert "Bad key." in body
    assert "rb-toast" not in body          # no toast for errors


# ── Integration: POST confirms via toast, GET never emits OOB ─────────────────

@pytest.fixture
def console_app(monkeypatch):
    from row_bot.web.views import providers
    from row_bot.web import readiness
    # Deterministic provider rows; avoid real keyring/ollama probes.
    monkeypatch.setattr(providers, "provider_rows", lambda: [
        {"provider_id": "openai", "name": "OpenAI", "env": "OPENAI_API_KEY",
         "base_url": "https://api.openai.com/v1", "has_secret": False,
         "source_label": "Not saved", "fingerprint": ""}])
    monkeypatch.setattr(providers, "ollama_row", lambda: {
        "name": "Ollama (local)", "reachable": False, "base_url": "", "model_count": 0})
    # Stub the write so no real keyring write happens.
    monkeypatch.setattr(providers, "save_provider_key",
                        lambda env, value: {"ok": True, "message": "Key saved."})
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps",
                        lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def test_successful_post_surfaces_a_toast_and_no_inline_ok_flash(console_app):
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/models-providers/providers/save-key",
                                data={"env": "OPENAI_API_KEY", "value": "sk-new"},
                                headers={"X-CSRFToken": token})

    resp = asyncio.run(go())
    assert resp.status_code == 200
    body = resp.text
    assert "Key saved." in body                # message still present
    assert "rb-toast--ok" in body              # ...now as a toast
    assert 'hx-swap-oob="beforeend:#toasts"' in body
    assert "rb-flash--ok" not in body          # success no longer double-announced inline


def test_failed_post_keeps_inline_error_flash(console_app, monkeypatch):
    from row_bot.web.views import providers
    monkeypatch.setattr(providers, "save_provider_key",
                        lambda env, value: {"ok": False, "message": "Key failed validation."})

    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/models-providers/providers/save-key",
                                data={"env": "OPENAI_API_KEY", "value": "sk-bad"},
                                headers={"X-CSRFToken": token})

    body = asyncio.run(go()).text
    assert "rb-flash--error" in body          # field/form error stays inline
    assert "rb-toast" not in body             # no toast for an error


def test_shell_renders_toast_container_diagnosis_skeleton_and_busy_listener(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    body = asyncio.run(go()).text
    # Toast bus mount (persists across boosted navigation).
    assert 'id="toasts"' in body
    assert "hx-preserve" in body
    assert "rb-toast-stack" in body
    # Loading layer: diagnosis skeleton + the aria-busy toggle listener.
    assert "rb-diag-skel" in body
    assert "aria-busy" in body
    # Option D invariant: a GET carries no hx-swap-oob in any form — the toast
    # mount uses hx-preserve, and toasts are emitted by POST responses only.
    assert "hx-swap-oob" not in body
