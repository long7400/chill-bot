"""The 7-area left-rail definition + area content route (Phase 3).

Each area URL renders a full console page; htmx boosts the rail links so a click
swaps the body client-side, while reload / direct nav render the whole shell.
The rail's active marker is server-rendered in the full page (no client-side
state to drift).
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import HTMLResponse

from row_bot.web.console import _templates, console_context, shell_response

# Slug → label. Slug is the URL segment; label is the rail display text.
# Order is the rail order. (red-team A5: Workflows is NEW, not a ported tab.)
AREAS: list[tuple[str, str]] = [
    ("overview", "Overview"),
    ("models-providers", "Models & Providers"),
    ("channels", "Channels"),
    ("tools", "Tools & Integrations"),
    ("knowledge-memory", "Knowledge & Memory"),
    ("workflows", "Workflows"),
    ("system", "System"),
]

# Numeric accesskey per area (Phase 3c): 1-7 in rail order. Numbers avoid the
# OS/AT letter-shortcut collisions the plan flagged (Ctrl+Opt+N on macOS,
# Alt+N on Windows). One source for the rail hint + any future shortcut map.
AREA_ACCESSKEYS: dict[str, str] = {slug: str(i + 1) for i, (slug, _) in enumerate(AREAS)}

_AREA_TITLES = dict(AREAS)


def area_title(slug: str) -> str:
    return _AREA_TITLES.get(slug, slug.replace("-", " ").title())


def is_known_area(slug: str) -> bool:
    return slug in _AREA_TITLES


# Rail presentation grouping (Phase 3a): 5 top-level entries — 3 flat links +
# 2 nested groups — over the UNCHANGED 7-area AREAS. AREAS stays the routing-
# canonical source (area routing + status ribbon); this only changes how the
# rail visualizes the same slugs, so every area stays reachable and the rail
# label / active-marker logic is unchanged.
RAIL_GROUPS: list[dict] = [
    {"slug": "overview"},
    {"label": "Connections", "slugs": ["models-providers", "channels"]},
    {"label": "Agent Capabilities", "slugs": ["tools", "knowledge-memory"]},
    {"slug": "workflows"},
    {"slug": "system"},
]


def rail_groups() -> list[dict]:
    """Rail entries with labels resolved from AREAS.

    Flat entries: ``{"slug", "label"}``. Grouped entries: ``{"label", "links"}``
    where ``links`` is a list of ``(slug, label)`` tuples. Labels come from
    ``area_title`` so they never drift from AREAS. The key is ``links`` (not
    ``items``) because Jinja resolves ``entry.items`` to the dict method first.
    """
    resolved: list[dict] = []
    for entry in RAIL_GROUPS:
        if "slug" in entry:
            slug = entry["slug"]
            resolved.append({"slug": slug, "label": area_title(slug)})
        else:
            resolved.append(
                {"label": entry["label"], "links": [(s, area_title(s)) for s in entry["slugs"]]}
            )
    return resolved


async def area_fragment(request: Request) -> HTMLResponse:
    """Render the area's content as a full console page (shell + #content).

    Starlette passes path params via ``request.path_params`` (not as kwargs).
    Overview renders the readiness board; other areas are placeholders until
    their real surfaces land.
    """
    name = request.path_params.get("name", "")

    if name == "overview":
        from row_bot.web.overview import overview_context
        ctx = await overview_context(request)
        body = _templates.get_template("console/overview.html").render(**ctx)
    else:
        from row_bot.web import groups

        if not is_known_area(name):
            return HTMLResponse("Unknown area.", status_code=404)
        ctx = console_context(request, area=name)
        if name == "channels":
            from row_bot.web.views import channels
            body = channels.render_fragment(request)
        elif name == "workflows":
            from row_bot.web.views import workflows
            body = workflows.render_fragment(request)
        elif groups.is_group(name):
            body = await groups.group_shell_html(request, name)
        else:
            body = _templates.get_template("console/_area_placeholder.html").render(**ctx)

    # Every area URL renders the full shell — reload / direct nav / boosted nav
    # all get <head>/CSS + the rail + #content. The rail's active marker is
    # server-rendered, so no out-of-band swap is needed.
    return shell_response(request, area=name, content_html=body)
