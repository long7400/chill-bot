"""Phase 7b System group — System / Utilities / Preferences sub-tabs.

Parity ports of the three existing settings tabs. All engine I/O stubbed on the
module attributes each view holds (tool_registry names, api_keys, channels.config,
logging_config, identity, dream_cycle, helpers). Covers data mapping, every
write path (incl. allowlist/validation), the masked ngrok authtoken (S3 — never
plaintext), and integration (each sub-tab renders; writes require CSRF).
"""

from __future__ import annotations

import asyncio
import re
from pathlib import Path

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.services import preference as prefs_svc  # RT6/D4: lift moved identity/dream_cycle/ui.helpers here
from row_bot.services import system as svc_system  # RT6/D4 (slice 3b): lift moved get_tool/api_keys/channels_config/... here
from row_bot.web.views import preference as prefs
from row_bot.web.views import system
from row_bot.web.views import utilities as utils

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


class _FakeTool:
    def __init__(self, name, schema=None, cfg=None, display=None, desc=""):
        self.name = name
        self.config_schema = schema or {}
        self._cfg = cfg or {}
        self.display_name = display or name
        self.description = desc

    def get_config(self, k, d=None):
        return self._cfg.get(k, d)

    def set_config(self, k, v):
        self._cfg[k] = v


def _fs_tool():
    return _FakeTool("filesystem", schema={
        "workspace_root": {"default": ""},
        "selected_operations": {"default": ["read_file"]},
    }, cfg={"workspace_root": "", "selected_operations": ["read_file"]})


@pytest.fixture(autouse=True)
def _stub(monkeypatch):
    # System module attribute stubs.
    monkeypatch.setattr(svc_system,"get_tool",
                        lambda name: {"filesystem": _fs_tool(), "shell": _FakeTool("shell"),
                                      "browser": _FakeTool("browser")}.get(name))
    monkeypatch.setattr(svc_system,"is_enabled", lambda name: False)
    monkeypatch.setattr(svc_system,"set_enabled", lambda name, val: None)
    monkeypatch.setattr(svc_system,"get_file_log_level", lambda: "INFO")
    monkeypatch.setattr(svc_system,"get_log_dir", lambda: Path("/tmp/logs"))
    monkeypatch.setattr(svc_system,"set_file_log_level", lambda lvl: None)
    monkeypatch.setattr(svc_system,"fingerprint", lambda v: "****1234")
    monkeypatch.setattr(svc_system.api_keys, "get_key", lambda k: "")
    monkeypatch.setattr(svc_system.api_keys, "set_key", lambda k, v: None)
    monkeypatch.setattr(svc_system.api_keys, "delete_key", lambda k: None)
    monkeypatch.setattr(svc_system.channels_config, "get", lambda ch, k, d=None: d)
    monkeypatch.setattr(svc_system.channels_config, "set", lambda ch, k, v: None)
    # Utilities shares the registry import names in its own module.
    monkeypatch.setattr(utils, "get_tool",
                        lambda name: _FakeTool(name, display=name.title(), desc=f"{name} tool"))
    monkeypatch.setattr(utils, "is_enabled", lambda name: name == "task")
    monkeypatch.setattr(utils, "set_enabled", lambda name, val: None)
    # Preferences stubs.
    monkeypatch.setattr(prefs_svc.identity, "get_identity_config", lambda: {"name": "Bot", "personality": "calm"})
    monkeypatch.setattr(prefs_svc.identity, "save_identity_config", lambda d: None)
    monkeypatch.setattr(prefs_svc.identity, "is_self_improvement_enabled", lambda: False)
    monkeypatch.setattr(prefs_svc.identity, "set_self_improvement_enabled", lambda v: None)
    monkeypatch.setattr(prefs_svc.identity, "sanitize_personality", lambda t: t[:200])
    monkeypatch.setattr(prefs_svc.dream_cycle, "get_config", lambda: {"enabled": True, "window_start": 1, "window_end": 5})
    monkeypatch.setattr(prefs_svc.dream_cycle, "set_enabled", lambda v: None)
    monkeypatch.setattr(prefs_svc.dream_cycle, "set_window", lambda s, e: None)
    monkeypatch.setattr(prefs_svc.dream_cycle, "get_dream_status", lambda: {"last_run": "", "last_summary": ""})
    monkeypatch.setattr(prefs_svc, "load_app_config", lambda: {"window_mode": "ask"})
    monkeypatch.setattr(prefs_svc, "save_app_config", lambda d: None)
    monkeypatch.setattr(prefs_svc, "_clear_agent_cache", lambda: None)
    # tunnel_manager is imported lazily inside system_data — patch the instance.
    import row_bot.tunnel as _tunnel
    monkeypatch.setattr(_tunnel.tunnel_manager, "is_available", lambda: False)
    monkeypatch.setattr(_tunnel.tunnel_manager, "active_tunnels", lambda: {})
    yield


