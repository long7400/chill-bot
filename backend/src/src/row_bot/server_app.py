"""Project-owned ASGI app singleton.

Replaces the former NiceGUI ``app`` global. The console ``register()``
call sets the singleton (both in production via ``app.py`` and in tests
that build a plain ``Starlette()`` + ``register(app)``). Dynamic route
registrators that run after boot — e.g. the SMS inbound webhook at
``channels/sms.py`` — look the app up here so they can mount runtime
routes without importing the old UI framework.

``get_app()`` returns ``None`` until ``set_app()`` has run; callers guard
accordingly. In a normal boot ``register()`` always runs first, so the
singleton is populated before any channel starts.
"""

from __future__ import annotations

_app = None


def set_app(app) -> None:
    """Record the live ASGI app (called by ``web.console.register``)."""
    global _app
    _app = app


def get_app():
    """The live ASGI app, or ``None`` if ``set_app`` has not run yet."""
    return _app
