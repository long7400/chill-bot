"""Phase 3 console shell — integration via httpx.ASGITransport on a plain
Starlette app (no NiceGUI lifespan). Covers the security gate (loopback +
CSRF + cross-origin), the shell render, the polled status fragment, and area
navigation (content swap + OOB rail active marker).

The transport runs WITHOUT lifespan, so NiceGUI's startup/run-config check
never fires; middleware + routes resolve exactly as they do on nicegui.app in
prod. base_url is https so the Secure session cookie round-trips in the jar.
"""

from __future__ import annotations

import asyncio
import re

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.ui.status_checks import CheckResult
from row_bot.web import readiness, register, status_data

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


@pytest.fixture(autouse=True)
def _stub_readiness(monkeypatch):
    # GET / renders the Overview board, which would otherwise run the
    # full real check set. Stub the board data so shell/csrf tests stay fast
    # and deterministic. (The board itself is covered in test_web_overview.py.)
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(
        readiness, "next_steps",
        lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []},
    )


@pytest.fixture
def console_app():
    app = Starlette()
    register(app)
    return app


def _client(console_app, host="127.0.0.1"):
    transport = httpx.ASGITransport(app=console_app, client=(host, 0))
    return httpx.AsyncClient(transport=transport, base_url="https://testserver")


def _run(coro):
    return asyncio.run(coro)


def test_console_shell_renders_with_rail_status_and_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    resp = _run(go())
    assert resp.status_code == 200
    body = resp.text
    assert 'id="rail"' in body and "Overview" in body
    assert 'id="status-pills"' in body
    assert 'name="rb-csrf-token"' in body
    assert "Models &amp; Providers" in body or "Models & Providers" in body
    # Session cookie auto-issued on first loopback GET.
    assert any(c.name == "session" for c in resp.cookies.jar)


def test_status_fragment_returns_ribbon(console_app, monkeypatch):
    # Phase 2: /status returns the health-ribbon view — an aggregate headline +
    # grouped, click-to-drill cells (audit #5). The light check "Ollama"
    # (settings_tab=Models) rolls up into the "Models & Providers" group.
    status_data._cache.clear()
    status_data._cache_time = 0.0
    monkeypatch.setattr(
        status_data,
        "run_light_checks",
        lambda: [CheckResult("Ollama", "ok", "Server reachable", settings_tab="Models")],
    )

    async def go():
        async with _client(console_app) as c:
            return await c.get("/status")

    resp = _run(go())
    assert resp.status_code == 200
    body = resp.text
    assert "System ready" in body                       # all-ok headline
    assert "Models &amp; Providers" in body             # grouped cell title
    assert "rb-health-pill" in body                     # ribbon cell class
    assert 'href="/area/models-providers"' in body      # click-to-drill
    assert "1/1" in body                                # ready/total count


def test_console_shell_renders_persistent_ribbon(console_app):
    # Phase 2: the ribbon is a body-level, hx-preserve'd sibling of #console so
    # it survives boosted rail navigation; the diagnosis slot lives in #console.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    body = _run(go()).text
    assert 'id="status-bar" class="rb-status-bar" hx-preserve' in body
    # Body-level: the ribbon precedes #console in the document.
    assert body.index('id="status-bar"') < body.index('id="console"')
    assert "rb-ribbon__headline" in body               # headline server-rendered
    assert 'id="status-pills"' in body                 # poll/Refresh target
    assert 'id="diag-slot"' in body                    # relocated into #console


def test_console_shell_renders_responsive_drawer_chrome(console_app):
    # Phase 5: below 860px the rail becomes an off-canvas drawer toggled from the
    # preserved ribbon. The toggle + scrim ride the hx-preserve'd #status-bar so
    # they never re-render; drawer state lives on <body>, set by base.html JS.
    # This locks the drawer contract: a labelled trigger pointing at a labelled
    # nav, plus the scrim. (CSS/JS behaviour is a manual browser check.)
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    body = _run(go()).text
    assert 'id="rail-toggle"' in body                 # hamburger trigger
    assert 'aria-controls="rail"' in body             # points at the nav
    assert 'aria-expanded="false"' in body            # starts closed
    assert 'aria-label="Toggle navigation menu"' in body
    # Scrim is present and marked decorative (not the diag-skeleton's aria-hidden).
    assert 'id="rail-backdrop" class="rb-rail-backdrop" aria-hidden="true"' in body
    # The controlled nav stays labelled wherever the rail renders.
    assert '<nav id="rail"' in body and 'aria-label="Primary navigation"' in body


