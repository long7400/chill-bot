"""Phase 5a Providers — secret-masking invariant + save/clear/validator logic +
integration (group nav, sub-tab, CSRF on writes).

The masking invariant (red-team S3) is the gate: no console template may call a
plaintext secret getter. Save/clear go through api_keys set/delete; the
validator asymmetry (block vs warn-but-save) is preserved for parity.
"""

from __future__ import annotations

import asyncio
import re
from pathlib import Path

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.secrets import masked_key_status
from row_bot.web.views import providers

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


# ── Secret-masking invariant (red-team S3) ──────────────────────────────────

def test_no_template_reads_plaintext_secret():
    bad: list[str] = []
    for path in Path("templates/console").rglob("*.html"):
        text = path.read_text()
        if any(needle in text for needle in (
            "get_secret(", "get_key(", "_get_token(", "get_channel_secret(", "get_plugin_secret(",
        )):
            bad.append(str(path))
    assert not bad, f"templates reference plaintext secret getters: {bad}"


def test_masked_key_status_never_returns_plaintext(monkeypatch):
    def fake_key_status(env):
        return {"configured": True, "source": "keyring", "fingerprint": "****1234"}

    monkeypatch.setattr("row_bot.web.secrets.key_status", fake_key_status)
    status = masked_key_status("OPENAI_API_KEY")
    assert status["has_secret"] is True
    assert status["fingerprint"] == "****1234"
    assert "value" not in status and "key" not in status  # no plaintext field


def test_unknown_env_is_rejected(monkeypatch):
    monkeypatch.setattr(providers, "set_key", lambda *a: pytest.fail("must not save"))
    monkeypatch.setattr(providers, "delete_key", lambda *a: pytest.fail("must not delete"))
    assert providers.save_provider_key("NOT_A_REAL_ENV", "x")["ok"] is False
    assert providers.clear_provider_key("NOT_A_REAL_ENV")["ok"] is False


# ── Save / clear / validator logic ──────────────────────────────────────────

def test_save_provider_key_writes_and_clears_cache(monkeypatch):
    calls: dict = {}
    monkeypatch.setattr(providers, "set_key", lambda env, val: calls.__setitem__("set", (env, val)))
    monkeypatch.setattr(providers, "_clear_runtime_cache", lambda: calls.__setitem__("cleared", True))
    result = providers.save_provider_key("OPENAI_API_KEY", "  sk-test  ")
    assert result["ok"] is True
    assert calls["set"] == ("OPENAI_API_KEY", "sk-test")
    assert calls["cleared"] is True


def test_blocking_validator_rejects_save(monkeypatch):
    monkeypatch.setattr(providers, "set_key", lambda *a: pytest.fail("set_key must not run"))
    from row_bot import models
    monkeypatch.setattr(models, "validate_anthropic_key", lambda value: False)
    result = providers.save_provider_key("ANTHROPIC_API_KEY", "sk-bad")
    assert result["ok"] is False
    assert "validation" in result["message"].lower()


def test_warn_validator_saves_anyway(monkeypatch):
    calls: list = []
    monkeypatch.setattr(providers, "set_key", lambda env, val: calls.append((env, val)))
    from row_bot import models
    monkeypatch.setattr(models, "validate_xai_key", lambda value: False)
    result = providers.save_provider_key("XAI_API_KEY", "xai-bad")
    assert result["ok"] is True
    assert calls == [("XAI_API_KEY", "xai-bad")]
    assert "warning" in result["message"].lower()


def test_empty_value_not_saved(monkeypatch):
    monkeypatch.setattr(providers, "set_key", lambda *a: pytest.fail("must not save empty"))
    assert providers.save_provider_key("OPENAI_API_KEY", "   ")["ok"] is False


def test_clear_provider_key_deletes(monkeypatch):
    calls: list = []
    monkeypatch.setattr(providers, "delete_key", lambda env: calls.append(env))
    monkeypatch.setattr(providers, "_clear_runtime_cache", lambda: None)
    assert providers.clear_provider_key("OPENAI_API_KEY")["ok"] is True
    assert calls == ["OPENAI_API_KEY"]


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    # Deterministic provider data; avoid real keyring/ollama probes.
    monkeypatch.setattr(providers, "provider_rows", lambda: [
        {"provider_id": "openai", "name": "OpenAI", "env": "OPENAI_API_KEY",
         "base_url": "https://api.openai.com/v1", "has_secret": True,
         "source_label": "Saved securely", "fingerprint": "****1234"},
        {"provider_id": "anthropic", "name": "Anthropic", "env": "ANTHROPIC_API_KEY",
         "base_url": "https://api.anthropic.com/v1", "has_secret": False,
         "source_label": "Not saved", "fingerprint": ""},
    ])
    monkeypatch.setattr(providers, "ollama_row", lambda: {
        "name": "Ollama (local)", "reachable": True,
        "base_url": "http://127.0.0.1:11434", "model_count": 3,
    })
    # Stub readiness so GET / (Overview) doesn't run real checks.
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


def test_group_area_renders_subtabs_and_key_rows(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/models-providers")
    body = asyncio.run(go()).text
    assert "rb-subtabs" in body
    assert "Providers" in body and "Models" in body
    assert "OpenAI" in body and "****1234" in body          # masked fingerprint shown
    assert "Clear" in body                                  # has_secret row shows Clear
    assert "Anthropic" in body and "Not saved" in body


def test_subtab_fragment_route(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/models-providers/providers")
    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert "OpenAI" in resp.text


def test_save_key_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/models-providers/providers/save-key",
                                data={"env": "OPENAI_API_KEY", "value": "sk-x"})
    assert asyncio.run(go()).status_code == 403


def test_save_key_with_csrf_persists_and_refreshes(console_app, monkeypatch):
    saved: list = []
    monkeypatch.setattr(providers, "save_provider_key",
                        lambda env, value: saved.append((env, value)) or {"ok": True, "message": "Key saved."})
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/models-providers/providers/save-key",
                                data={"env": "OPENAI_API_KEY", "value": "sk-new"},
                                headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert saved == [("OPENAI_API_KEY", "sk-new")]
    assert "Key saved." in resp.text  # flash rendered in refreshed fragment
