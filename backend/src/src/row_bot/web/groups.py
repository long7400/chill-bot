"""Settings group shells — a group area renders a horizontal sub-tab bar plus a
``#group-content`` target. Each sub-tab is a full page (deep-linkable); htmx
boosts the sub-tab links and the active sub-tab is server-rendered.

``GROUPS`` is filled per phase. Phase 5a adds ``models-providers``; Phases 6/7
add ``tools``, ``knowledge-memory``, ``system``.
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.web.console import _templates, console_context, shell_response

# area -> [(subtab_slug, label), ...]. All Phase 6 sub-tabs register now so the
# sub-tab bar renders; views land per slice (6a Search+Skills, 6b MCP+Plugins,
# 6c Accounts, 6d Knowledge graph, 6e Documents+Tracker). An unbuilt sub-tab
# renders the area placeholder until its view is wired.
GROUPS: dict[str, list[tuple[str, str]]] = {
    "models-providers": [("providers", "Providers"), ("models", "Models")],
    "tools": [
        ("search", "Search"),
        ("skills", "Skills"),
        ("accounts", "Accounts"),
        ("mcp", "MCP"),
        ("plugins", "Plugins"),
    ],
    "knowledge-memory": [
        ("knowledge", "Knowledge"),
        ("documents", "Documents"),
        ("tracker", "Tracker"),
    ],
    "system": [
        ("system", "System"),
        ("utilities", "Utilities"),
        ("preferences", "Preferences"),
    ],
}


def is_group(area: str) -> bool:
    return area in GROUPS


def group_subtabs(area: str) -> list[tuple[str, str]]:
    return GROUPS.get(area, [])


def default_subtab(area: str) -> str:
    return GROUPS[area][0][0]


def render_group_shell(request: Request, area: str, active_subtab: str, content_html: str) -> str:
    ctx = console_context(request, area=area)
    ctx["group_area"] = area
    ctx["subtabs"] = group_subtabs(area)
    ctx["active_subtab"] = active_subtab
    ctx["group_content"] = content_html
    return _templates.get_template("console/groups/_group_shell.html").render(**ctx)


async def group_shell_html(request: Request, area: str) -> str:
    """Render the full group shell (default sub-tab inline) as an HTML string."""
    sub = default_subtab(area)
    content = await _subtab_content(request, area, sub)
    return render_group_shell(request, area, sub, content)


async def _subtab_content(request: Request, area: str, subtab: str) -> str:
    if area == "models-providers":
        from row_bot.web.views import models, providers
        if subtab == "providers":
            return providers.render_fragment(request)
        if subtab == "models":
            return models.render_fragment(request)
    if area == "tools":
        from row_bot.web.views import accounts, mcp, plugins, search, skills
        if subtab == "search":
            return search.render_fragment(request)
        if subtab == "skills":
            return skills.render_fragment(request)
        if subtab == "accounts":
            return accounts.render_fragment(request)
        if subtab == "mcp":
            return mcp.render_fragment(request)
        if subtab == "plugins":
            return plugins.render_fragment(request)
    if area == "knowledge-memory":
        from row_bot.web.views import documents, knowledge, tracker
        if subtab == "knowledge":
            return knowledge.render_fragment(request)
        if subtab == "documents":
            return documents.render_fragment(request)
        if subtab == "tracker":
            return tracker.render_fragment(request)
    if area == "system":
        from row_bot.web.views import preference, system, utilities
        if subtab == "system":
            return system.render_fragment(request)
        if subtab == "utilities":
            return utilities.render_fragment(request)
        if subtab == "preferences":
            return preference.render_fragment(request)
    # No other groups have unbuilt sub-tabs now.
    return _templates.get_template("console/_area_placeholder.html").render(
        **console_context(request, area=area)
    )


async def subtab_route(request: Request) -> HTMLResponse:
    """Swap a sub-tab fragment into #group-content."""
    area = request.path_params.get("area", "")
    subtab = request.path_params.get("subtab", "")
    known = {(a, s) for a, subs in GROUPS.items() for s, _ in subs}
    if (area, subtab) not in known:
        return HTMLResponse("Unknown sub-tab.", status_code=404)
    content = await _subtab_content(request, area, subtab)
    # Every sub-tab URL renders the full shell: the sub-tab wrapped in its group
    # shell (sub-tab bar + server-rendered active marker) inside the console shell.
    return shell_response(request, area=area, content_html=render_group_shell(request, area, subtab, content))
