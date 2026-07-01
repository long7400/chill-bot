"""Versioned JSON REST API surface (FastAPI + Pydantic).

Sits alongside the HTMX console (``row_bot.web``) on the same root ASGI app.
:func:`mount` includes the ``/api/v1`` router plus CORS. ``/api/v1`` is already
ungated by ``ConsoleGateMiddleware`` (``web/security.py`` ``_UNGATED_PREFIXES``);
the real auth gate is the JWT dependency every protected route declares (Phase 3).

Error handling: FastAPI's built-in handlers already return JSON for
``HTTPException`` (4xx) and ``RequestValidationError`` (422) on ``/api/v1``
operations. A scoped JSON-5xx handler is deliberately NOT installed in Phase 2:
a global ``add_exception_handler(Exception, ...)`` hijacks FastAPI's
``ServerErrorMiddleware`` (it claims any handler keyed under ``Exception``/``500``
and routes the re-raise path away from SEM's default renderer), which breaks the
RT17 console-500 byte-identity invariant. The scoped JSON-5xx handler is now
installed (Phase 5): ``api/errors.py`` registers an ``app.exception_handler`` for
the custom ``ApiException`` subclass — a registered type is caught in
``ExceptionMiddleware``, so it never claims SEM's bare-``Exception``/500 path and
the console 500 stays byte-identical. Read handlers that do not degrade on their
own (``overview``/``diagnostics`` already wrap + degrade) wrap their body via
``to_api_exception`` so an unexpected raise (corrupt SQLite, malformed config)
becomes a JSON 500, not SEM's HTML 500.

Sub-project #1 of the HTMX -> FastAPI REST migration
(plan ``260623-0933-htmx-to-fastapi-rest-api``).
"""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from fastapi import FastAPI


def mount(app: "FastAPI") -> None:
    """Wire the ``/api/v1`` JSON REST surface onto ``app``.

    The router is included on the root app (not a mounted sub-app) so FastAPI
    dependency overrides propagate app-wide (FastAPI discussion #6252). CORS is
    API-only; the HTMX console is untouched. The scoped JSON-5xx handler is
    registered here (see module docstring + ``api/errors.py``).
    """
    from row_bot.api.config import configure_cors
    from row_bot.api.errors import register_json_error_handler
    from row_bot.api.v1.router import api_router

    app.include_router(api_router, prefix="/api/v1")
    configure_cors(app)
    register_json_error_handler(app)


__all__ = ["mount"]