# ── System data + masking (S3) ───────────────────────────────────────────────

def test_system_data_maps_controls():
    data = system.system_data()
    assert data["fs_present"] is True
    assert data["shell_enabled"] is False
    assert data["ops_groups"][0][0] == "Read-only"
    assert data["log_level"] == "INFO"
    assert data["ngrok"]["configured"] is False


def test_ngrok_status_masks_authtoken(monkeypatch):
    monkeypatch.setattr(svc_system.api_keys, "get_key", lambda k: "secret-token-xyz")
    status = svc_system._ngrok_status()
    assert status["configured"] is True
    assert status["fingerprint"] == "****1234"           # fingerprint, not plaintext
    assert "secret-token" not in str(status)


# ── System writes ────────────────────────────────────────────────────────────

def test_toggle_tool_not_found(monkeypatch):
    monkeypatch.setattr(svc_system,"get_tool", lambda name: None)
    assert system.toggle_tool("ghost", True)["ok"] is False


def test_toggle_tool_ok(monkeypatch):
    called: list = []
    monkeypatch.setattr(svc_system,"set_enabled", lambda n, v: called.append((n, v)))
    assert system.toggle_tool("shell", True)["ok"] is True
    assert called == [("shell", True)]


def test_save_ops_writes_list(monkeypatch):
    fs = _fs_tool()
    monkeypatch.setattr(svc_system,"get_tool", lambda name: fs)
    assert system.save_ops(["read_file", "write_file"])["ok"] is True
    assert fs.get_config("selected_operations") == ["read_file", "write_file"]


def test_save_tunnel_sets_provider_and_expose(monkeypatch):
    calls: dict = {}
    monkeypatch.setattr(svc_system.channels_config, "set", lambda ch, k, v: calls.setdefault(ch, {}).__setitem__(k, v))
    set_calls: list = []
    monkeypatch.setattr(svc_system.api_keys, "set_key", lambda k, v: set_calls.append((k, v)))
    # authtoken blank → not re-set
    system.save_tunnel({"provider": "ngrok", "authtoken": "", "expose": "on"})
    assert calls["tunnel"]["provider"] == "ngrok" and calls["tunnel"]["tunnel_main_app"] is True
    assert set_calls == []                               # blank authtoken kept
    system.save_tunnel({"provider": "ngrok", "authtoken": "tok", "expose": ""})
    assert set_calls == [("NGROK_AUTHTOKEN", "tok")] and calls["tunnel"]["tunnel_main_app"] is False


def test_save_tunnel_provider_allowlist(monkeypatch):
    calls: dict = {}
    monkeypatch.setattr(svc_system.channels_config, "set", lambda ch, k, v: calls.setdefault(ch, {}).__setitem__(k, v))
    monkeypatch.setattr(svc_system.api_keys, "set_key", lambda k, v: None)
    system.save_tunnel({"provider": "evil-corp", "authtoken": "", "expose": ""})
    assert calls["tunnel"]["provider"] == "ngrok"          # crafted POST normalized


def test_clear_authtoken(monkeypatch):
    deleted: list = []
    monkeypatch.setattr(svc_system.api_keys, "delete_key", lambda k: deleted.append(k))
    assert system.clear_authtoken()["ok"] is True
    assert deleted == ["NGROK_AUTHTOKEN"]


def test_set_log_level_rejects_invalid():
    assert system.set_log_level({"level": "VERBOSE"})["ok"] is False


# ── Utilities ────────────────────────────────────────────────────────────────

def test_utilities_data_counts():
    data = utils.utilities_data()
    names = [t["name"] for t in data["tools"]]
    assert "task" in names and "calculator" in names
    assert data["enabled_count"] == 1 and data["available_count"] == len(names)


def test_utilities_toggle():
    assert utils.toggle("task", False)["ok"] is True
    monkeypatch_t = pytest.MonkeyPatch()
    monkeypatch_t.setattr(utils, "get_tool", lambda name: None)
    assert utils.toggle("ghost", True)["ok"] is False
    monkeypatch_t.undo()


# ── Preferences ──────────────────────────────────────────────────────────────

def test_preferences_data_maps():
    data = prefs.preferences_data()
    assert data["name"] == "Bot" and data["window_mode"] == "ask"
    assert data["dream_enabled"] is True and data["dream_window_start"] == 1


