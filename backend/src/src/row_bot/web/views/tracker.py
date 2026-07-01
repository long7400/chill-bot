"""Tracker sub-tab (Phase 6e) — habit/health tracker overview.

Parity slice of the old "Tracker" settings tab: enable toggle, per-tracker cards
(count + last entry), and delete-all. The tracker is a LOCAL-ONLY sqlite store
with NO sync concept anywhere in the source (grep-confirmed) — so the brief's
"sync status / last-sync / manual sync" controls do NOT exist to port; only the
enable toggle + listing + delete-all are real. That divergence is documented.

The sqlite connection is opened + closed per call (the old UI pattern); WAL mode
makes concurrent reads safe. No AppState (A2); state flows through
``tools.tracker_tool`` + ``tools.registry``.
"""

from __future__ import annotations

import logging

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.tools.registry import get_tool, is_enabled, set_enabled

from row_bot.web.console import _templates, action_fragment

logger = logging.getLogger(__name__)


def _tracker_rows() -> tuple[list[dict], int, str]:
    """Return (rows, total_entries, error). Opens/closes the conn per call."""
    from row_bot.tools import tracker_tool

    try:
        conn = tracker_tool._get_db()
    except Exception as exc:
        logger.warning("tracker db open failed: %s", exc)
        return [], 0, str(exc)
    try:
        trackers = tracker_tool._get_all_trackers(conn)
        total = conn.execute("SELECT COUNT(*) FROM entries").fetchone()[0]
        rows = []
        for t in trackers:
            tid = t["id"]
            entry_count = conn.execute(
                "SELECT COUNT(*) FROM entries WHERE tracker_id = ?", (tid,)
            ).fetchone()[0]
            last = conn.execute(
                "SELECT timestamp FROM entries WHERE tracker_id = ? ORDER BY timestamp DESC LIMIT 1",
                (tid,),
            ).fetchone()
            last_str = (last[0][:10] if last and last[0] else "never")
            unit = t.get("unit")
            type_badge = t["type"] + (f" ({unit})" if unit else "")
            rows.append({
                "id": tid, "name": t["name"], "type_badge": type_badge,
                "entry_count": entry_count, "last_entry": last_str,
            })
        return rows, total, ""
    except Exception as exc:
        logger.warning("tracker query failed: %s", exc)
        return [], 0, str(exc)
    finally:
        try:
            conn.close()
        except Exception:
            pass


def tracker_data() -> dict:
    tool = get_tool("tracker")
    rows, total_entries, error = _tracker_rows()
    return {
        "enabled": bool(is_enabled("tracker")),
        "tool_present": tool is not None,
        "tool_description": getattr(tool, "description", "") if tool else "",
        "tracker_count": len(rows),
        "total_entries": total_entries,
        "trackers": rows,
        "error": error,
    }


def toggle(enabled: bool) -> dict:
    if get_tool("tracker") is None:
        return {"ok": False, "message": "Tracker tool not found."}
    set_enabled("tracker", bool(enabled))
    return {"ok": True, "message": f"Tracker {'enabled' if enabled else 'disabled'}."}


def clear_all() -> dict:
    from row_bot.tools import tracker_tool

    try:
        conn = tracker_tool._get_db()
    except Exception as exc:
        logger.warning("tracker clear-all db open failed: %s", exc)
        return {"ok": False, "message": f"Clear failed: {exc}"}
    try:
        conn.execute("DELETE FROM entries")
        conn.execute("DELETE FROM trackers")
        conn.commit()
    except Exception as exc:
        logger.warning("tracker clear-all failed: %s", exc)
        return {"ok": False, "message": f"Clear failed: {exc}"}
    finally:
        try:
            conn.close()
        except Exception:
            pass
    return {"ok": True, "message": "All tracker data deleted."}


def _ctx(request: Request, **extra) -> dict:
    from row_bot.web.console import console_context

    ctx = console_context(request, area="knowledge-memory")
    ctx.update(tracker_data())
    ctx.update(extra)
    return ctx


def render_fragment(request: Request, **extra) -> str:
    return _templates.get_template("console/groups/tracker.html").render(**_ctx(request, **extra))


# ── Route handlers ───────────────────────────────────────────────────────────

def _bool(form_value) -> bool:
    return str(form_value).lower() in ("on", "true", "1", "yes")


async def toggle_route(request: Request) -> HTMLResponse:
    form = await request.form()
    result = toggle(_bool(form.get("enabled")))
    return HTMLResponse(action_fragment(request, render_fragment, result))


async def clear_all_route(request: Request) -> HTMLResponse:
    result = clear_all()
    return HTMLResponse(action_fragment(request, render_fragment, result))
