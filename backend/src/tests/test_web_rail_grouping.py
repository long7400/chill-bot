"""Phase 3a rail 7→5 regroup — the rail renders 5 top-level entries (3 flat
links + 2 nested groups: Connections, Agent Capabilities) over the UNCHANGED
7-area AREAS. Every area slug stays a reachable link with its AREAS label;
AREAS (routing-canonical) is untouched. Covers rail_groups() structure + the
rendered rail (group labels, nested indentation, all slugs reachable, active
marker).
"""

from __future__ import annotations

import asyncio
import html
import re

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import readiness, register
from row_bot.web.areas import AREAS, AREA_ACCESSKEYS, area_title, rail_groups


@pytest.fixture(autouse=True)
def _stub_readiness(monkeypatch):
    # GET / renders the Overview board; stub it so the rail test stays fast.
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(
        readiness, "next_steps",
        lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []},
    )


@pytest.fixture
def console_app():
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def _rail_slugs() -> list[str]:
    """Every slug the grouped rail exposes (flattened)."""
    out: list[str] = []
    for entry in rail_groups():
        if "slug" in entry:
            out.append(entry["slug"])
        else:
            out.extend(slug for slug, _ in entry["links"])
    return out


# ── rail_groups() structure ────────────────────────────────────────────────

def test_rail_groups_has_five_top_level_entries():
    assert len(rail_groups()) == 5


def test_rail_groups_keeps_every_area_slug_reachable():
    # The regroup is visual only — no routing slug may disappear.
    exposed = set(_rail_slugs())
    for slug, _ in AREAS:
        assert slug in exposed, f"area {slug!r} dropped from the grouped rail"


def test_rail_groups_flat_and_grouped_shape():
    groups = rail_groups()
    flat = [e for e in groups if "slug" in e]
    nested = [e for e in groups if "slug" not in e]
    # 3 flat top-level links (Overview, Workflows, System).
    assert [e["slug"] for e in flat] == ["overview", "workflows", "system"]
    # 2 nested groups, in order.
    assert [e["label"] for e in nested] == ["Connections", "Agent Capabilities"]
    connections = nested[0]["links"]
    capabilities = nested[1]["links"]
    assert [s for s, _ in connections] == ["models-providers", "channels"]
    assert [s for s, _ in capabilities] == ["tools", "knowledge-memory"]


def test_rail_groups_labels_resolve_from_areas():
    # Labels never drift from AREAS (area_title is the single resolver).
    for entry in rail_groups():
        if "slug" in entry:
            assert entry["label"] == area_title(entry["slug"])
        else:
            for slug, label in entry["links"]:
                assert label == area_title(slug)


# ── rendered rail ──────────────────────────────────────────────────────────

def _body(app, path="/"):
    async def go():
        async with _client(app) as c:
            return await c.get(path)
    return asyncio.run(go()).text


def test_rail_renders_group_labels_and_nested_links(console_app):
    body = _body(console_app)
    assert "Connections" in body
    assert "Agent Capabilities" in body
    # The 4 nested area links carry the nested indent class.
    assert body.count("rb-rail__link--nested") >= 4


def test_rail_nested_links_render_as_real_anchors(console_app):
    # Binding guard: the nested class must attach to an actual <a href> for each
    # grouped slug, not merely appear as a loose class string somewhere in the
    # body. A stale/CSS-inlined page would fail the per-slug anchor check.
    body = _body(console_app)
    for slug in ("models-providers", "channels", "tools", "knowledge-memory"):
        pat = (
            r'<a class="rb-rail__link rb-rail__link--nested"'
            r'[^>]*href="/area/' + slug + r'"'
        )
        assert re.search(pat, body) is not None, \
            f"nested slug {slug!r} not rendered as a real rb-rail__link--nested anchor"


def test_rail_every_area_label_and_href_present(console_app):
    body = _body(console_app)
    # Jinja autoescapes '&' in labels (e.g. "Models &amp; Providers"); compare
    # against the unescaped body so the AREAS label matches its source form.
    rendered = html.unescape(body)
    for slug, title in AREAS:
        assert title in rendered, f"rail missing label {title!r}"
        assert f'href="/area/{slug}"' in body, f"rail missing /area/{slug} link"


def test_rail_active_marker_on_overview(console_app):
    body = _body(console_app, "/")
    # Overview is the active area on GET / — server-rendered marker.
    assert 'href="/area/overview"' in body
    assert "rb-rail__link--active" in body
    assert 'aria-current="page"' in body


# ── accesskey jump shortcuts (Phase 3c) ─────────────────────────────────────

def test_area_accesskeys_are_numeric_one_to_seven_in_rail_order():
    # Numeric keys avoid the OS/AT letter-shortcut collisions the plan flagged.
    assert list(AREA_ACCESSKEYS.values()) == ["1", "2", "3", "4", "5", "6", "7"]
    assert AREA_ACCESSKEYS["overview"] == "1"
    assert AREA_ACCESSKEYS["models-providers"] == "2"
    assert AREA_ACCESSKEYS["system"] == "7"


def test_rail_renders_accesskey_attrs_and_hints(console_app):
    body = _body(console_app)
    # Every area link carries its numeric accesskey + a discoverable hint span.
    for slug, _ in AREAS:
        key = AREA_ACCESSKEYS[slug]
        assert f'accesskey="{key}"' in body, f"rail missing accesskey={key!r} for {slug!r}"
    # One hint glyph per area link (3 flat + 4 nested = 7).
    assert body.count("rb-rail__key") >= 7


def test_dirty_indicator_listener_ships_in_shell(console_app):
    # The dirty marker is client-side JS; this asserts the listener is present
    # in the rendered shell. Its toggle behavior is a browser check (mirrors the
    # hx-preserve persistence checks noted as manual elsewhere).
    body = _body(console_app)
    assert "data-dirty" in body
    assert "markDirty" in body
