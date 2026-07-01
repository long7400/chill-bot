"""HTMX + Alpine admin console package.

Operator-only configuration surface (PRODUCT.md / DESIGN.md). Migrates the
admin console from NiceGUI onto the existing FastAPI/Starlette app surface by
surface; NiceGUI stays functional at ``/`` until Phase 9.

Phase 1 entry point: :func:`row_bot.web.console.register`.
"""

from row_bot.web.console import register

__all__ = ["register"]
