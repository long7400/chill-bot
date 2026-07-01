"""``/api/v1/channels*`` read + writes (Phase 5 read, Phase 6 slice 3c writes).

Read — ``GET /channels/{name}/status``: the live status projection is read from
the console channels view because it is **not** pure (it reads the view's
in-flight start/stop lifecycle state ``_tasks`` / ``_pending`` / ``_errors``);
lifting it to ``services/`` would split the ``all_channels`` binding the console
+ its tests stub on the view (RT14 lifts *pure* funcs only; this one stays
coupled to lifecycle state until the Phase 8 teardown moves the lifecycle with
it). The import is deferred to the handler so mounting the API does not pull the
console into the bare API app.

Writes — ``:save`` / ``:clear-secret`` call the lifted pure cores
(``row_bot.services.channels``) at module load (no console deps); ``:start`` /
``:stop`` are the async start/stop lifecycle and lazy-import the view in-handler
(view-coupled → lift deferred to Phase 8, same pattern as slice 2's destructive
ops). The running func is the parity oracle (RT11): each handler surfaces the
service/view ``{"ok","message"}`` dict as :class:`ActionResponse`; ``ok:False``
(unknown channel / unknown field / unconfigured / busy) maps to HTTP 400.

Every route lives on the protected router, so ``require_api_auth`` gates each
(RT5). Sync cores → plain ``def`` (FastAPI threadpool, RT10); the async
start/stop → ``async def``. All wrapped in :func:`to_api_exception` (RT17).
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, HTTPException, status

from row_bot.api.errors import to_api_exception
from row_bot.api.v1.schemas.channels import ChannelClearSecretRequest, ChannelStatus
from row_bot.api.v1.schemas.workflows import ActionResponse
from row_bot.services import channels as cores

router = APIRouter(tags=["channels"])


def _action(result: dict) -> ActionResponse:
    return ActionResponse(
        ok=bool(result.get("ok")), message=str(result.get("message", ""))
    )


def _raise_if_failed(result: dict) -> ActionResponse:
    """Map a service ``{ok,message}`` result: ok→200 body, else HTTP 400 + message."""
    if not result.get("ok"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(result.get("message", "request failed")),
        )
    return _action(result)


# ── Read ──────────────────────────────────────────────────────────────────────


@router.get(
    "/channels/{name}/status",
    response_model=ChannelStatus,
    summary="Live status for one channel (running / configured / pending op).",
)
@to_api_exception
def channel_status(name: str) -> ChannelStatus:
    from row_bot.web.views import channels as console_channels

    if not any(c.name == name for c in console_channels.all_channels()):
        raise HTTPException(status_code=404, detail="Unknown channel.")
    return ChannelStatus(**console_channels.status_data(name))


# ── Writes ────────────────────────────────────────────────────────────────────


@router.post(
    "/channels/{name}:save",
    response_model=ActionResponse,
    summary="Save a channel's submitted config fields (secrets + non-secret config).",
)
@to_api_exception
def save_channel(name: str, body: dict[str, Any] = Body(...)) -> ActionResponse:
    # Body is a dynamic per-channel field map ({field_key: value}); spread into
    # the lifted core, which iterates the channel's declared config_fields.
    return _raise_if_failed(cores.save_channel_from_kwargs(name, **body))


@router.post(
    "/channels/{name}:clear-secret",
    response_model=ActionResponse,
    summary="Clear one declared channel secret (allowlisted to this channel's env keys).",
)
@to_api_exception
def clear_secret(name: str, body: ChannelClearSecretRequest) -> ActionResponse:
    return _raise_if_failed(cores.clear_secret(name, body.env_key))


@router.post(
    "/channels/{name}:start",
    response_model=ActionResponse,
    summary="Start a configured channel (fire-and-forget; poll :status for the result).",
)
@to_api_exception
async def start_channel(name: str) -> ActionResponse:
    from row_bot.web.views import channels as console_channels

    return _raise_if_failed(await console_channels.start_channel(name))


@router.post(
    "/channels/{name}:stop",
    response_model=ActionResponse,
    summary="Stop a running channel (fire-and-forget; poll :status for the result).",
)
@to_api_exception
async def stop_channel(name: str) -> ActionResponse:
    from row_bot.web.views import channels as console_channels

    return _raise_if_failed(await console_channels.stop_channel(name))