def test_console_shell_renders_skip_to_content_link(console_app):
    # Phase 6 (WCAG 2.4.1 bypass blocks): a skip link is the first focusable
    # element in the body, jumping to #content so the rail + ribbon are
    # bypassable. hx-boost="false" keeps it a native same-page fragment jump
    # (no ajax nav), so the browser owns the focus move. The jump target is
    # focusable (tabindex=-1 on <main id="content"> in shell.html).
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    body = _run(go()).text
    assert 'class="rb-skip-link" href="#content"' in body
    assert 'Skip to content' in body
    # It precedes the ribbon + console so it is the first focusable stop.
    assert body.index("rb-skip-link") < body.index('id="status-bar"')
    assert body.index("rb-skip-link") < body.index('id="console"')
    # Every full shell carries the focusable jump target.
    assert '<main id="content" class="rb-content" tabindex="-1">' in body


def test_console_shell_wires_focus_management_on_nav(console_app):
    # Phase 6 (WCAG 2.4.7 + DESIGN §10/§11): after a boosted <a> nav settles,
    # focus moves to #content. The contract is a beforeRequest flag gated on
    # <A> + an afterSettle that focuses #content. Fragment swaps are
    # <button>/<form>-triggered (never <A>), so the poll/diagnosis/toasts never
    # trip it. (Behaviour is a manual browser check; this locks the script.)
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    body = _run(go()).text
    assert "navSwapPending" in body
    assert "elt.tagName === 'A'" in body
    assert "getElementById('content')" in body
    assert "main.focus()" in body


def test_console_shell_hardens_drawer_focus_trap_and_resize(console_app):
    # Phase 6 hardening of the Phase-5 drawer: a Tab focus-trap (cycle within
    # #rail) + a debounced resize close. Background scroll-lock is CSS (asserted
    # in the design-token suite). Behaviour is a manual browser check; this
    # locks the script contract.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/")

    body = _run(go()).text
    assert "drawerTabables" in body        # trap helper present
    assert "evt.key === 'Tab'" in body     # Tab trap wired
    assert "resizeTimer" in body           # debounced resize (was a raw listener)


def test_area_route_renders_full_shell_with_active_rail(console_app):
    # Option D: every navigation GET returns the full shell regardless of
    # HX-Request, with the active rail marker server-rendered. No OOB swap.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system", headers={"HX-Request": "true"})

    resp = _run(go())
    assert resp.status_code == 200
    body = resp.text
    assert "System" in body
    assert _TOKENS_CSS in body            # full shell with stylesheet
    assert 'id="console"' in body         # shell root present
    assert 'aria-current="page"' in body  # active marker server-rendered
    assert _OOB not in body               # no out-of-band swap payload


def test_area_url_full_page_load_renders_shell_with_css(console_app):
    # Reloading (F5) or directly navigating to an /area/... URL the rail pushed
    # has no HX-Request header, so it must render the whole shell with <head> and
    # the stylesheet, not the bare fragment built for a #content swap. Regression
    # for the "reload loses CSS" bug.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/system")

    resp = _run(go())
    assert resp.status_code == 200
    body = resp.text
    assert '<link rel="stylesheet" href="/static/css/tokens.css">' in body
    assert 'id="console"' in body and 'id="rail"' in body and 'id="status-bar"' in body
    assert "System" in body
    # A full page is not a fragment: no out-of-band rail swap payload.
    assert 'hx-swap-oob="true"' not in body


