"""Aggregate ``/api/v1`` routers.

Three groups:

* **public** — ``/health`` liveness probe (no auth) so Caddy/load balancers probe
  without a token.
* **auth** — ``/auth/token`` (loopback-only mint) + ``/auth/refresh`` (refresh-
  gated). Not JWT-gated: mint is loopback-gated, refresh is refresh-gated.
* **protected** — every data route (``/tokens`` today) declares the JWT gate by
  default via the protected router, so no future data route ships open (RT5).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from row_bot.api.deps import require_api_auth
from row_bot.api.v1.routers import (
    auth,
    channels,
    diagnostics,
    documents,
    health,
    knowledge,
    mcp,
    overview,
    plugins,
    preferences,
    skills,
    status,
    system,
    tokens,
    tracker,
    workflows,
)

api_router = APIRouter()

# Public: liveness probe (no auth).
api_router.include_router(health.router)

# Auth surface: mint is loopback-gated inside the handler; refresh is
# refresh-gated. Neither requires a JWT.
api_router.include_router(auth.router)

# Protected: every data route. Auth-required by default; add new domain routers
# (workflows, channels, ...) here as the migration proceeds.
protected_router = APIRouter(dependencies=[Depends(require_api_auth)])
protected_router.include_router(tokens.router)
protected_router.include_router(status.router)
protected_router.include_router(workflows.router)
protected_router.include_router(channels.router)
protected_router.include_router(overview.router)
protected_router.include_router(diagnostics.router)
protected_router.include_router(skills.router)
protected_router.include_router(mcp.router)
protected_router.include_router(plugins.router)
protected_router.include_router(knowledge.router)
protected_router.include_router(documents.router)
protected_router.include_router(tracker.router)
protected_router.include_router(preferences.router)
protected_router.include_router(system.router)
api_router.include_router(protected_router)