def test_save_identity_persists_and_clears_cache(monkeypatch):
    saved: dict = {}
    cleared: list = []
    monkeypatch.setattr(prefs_svc.identity, "save_identity_config", lambda d: saved.update(d))
    monkeypatch.setattr(prefs_svc, "_clear_agent_cache", lambda: cleared.append(1))
    result = prefs.save_identity({"name": "Row", "personality": "witty"})
    assert result["ok"] is True and saved["name"] == "Row" and cleared == [1]


def test_save_window_mode_invalid():
    assert prefs.save_window_mode({"window_mode": "kiosk"})["ok"] is False


def test_save_dream_window_validates_range():
    assert prefs.save_dream_window({"window_start": "25", "window_end": "5"})["ok"] is False
    assert prefs.save_dream_window({"window_start": "2", "window_end": "6"})["ok"] is True


def test_toggle_dream(monkeypatch):
    called: list = []
    monkeypatch.setattr(prefs_svc.dream_cycle, "set_enabled", lambda v: called.append(v))
    assert prefs.toggle_dream(False)["ok"] is True and called == [False]


# ── Integration via httpx.ASGITransport ───────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    from row_bot.web import readiness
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


def test_system_subtabs_render(console_app):
    markers = {"system": "Shell access", "utilities": "productivity tools", "preferences": "Assistant identity"}
    for sub, marker in markers.items():
        async def go(s=sub):
            async with _client(console_app) as c:
                return await c.get(f"/area/system/{s}")
        body = asyncio.run(go()).text
        assert marker in body, f"{sub} sub-tab missing marker {marker!r}"


def test_system_tab_masks_authtoken(console_app, monkeypatch):
    monkeypatch.setattr(svc_system.api_keys, "get_key", lambda k: "super-secret-token")
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    assert "****1234" in body                                   # masked sentinel shown
    assert "super-secret" not in body                          # plaintext never leaks


def test_system_subtab_full_page_load_renders_shell_with_css(console_app):
    # Reloading or directly navigating to a sub-tab URL (no HX-Request) must
    # render the whole shell with <head>/CSS, wrapping the sub-tab in its group
    # shell, not the bare fragment meant for a #group-content swap.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    assert '<link rel="stylesheet" href="/static/css/tokens.css">' in body
    assert 'id="console"' in body and 'id="rail"' in body
    assert "System" in body
    assert 'hx-swap-oob="true"' not in body  # full page, not a fragment


def test_system_subtab_htmx_returns_full_shell(console_app):
    # Option D: even with HX-Request the route returns the full shell
    # (stylesheet + #console) wrapping the sub-tab content — not a bare fragment.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system", headers={"HX-Request": "true"})
    body = asyncio.run(go()).text
    assert "Shell access" in body  # sub-tab content marker
    assert '<link rel="stylesheet" href="/static/css/tokens.css">' in body
    assert 'id="console"' in body


def test_write_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/system/system/log-level", data={"level": "DEBUG"})
    assert asyncio.run(go()).status_code == 403


def test_log_level_with_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/system/system/log-level", data={"level": "DEBUG"},
                                headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200 and "DEBUG" in resp.text


def test_system_renders_ruled_rows_and_section_nav(console_app):
    # Phase 3a: card-stacked panels → ruled rows; a sticky section-nav lists
    # in-page anchors that jump to each section (the long-area nav aid).
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    assert "rb-row" in body and "rb-rows" in body
    assert "rb-section__title" in body
    assert "rb-section-nav" in body
    # Every section-nav anchor resolves to a real section id on the page.
    for anchor in ("sys-workspace", "sys-shell", "sys-browser",
                   "sys-file-ops", "sys-tunnel", "sys-logging"):
        assert f'href="#{anchor}"' in body, f"section-nav missing anchor #{anchor}"
        assert f'id="{anchor}"' in body, f"section anchor {anchor} has no target"
    # Breadcrumb placement trail renders (mitigates the rail 7→5 regroup).
    assert "rb-breadcrumbs" in body
    # Marker preserved across the density conversion.
    assert "Shell access" in body


def test_system_save_buttons_use_secondary_rank(console_app):
    # Audit #4 de-overload: the five Save actions are now --secondary (filled,
    # non-orange) instead of --primary. Toggle buttons stay the default border
    # button; Clear stays --danger. Orange no longer repeats on every Save.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    for label in ("Save workspace", "Save patterns", "Save operations",
                  "Save tunnel settings", "Save level"):
        assert label in body, f"system lost Save button {label!r}"
    # All five saves carry the strong-secondary rank (was --primary pre-3a).
    assert body.count("rb-btn--secondary") >= 5
    # Binding guard: each Save button ELEMENT carries --secondary (not just a
    # loose count that a stray secondary elsewhere could mask). A Save that
    # regressed to --primary would fail here even if another element added
    # --secondary.
    for label in ("Save workspace", "Save patterns", "Save operations",
                  "Save tunnel settings", "Save level"):
        btn = re.search(rf'<button[^>]*class="rb-btn rb-btn--secondary"[^>]*>{label}</button>', body)
        assert btn is not None, f"{label!r} button missing the rb-btn--secondary rank"
        assert "rb-btn--primary" not in btn.group(0), f"{label!r} carries --primary"