def test_unknown_area_returns_404(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/does-not-exist")

    resp = _run(go())
    assert resp.status_code == 404


def test_non_loopback_peer_is_rejected(console_app):
    async def go():
        async with _client(console_app, host="8.8.8.8") as c:
            return await c.get("/")

    resp = _run(go())
    assert resp.status_code == 403
    assert "loopback-only" in resp.text


def test_post_without_csrf_is_rejected(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/status")

    resp = _run(go())
    assert resp.status_code == 403


def test_post_with_valid_csrf_passes_the_gate(console_app):
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            # /status is GET-only; a valid token clears CSRF, then the
            # router returns 405 (method not allowed) — proving the gate opened.
            return await c.post("/status", headers={"X-CSRFToken": token})

    resp = _run(go())
    assert resp.status_code == 405


def test_cross_origin_post_is_rejected(console_app):
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post(
                "/status",
                headers={"X-CSRFToken": token, "Origin": "https://evil.example"},
            )

    resp = _run(go())
    assert resp.status_code == 403


def test_non_console_path_is_not_gated(console_app):
    # The /api/* surface (launcher ping, webhooks, client errors) must pass
    # through untouched by the console gate.
    async def go():
        async with _client(console_app) as c:
            return await c.get("/api/launcher-ping")

    resp = _run(go())
    # 404 is fine (route not registered on the test app) — the point is it is
    # NOT a 403 from the console gate.
    assert resp.status_code != 403


def test_external_sms_webhook_is_not_gated(console_app):
    # /sms is mounted at channel-start by channels/sms.py and reached
    # non-loopback via the ngrok tunnel (Twilio inbound). It must bypass the
    # console gate — regression guard for the Phase 9c pass-list (the gate must
    # not reject the external Twilio peer with 403).
    from starlette.responses import PlainTextResponse

    async def _sms(request):  # noqa: ARG001
        return PlainTextResponse("ok")

    console_app.add_route("/sms", _sms, methods=["POST"])

    async def go():
        async with _client(console_app, host="8.8.8.8") as c:
            return await c.post("/sms", data={"From": "+15550001234", "Body": "hi"})

    resp = _run(go())
    assert resp.status_code == 200


# ── Phase 2: Option D target contract — every console GET returns a full doc ──
# Every console navigation GET returns a FULL document (stylesheet + #console)
# regardless of HX-Request, and no GET emits an out-of-band swap. The live poll
# endpoint (/area/workflows/live) is excluded — it returns only its fragment
# (see test_web_workflows.py::test_workflows_live_poll_returns_fragment_only).

_TOKENS_CSS = '<link rel="stylesheet" href="/static/css/tokens.css">'
_OOB = 'hx-swap-oob="true"'

# Per-view setup callables that make a route return real content. Each reuses
# the same stubs the per-view test files use (no invented stubs).
def _stub_workflow_task(monkeypatch):
    from row_bot.services import workflows as svc
    monkeypatch.setattr(svc.tasks, "list_tasks", lambda: [])
    monkeypatch.setattr(svc.tasks, "get_task", lambda tid: {
        "id": "t1", "name": "Daily digest", "icon": "⚡", "description": "news",
        "enabled": True, "schedule": "", "at": None, "trigger": None,
        "prompts": ["summarize"], "steps": [], "safety_mode": "approve", "last_status": "",
    })
    # One active run so the live fragment surfaces its Active runs section.
    monkeypatch.setattr(svc.tasks, "get_running_tasks", lambda: {
        "th1": {"task_id": "t1", "name": "Daily digest", "icon": "⚡", "step": 1,
                "total": 2, "step_label": "working", "started_at": "2026-06-20T10:00:00"}})
    monkeypatch.setattr(svc.tasks, "get_running_task_thread", lambda tid: None)
    monkeypatch.setattr(svc.tasks, "get_recent_runs", lambda limit=10: [])
    monkeypatch.setattr(svc.tasks, "get_pending_approvals", lambda: [])
    monkeypatch.setattr(svc.tasks, "get_global_approval_mode", lambda: "block")
    monkeypatch.setattr(svc.tasks, "get_task_approval_mode", lambda t: t.get("safety_mode", "block"))
    monkeypatch.setattr(svc, "get_enabled_tools", lambda: [])


def _stub_skill_edit(monkeypatch):
    import types as _types
    from row_bot.web.views import skills
    monkeypatch.setattr(skills, "get_skill", lambda n: _types.SimpleNamespace(
        name=n, display_name="My Skill", icon="⚡", description="a skill",
        instructions="do x", source="user", tags=[]))
    monkeypatch.setattr(skills, "estimate_skill_tokens", lambda n: 1)


def _stub_mcp(monkeypatch):
    from row_bot.web.views import mcp
    monkeypatch.setattr(mcp.mcp_config, "get_servers", lambda **k: {
        "weather": {"enabled": True, "transport": "stdio", "command": "npx",
                     "args": [], "url": "", "env": {}, "headers": {}, "connect_timeout": 30}})
    monkeypatch.setattr(mcp.mcp_config, "masked_config",
                        lambda: {"servers": {"weather": {"env": {}}}})
    monkeypatch.setattr(mcp, "server_rows", lambda: [{
        "name": "weather", "enabled": True, "transport": "stdio", "status": "connected",
        "last_error": "", "command": "npx", "args": [], "url": "", "connect_timeout": 30,
        "env_masked": {}, "headers_masked": {}, "env_count": 0, "headers_count": 0,
        "tools": [], "conflicts": []}])
    monkeypatch.setattr(mcp, "_summary", lambda: {
        "enabled": True, "sdk_available": True, "server_count": 1,
        "connected_server_count": 1, "enabled_tool_count": 0,
        "destructive_tool_count": 0, "tool_count": 0})


def _stub_plugin(monkeypatch):
    from row_bot.web.views import plugins
    monkeypatch.setattr(plugins, "plugin_state_view", lambda pid: {
        "id": pid, "name": "Demo", "version": "1.0.0", "icon": "🔌",
        "description": "", "author": "Author", "license": "MIT",
        "tools": [], "skills": [], "key_fields": [], "config_fields": []})


def _stub_knowledge_entity(monkeypatch):
    monkeypatch.setattr("row_bot.knowledge_graph.get_entity",
                        lambda eid: {"subject": "Alice", "entity_type": "person", "description": "d"})
    monkeypatch.setattr("row_bot.knowledge_graph.VALID_ENTITY_TYPES", {"person", "place"})


# (url, content marker, setup). The marker confirms the route rendered its real
# surface (not an error/empty placeholder). The navigation GET routes are
# exercised here against the Option D full-document contract. /area/workflows/live
# is intentionally absent — it is a poll endpoint that returns only its fragment
# (see test_web_workflows.py::test_workflows_live_poll_returns_fragment_only).
_ROUTES = [
    ("/area/system", "System", None),
    ("/area/system/system", "Shell access", None),
    ("/area/workflows/main", "Run history", _stub_workflow_task),
    ("/area/workflows/new", "New workflow", _stub_workflow_task),
    ("/area/workflows/edit?id=t1", "Daily digest", _stub_workflow_task),
    ("/area/tools/skills/new", "New skill", None),
    ("/area/tools/skills/edit?name=x", "Edit skill", _stub_skill_edit),
    ("/area/tools/mcp/new", "New MCP server", _stub_mcp),
    ("/area/tools/mcp/edit?name=weather", "Edit server", _stub_mcp),
    ("/area/tools/mcp/diagnostics", "MCP diagnostics", _stub_mcp),
    ("/area/tools/plugins/demo/config", "Demo", _stub_plugin),
    ("/area/knowledge-memory/knowledge/edit?entity=e1", "Edit entity", _stub_knowledge_entity),
]


def _full_doc_params():
    """Flatten ROUTES × {no-header, htmx}. Option D holds for both paths."""
    params = []
    for url, marker, setup in _ROUTES:
        params.append(pytest.param(url, marker, setup, None,
                                   id=f"{url.split('?')[0]}-full"))
        params.append(pytest.param(url, marker, setup, {"HX-Request": "true"},
                                   id=f"{url.split('?')[0]}-htmx"))
    return params


@pytest.mark.parametrize("url,marker,setup,headers", _full_doc_params())
def test_every_console_get_returns_full_document(
    console_app, monkeypatch, url, marker, setup, headers
):
    """Option D: every console GET returns the full document
    (tokens.css + #console) regardless of HX-Request."""
    if setup is not None:
        setup(monkeypatch)

    async def go():
        async with _client(console_app) as c:
            return await c.get(url, headers=headers)
    body = _run(go()).text
    assert marker in body  # route rendered its real surface
    assert _TOKENS_CSS in body, "missing tokens.css stylesheet"
    assert 'id="console"' in body, "missing #console shell root"


def _no_oob_params():
    """Same matrix as _full_doc_params, dropping the marker (unused here)."""
    return [
        pytest.param(url, setup, headers, id=f"{url.split('?')[0]}-{suffix}")
        for url, _marker, setup in _ROUTES
        for suffix, headers in (("full", None), ("htmx", {"HX-Request": "true"}))
    ]


@pytest.mark.parametrize("url,setup,headers", _no_oob_params())
def test_no_console_get_emits_oob(console_app, monkeypatch, url, setup, headers):
    """Option D: no console GET response carries hx-swap-oob."""
    if setup is not None:
        setup(monkeypatch)

    async def go():
        async with _client(console_app) as c:
            return await c.get(url, headers=headers)
    body = _run(go()).text
    assert _OOB not in body
