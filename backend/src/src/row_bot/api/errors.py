"""Scoped JSON-5xx for ``/api/v1`` (RT17 SEM-hijack avoidance).

A handler keyed on the custom :class:`ApiException` subclass runs in Starlette's
``ExceptionMiddleware`` — which catches *registered* exception types — **not** in
``ServerErrorMiddleware``, which owns the bare-``Exception``/500 path and the
console's byte-identical ``text/plain "Internal Server Error"`` 500 (RT17).
Registering for ``ApiException`` alone therefore never claims the SEM path, so an
unhandled console exception still renders the exact baseline string and an
unhandled ``/api/v1`` exception that is NOT wrapped still falls through to SEM
(HTML 500) — only the exceptions the API deliberately converts become JSON.

Read handlers that do not degrade on their own (``overview``/``diagnostics``
already wrap + degrade) apply :func:`to_api_exception` so an unexpected raise
(corrupt/locked SQLite, malformed config, registry error) becomes a JSON 500
instead of Starlette's HTML 500 on a JSON endpoint. ``HTTPException`` passes
through unchanged so 4xx/404 stay typed.
"""

from __future__ import annotations

import functools
import inspect
from collections.abc import Callable
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse

# A deliberately generic detail — no exception message or stack reaches the
# client (the operator reads the stack from the server log).
_API_500_DETAIL = "internal error"


class ApiException(Exception):
    """An ``/api/v1`` request failed unexpectedly → JSON 500 (not SEM's HTML 500)."""


def to_api_exception(handler: Callable[..., Any]) -> Callable[..., Any]:
    """Wrap a route handler so a non-HTTPException raise becomes ``ApiException``.

    Preserves the original signature (``functools.wraps``) so FastAPI's
    dependency analysis + sync/async threadpool dispatch are unchanged: a wrapped
    plain ``def`` still runs in the threadpool, a wrapped ``async def`` on the
    loop. ``HTTPException`` is re-raised verbatim so 404/422/etc. keep their
    status + detail.
    """
    if inspect.iscoroutinefunction(handler):

        @functools.wraps(handler)
        async def _async_wrapper(*args: Any, **kwargs: Any) -> Any:
            try:
                return await handler(*args, **kwargs)
            except HTTPException:
                raise
            except Exception as exc:  # noqa: BLE001 — convert to a typed JSON 5xx
                raise ApiException(_API_500_DETAIL) from exc

        return _async_wrapper

    @functools.wraps(handler)
    def _sync_wrapper(*args: Any, **kwargs: Any) -> Any:
        try:
            return handler(*args, **kwargs)
        except HTTPException:
            raise
        except Exception as exc:  # noqa: BLE001 — convert to a typed JSON 5xx
            raise ApiException(_API_500_DETAIL) from exc

    return _sync_wrapper


def register_json_error_handler(app: FastAPI) -> None:
    """Map ``ApiException`` → JSON 500 (handled in ExceptionMiddleware, not SEM)."""
    @app.exception_handler(ApiException)
    async def _handle_api_exception(_request, _exc: ApiException) -> JSONResponse:
        return JSONResponse(status_code=500, content={"detail": _API_500_DETAIL})
