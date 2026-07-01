"""Phase 6 slice 3b: ``GET /api/v1/system`` + 7 writes.

Mirrors the Phase 6 contract discipline (RT11 — the running core is the parity
oracle):

1. **JWT gate** — every system route is 401 without a token (RT5).
2. **Read contract** — ``GET /system`` returns the live ``system_data`` shape
   validated against :class:`SystemDataResponse`.
3. **Write contract over HTTP** — each write calls the REAL lifted core
   (``toggle_tool`` / ``save_workspace_from_kwargs`` /
   ``save_shell_blocked_from_kwargs`` / ``save_ops`` / ``save_tunnel_from_kwargs``
   / ``clear_authtoken`` / ``set_log_level_from_kwargs``) against stubbed stores
   and returns ``ActionResponse{ok,message}``; a core ``ok:False`` (unknown
   tool / filesystem-not-found / invalid log level) maps to HTTP 400.

The cores live in ``row_bot.services.system`` (RT6/D4 lift); their deps
(``tool_registry`` names, ``api_keys``, ``channels.config``, ``logging_config``,
``tunnel_manager``) are stubbed on the services module so no real config store,
key store, or tunnel manager runs.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from row_bot.api.v1.schemas.system import SystemDataResponse
from row_bot.api.v1.schemas.workflows import ActionResponse
from row_bot.services import system as svc

from tests.api.conftest import async_client, make_api_app, run


class _FakeTool:
    def __init__(self, name, schema=None, cfg=None):
        self.name = name
        self.config_schema = schema or {}
        self._cfg = cfg or {}

    def get_config(self, k, d=None):
        return self._cfg.get(k, d)


def _stub(monkeypatch, rec):
    """Neutral dep stubs on services.system (where the cores read them)."""
    sets: list = []
    rec["sets"] = sets

    def fake_tool(name):
        t = _FakeTool(name, schema={
            "workspace_root": {"default": ""},
            "selected_operations": {"default": ["read_file"]},
        })
        t.set_config = lambda k, v, _n=name: sets.append((_n, k, v))
        return t

    monkeypatch.setattr(svc, "get_tool", lambda name: fake_tool(name))
    monkeypatch.setattr(svc, "is_enabled", lambda name: name == "shell")
    monkeypatch.setattr(svc, "set_enabled",
                        lambda name, val: rec.setdefault("enabled", {}).__setitem__(name, val))
    monkeypatch.setattr(svc, "get_file_log_level", lambda: "INFO")
    monkeypatch.setattr(svc, "get_log_dir", lambda: Path("/tmp/logs"))
    monkeypatch.setattr(svc, "set_file_log_level", lambda lvl: rec.setdefault("log_level", lvl))
    monkeypatch.setattr(svc, "fingerprint", lambda v: "****1234")
    monkeypatch.setattr(svc.api_keys, "get_key", lambda k: "")
    monkeypatch.setattr(svc.api_keys, "set_key",
                        lambda k, v: rec.setdefault("keys", {}).__setitem__(k, v))
    monkeypatch.setattr(svc.api_keys, "delete_key",
                        lambda k: rec.setdefault("deleted", []).append(k))
    monkeypatch.setattr(svc.channels_config, "get", lambda ch, k, d=None: d)
    monkeypatch.setattr(svc.channels_config, "set",
                        lambda ch, k, v: rec.setdefault("channels", {}).setdefault(ch, {}).__setitem__(k, v))
    # tunnel_manager is imported lazily inside system_data — patch the instance.
    import row_bot.tunnel as _tunnel
    monkeypatch.setattr(_tunnel.tunnel_manager, "is_available", lambda: False)
    monkeypatch.setattr(_tunnel.tunnel_manager, "active_tunnels", lambda: {})


# ── RT5: every system route is JWT-gated ──────────────────────────────────────


def test_get_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.get("/api/v1/system")

    assert run(go()).status_code == 401


def test_tool_toggle_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/system:tool-toggle", json={"name": "shell", "enabled": True})

    assert run(go()).status_code == 401


def test_log_level_without_token_is_401():
    app = make_api_app()

    async def go():
        async with async_client(app) as c:
            return await c.post("/api/v1/system:log-level", json={"level": "DEBUG"})

    assert run(go()).status_code == 401


# ── read contract ─────────────────────────────────────────────────────────────


def test_system_read_returns_validated_shape(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, {})

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/system", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    parsed = SystemDataResponse(**resp.json())
    assert parsed.fs_present is True
    assert parsed.shell_enabled is True          # is_enabled("shell") stub
    assert parsed.log_level == "INFO"
    assert parsed.ngrok.configured is False      # masked status, no plaintext token
    assert parsed.ops_groups and parsed.ops_groups[0][0] == "Read-only"


def test_system_read_masks_configured_authtoken(monkeypatch, api_app, auth_headers):
    # S3 on the REST wire: a configured ngrok authtoken must surface as
    # configured + fingerprint only, never plaintext — the JSON path, not just
    # the service func (guards the P5-M1 regression class).
    _stub(monkeypatch, {})
    monkeypatch.setattr(svc.api_keys, "get_key", lambda k: "super-secret-token-xyz")

    async def go():
        async with async_client(api_app) as c:
            return await c.get("/api/v1/system", headers=auth_headers)

    resp = run(go())
    assert resp.status_code == 200
    assert resp.json()["ngrok"] == {"configured": True, "fingerprint": "****1234"}
    assert "super-secret" not in resp.text            # plaintext never on the wire


# ── writes ────────────────────────────────────────────────────────────────────


def test_toggle_tool_writes(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:tool-toggle", headers=auth_headers,
                                json={"name": "shell", "enabled": True})

    assert ActionResponse(**run(go()).json()).ok is True
    assert rec["enabled"] == {"shell": True}


def test_toggle_tool_unknown_returns_400(monkeypatch, api_app, auth_headers):
    _stub(monkeypatch, {})
    monkeypatch.setattr(svc, "get_tool", lambda name: None)  # unknown tool

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:tool-toggle", headers=auth_headers,
                                json={"name": "ghost", "enabled": True})

    assert run(go()).status_code == 400


def test_save_workspace_writes(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:workspace", headers=auth_headers,
                                json={"workspace_root": "/tmp/ws"})

    assert ActionResponse(**run(go()).json()).ok is True
    assert ("filesystem", "workspace_root", "/tmp/ws") in rec["sets"]


def test_save_shell_blocked_writes(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:shell-blocked", headers=auth_headers,
                                json={"blocked_commands": "rm -rf"})

    assert ActionResponse(**run(go()).json()).ok is True
    assert ("shell", "blocked_commands", "rm -rf") in rec["sets"]


def test_save_ops_writes(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:ops", headers=auth_headers,
                                json={"ops": ["read_file", "write_file"]})

    assert ActionResponse(**run(go()).json()).ok is True
    assert ("filesystem", "selected_operations", ["read_file", "write_file"]) in rec["sets"]


def test_save_tunnel_writes_provider_expose_authtoken(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:tunnel", headers=auth_headers,
                                json={"provider": "ngrok", "authtoken": "tok", "expose": True})

    assert ActionResponse(**run(go()).json()).ok is True
    tunnel = rec["channels"]["tunnel"]
    assert tunnel["provider"] == "ngrok" and tunnel["tunnel_main_app"] is True
    assert rec["keys"] == {"NGROK_AUTHTOKEN": "tok"}


def test_save_tunnel_normalizes_crafted_provider(monkeypatch, api_app, auth_headers):
    # Provider allowlist hardening on the REST wire: a crafted provider is
    # normalized to ngrok, not passed through to the channel store.
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:tunnel", headers=auth_headers,
                                json={"provider": "evil-corp", "authtoken": "", "expose": False})

    assert ActionResponse(**run(go()).json()).ok is True
    assert rec["channels"]["tunnel"]["provider"] == "ngrok"   # crafted POST normalized


def test_clear_authtoken_deletes_key(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:clear-authtoken", headers=auth_headers)

    assert ActionResponse(**run(go()).json()).ok is True
    assert rec["deleted"] == ["NGROK_AUTHTOKEN"]


def test_set_log_level_writes(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:log-level", headers=auth_headers,
                                json={"level": "DEBUG"})

    assert ActionResponse(**run(go()).json()).ok is True
    assert rec["log_level"] == "DEBUG"


def test_set_log_level_rejects_invalid_with_400(monkeypatch, api_app, auth_headers):
    rec = {}
    _stub(monkeypatch, rec)

    async def go():
        async with async_client(api_app) as c:
            return await c.post("/api/v1/system:log-level", headers=auth_headers,
                                json={"level": "VERBOSE"})

    assert run(go()).status_code == 400
    assert "log_level" not in rec                  # invalid level never reached the store


@pytest.mark.parametrize("action, body", [
    (":workspace", {"workspace_root": "/x"}),
    (":shell-blocked", {"blocked_commands": "rm"}),
    (":ops", {"ops": ["read_file"]}),
])
def test_fs_dependent_write_is_400_when_tool_missing(monkeypatch, api_app, auth_headers, action, body):
    # Each filesystem/shell-dependent core maps tool-not-found to ok:False→400
    # over the REST wire (covers the 3 cores the single-shot 400 tests skipped).
    _stub(monkeypatch, {})
    monkeypatch.setattr(svc, "get_tool", lambda name: None)  # tool not found

    async def go():
        async with async_client(api_app) as c:
            return await c.post(f"/api/v1/system{action}", headers=auth_headers, json=body)

    assert run(go()).status_code == 400


# ── OpenAPI publishes the system routes ───────────────────────────────────────


def test_openapi_lists_system_routes(api_app):
    async def go():
        async with async_client(api_app) as c:
            return (await c.get("/api/v1/openapi.json")).json()

    paths = run(go())["paths"]
    assert "get" in paths["/api/v1/system"]
    for action in (":tool-toggle", ":workspace", ":shell-blocked", ":ops",
                   ":tunnel", ":clear-authtoken", ":log-level"):
        assert "post" in paths[f"/api/v1/system{action}"]
