from __future__ import annotations

"""Phase 1 regression — the HTMX console registration contract.

Server-free: asserts ``register(app)`` wires the ``/`` route and the
``/static`` mount on a plain Starlette app, and that the templates +
tokens resolve at the expected paths. No port, no lifespan, no channel
runtimes. The rendered-page behavior is covered separately by the manual
Phase 1 spike.
"""

from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.console import STATIC_DIR, TEMPLATES_DIR

app = Starlette()


def _route_paths() -> list[str]:
    return [getattr(route, "path", "") for route in app.routes]


def test_register_adds_console_route_and_static_mount():
    register(app)
    paths = _route_paths()
    assert "/" in paths
    assert any(path.startswith("/static") for path in paths)


def test_register_is_idempotent():
    # A re-entry (e.g. a second register call) must not double-register.
    register(app)
    register(app)
    assert sum(1 for p in _route_paths() if p == "/") == 1


def test_static_root_holds_tokens_and_vis_network():
    # One physical static root (S5/C7): tokens.css is new; vis-network is reused.
    assert (STATIC_DIR / "css" / "tokens.css").is_file()
    assert (STATIC_DIR / "vis-network.min.js").is_file()


def test_base_template_resolves():
    assert (TEMPLATES_DIR / "console" / "base.html").is_file()
