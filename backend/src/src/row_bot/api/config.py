"""CORS allowlist for the ``/api/v1`` JSON surface.

Origins are env-driven; the default is loopback only. Credentials are allowed
because the refresh token rides an httpOnly cookie (Phase 3 RT12), so the origin
list is concrete and never ``*``.
"""

from __future__ import annotations

import os
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from fastapi import FastAPI

# Refresh token lives in an httpOnly+Secure+SameSite=Strict cookie (Phase 3), so
# the API must send credentials — CORS therefore needs allow_credentials AND a
# concrete origin allowlist (never "*" alongside credentials).
_DEFAULT_ORIGINS = "http://localhost:8080,http://127.0.0.1:8080"


def cors_origins() -> list[str]:
    """Allowed origins from ``ROW_BOT_API_CORS_ORIGINS`` (comma-sep), else loopback."""
    raw = os.environ.get("ROW_BOT_API_CORS_ORIGINS", "").strip() or _DEFAULT_ORIGINS
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def configure_cors(app: "FastAPI") -> None:
    """Add CORSMiddleware with the allowlist + credentials (RT12)."""
    from fastapi.middleware.cors import CORSMiddleware

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
