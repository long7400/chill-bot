"""Release-status tool — agent-facing wrappers around updater.py.

Provides:
- ``row_bot_check_for_updates`` — read-only poll
"""

from __future__ import annotations

import logging

from langchain_core.tools import StructuredTool
from pydantic import BaseModel

from row_bot.tools.base import BaseTool
from row_bot.tools import registry

logger = logging.getLogger(__name__)


# ── Input schemas ──────────────────────────────────────────────────────

class _NoArgs(BaseModel):
    pass


# ── Implementation ─────────────────────────────────────────────────────

def _check_for_updates() -> str:
    import row_bot.updater as updater

    try:
        info = updater.check_for_updates(force=True)
    except Exception as exc:  # pragma: no cover - defensive
        return f"Update check failed: {exc}"
    s = updater.summary_for_status()
    if s.get("dev_install"):
        return "Running from a development checkout — background release checks are disabled."
    if info is None:
        return f"No update available. You're on v{s['current_version']} ({s['channel']})."
    lines = [
        f"Update available: v{info.version} ({info.channel} channel).",
        f"You're on v{s['current_version']}.",
    ]
    if info.notes_summary:
        lines.append("")
        lines.append(info.notes_summary)
    lines.append("")
    lines.append(f"Release page: {info.html_url}")
    lines.append("Use your source/server deployment process to upgrade.")
    return "\n".join(lines)

# ── Tool class ─────────────────────────────────────────────────────────

class UpdaterTool(BaseTool):

    @property
    def name(self) -> str:
        return "row_bot_updater"

    @property
    def display_name(self) -> str:
        return "⬆ Release status"

    @property
    def description(self) -> str:
        return (
            "Check Row-Bot release status from GitHub Releases. Upgrades are "
            "handled by the admin's source/server deployment process."
        )

    @property
    def enabled_by_default(self) -> bool:
        return True

    @property
    def destructive_tool_names(self) -> set[str]:
        return set()

    def as_langchain_tools(self) -> list:
        return [
            StructuredTool.from_function(
                func=_check_for_updates,
                name="row_bot_check_for_updates",
                description=(
                    "Check GitHub for a newer release of Row-Bot on the user's "
                    "channel (stable or beta). Returns the available version, "
                    "release summary, and a link to the release page. "
                    "Read-only — does not download or install anything."
                ),
                args_schema=_NoArgs,
            ),
        ]

    def execute(self, query: str) -> str:
        return _check_for_updates()


registry.register(UpdaterTool())