def test_system_clear_authtoken_button_uses_danger_rank(console_app, monkeypatch):
    # The Clear action (rendered only once ngrok is configured) must keep the
    # --danger rank — distinct from the workhorse --secondary Saves. Pre-3a this
    # path shared the orange overload; the rank split only holds if the
    # conditional Clear button is actually exercised.
    monkeypatch.setattr(svc_system.api_keys, "get_key", lambda k: "super-secret-token")
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    btn = re.search(r'<button[^>]*class="rb-btn rb-btn--danger"[^>]*>Clear authtoken</button>', body)
    assert btn is not None, "Clear authtoken button missing or not --danger rank"
    assert "rb-btn--primary" not in btn.group(0) and "rb-btn--secondary" not in btn.group(0)


def test_system_without_filesystem_hides_section_nav_and_leaves_no_broken_anchor(console_app, monkeypatch):
    # fs_present=False branch: the long-area section-nav must NOT render (there
    # are no workspace/shell/browser/file-ops sections to jump to), and no
    # dangling href="#sys-workspace" anchor may remain pointing at a missing id.
    monkeypatch.setattr(svc_system,"get_tool", lambda name: None)
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    assert "Filesystem tool not found." in body          # the not-found flash
    assert "rb-section-nav" not in body                    # nav suppressed
    # The workspace/shell/browser/file-ops sections live inside the fs_present
    # branch — their anchors must not outlive their targets.
    for anchor in ("sys-workspace", "sys-shell", "sys-browser", "sys-file-ops"):
        assert f'href="#{anchor}"' not in body, f"dangling section-nav anchor #{anchor}"
        assert f'id="{anchor}"' not in body, f"section {anchor} leaked outside fs_present branch"
    # Tunnel/Logging sections render unconditionally (outside the branch) and
    # still carry their own anchors — confirms the suppression is scoped, not a
    # blanket drop.
    assert 'id="sys-tunnel"' in body and 'id="sys-logging"' in body


def test_system_breadcrumb_shows_active_subtab_label(console_app):
    # The breadcrumb mitigates the rail 7→5 regroup by showing
    # Console › area › active-subtab. Asserting the class alone would pass even
    # if the active subtab label were empty — bind the rendered current-crumb to
    # the area's subtab label.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    crumb = re.search(r'<nav class="rb-breadcrumbs".*?</nav>', body, re.S).group(0)
    assert 'href="/">Console' in crumb                         # Console root link
    assert 'href="/area/system">System' in crumb               # area crumb
    # The active subtab label is the final, non-link current crumb.
    assert 'aria-current="page">System</span>' in crumb, "active subtab label missing from breadcrumb"


def test_system_page_rail_marks_system_active_not_overview(console_app):
    # The rail active marker is server-rendered per page. The only existing
    # active-marker assertion is on GET / (Overview). This locks the non-overview
    # contract: visiting /area/system/system marks System active and leaves
    # Overview without the active class (no stale/double marker).
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    system_link = re.search(r'<a class="rb-rail__link([^"]*)"[^>]*href="/area/system"[^>]*>', body)
    overview_link = re.search(r'<a class="rb-rail__link([^"]*)"[^>]*href="/area/overview"[^>]*>', body)
    assert system_link is not None and "rb-rail__link--active" in system_link.group(1), \
        "System rail link not marked active on its own page"
    assert overview_link is not None and "rb-rail__link--active" not in overview_link.group(1), \
        "Overview rail link wrongly marked active on the System page"


def test_system_preserves_all_action_endpoints(console_app, monkeypatch):
    # The ruled-row refactor must not drop or rename any hx-post endpoint,
    # including the conditional tunnel-clear (rendered once ngrok is configured).
    monkeypatch.setattr(svc_system.api_keys, "get_key", lambda k: "super-secret-token")
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system/system")
    body = asyncio.run(go()).text
    for endpoint in (
        "/area/system/system/workspace",
        "/area/system/system/tool-toggle",
        "/area/system/system/shell-blocked",
        "/area/system/system/ops",
        "/area/system/system/tunnel",
        "/area/system/system/tunnel-clear",
        "/area/system/system/log-level",
    ):
        assert endpoint in body, f"system lost endpoint {endpoint!r}"
