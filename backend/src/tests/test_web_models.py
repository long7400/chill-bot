"""Phase 5b Models — default model + context window + catalog refresh.

Models functions are monkeypatched for determinism (no live Ollama/cloud fetch).
Writes go through pure ``models`` / ``model_catalog_cache`` functions — never
AppState (red-team A2).
"""

from __future__ import annotations

import asyncio
import re
import types

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.views import models as models_view

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


def _policy(**over):
    base = dict(policy_kind="local", effective_context=32768, native_max=32768, user_cap=32768)
    base.update(over)
    return types.SimpleNamespace(**base)


@pytest.fixture(autouse=True)
def _stub_models(monkeypatch):
    monkeypatch.setattr(models_view, "get_current_model", lambda: "qwen3:14b")
    monkeypatch.setattr(models_view, "get_context_policy", lambda _m=None: _policy())
    monkeypatch.setattr(models_view, "is_model_catalog_refresh_running", lambda: False)
    # _model_options imports these lazily from row_bot.models.
    import row_bot.models as _m
    monkeypatch.setattr(_m, "list_local_models", lambda: ["qwen3:14b", "llama3.2:3b"])
    monkeypatch.setattr(_m, "list_cloud_models", lambda: ["gpt-4o", "claude-sonnet-4-6"])


def test_models_data_shape():
    data = models_view.models_data()
    assert data["current_model"] == "qwen3:14b"
    assert "qwen3:14b" in data["model_options"] and "gpt-4o" in data["model_options"]
    assert data["context"]["policy_kind"] == "local"
    assert data["context"]["local_options"]
    assert data["catalog"]["running"] is False


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


@pytest.fixture
def console_app(monkeypatch):
    from row_bot.web import readiness
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps", lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def test_models_subtab_renders(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/models-providers/models")
    body = asyncio.run(go()).text
    assert "Default model (brain)" in body
    assert "qwen3:14b" in body and "gpt-4o" in body
    assert "Context window" in body
    assert "Refresh catalog" in body


def test_set_model_persists_with_csrf(console_app, monkeypatch):
    saved: list = []
    monkeypatch.setattr(models_view, "set_model", lambda m: saved.append(m))
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/models-providers/models/set-model",
                                data={"model": "gpt-4o"}, headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert saved == ["gpt-4o"]
    assert "Default model updated." in resp.text


def test_set_context_cloud_vs_local(console_app, monkeypatch):
    calls: list = []
    monkeypatch.setattr(models_view, "set_context_size", lambda s: calls.append(("local", s)))
    monkeypatch.setattr(models_view, "set_cloud_context_size", lambda s: calls.append(("cloud", s)))
    async def go(kind):
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/models-providers/models/set-context",
                                data={"kind": kind, "size": "65536"}, headers={"X-CSRFToken": token})
    assert asyncio.run(go("local")).status_code == 200
    assert asyncio.run(go("cloud")).status_code == 200
    assert ("local", 65536) in calls and ("cloud", 65536) in calls


def test_refresh_catalog_triggers(console_app, monkeypatch):
    started: list = []
    monkeypatch.setattr(models_view, "start_model_catalog_refresh_background",
                        lambda **kw: started.append(kw))
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/models-providers/models/refresh-catalog",
                                headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200
    assert started and started[0]["reason"] == "console"
    assert "Refreshing" in resp.text


def test_set_model_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/models-providers/models/set-model", data={"model": "x"})
    assert asyncio.run(go()).status_code == 403
