"""Phase 4 design-token guards — keep the console's last off-palette surface
(the knowledge graph) and the dark-focus registers mechanically hex-free and
wired. Source-level so no render context is needed: the categorical node
palette flows through {{ ... | tojson }} and never appears as a literal.
"""

from __future__ import annotations

import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
TEMPLATES = REPO / "templates" / "console"
KNOW = TEMPLATES / "groups" / "knowledge.html"
DIAG = TEMPLATES / "_diagnosis.html"
LIVE = TEMPLATES / "workflows" / "_live.html"
CSS = REPO / "static" / "css" / "tokens.css"

_HEX = re.compile(r"#[0-9A-Fa-f]{3,8}\b")
_GRAPH_EMOJI = ["💬", "📄", "🌐", "✏️", "🌙", "⊞"]


def test_knowledge_template_has_no_literal_hex():
    """Acceptance gate: zero off-palette inline hexes in templates/console/**."""
    src = KNOW.read_text()
    assert not _HEX.search(src), "knowledge.html must not contain literal hex colors"


def test_knowledge_template_dropped_offpalette_emoji():
    src = KNOW.read_text()
    for glyph in _GRAPH_EMOJI:
        assert glyph not in src, f"emoji button remains in knowledge.html: {glyph!r}"


def test_knowledge_graph_loaderror_hides_skeleton_without_G():
    """The vis onerror fires before start() runs (G is undefined there), so it
    must hide the skeleton inline — calling G.setLoading would throw and leave
    the skeleton spinning with no error message."""
    src = KNOW.read_text()
    start = src.index("s.onerror")
    end = src.index("document.head.appendChild(s);", start)
    onerror = src[start:end]
    assert "G.setLoading" not in onerror
    assert 'getElementById("graph-skel")' in onerror


def test_diagnosis_modal_focus_register():
    """Dark-focus register: labelled dialog + focus-in + Tab trap + restore."""
    src = DIAG.read_text()
    assert 'aria-labelledby="diag-title"' in src
    assert 'id="diag-title"' in src
    assert "data-autofocus" in src            # close button receives focus on open
    assert 'x-ref="dialog"' in src
    assert "@keydown.tab.window" in src       # Tab trap
    assert "lastFocus" in src                 # trigger focus restored on close


def test_live_fragment_no_inline_styles_and_preserves_focus():
    """Dark-focus register: poll self-swap preserves focus; chrome is class-based."""
    src = LIVE.read_text()
    assert "style=" not in src
    assert "rb-check__actions" in src
    assert "__wfLiveFocusWired" in src              # focus-restore wired once
    assert "elt.id !== 'wf-live'" in src            # only the poll swap is intercepted
    assert 'id="wf-approve-' in src                 # stable button ids for restore


def test_live_fragment_poll_contract_intact():
    """Phase-4 focus work must not alter the polling contract."""
    src = LIVE.read_text()
    assert 'id="wf-live"' in src
    assert "every 10s" in src
    assert 'hx-swap="outerHTML"' in src


def test_tokens_css_phase6_a11y_contracts():
    """Phase 6 a11y hardening — mechanical guarantees in the token file:
    skip-to-content link styles, drawer background scroll-lock, and WCAG 2.5.8
    target-size floors (health pill + icon button). Source-level: the rules are
    data, so no render context is needed."""
    css = CSS.read_text()
    # Skip-to-content link (WCAG 2.4.1 bypass blocks).
    assert ".rb-skip-link" in css
    assert ".rb-skip-link:focus-visible" in css
    # Drawer background scroll-lock (Phase 5 follow-up landed in Phase 6).
    assert "body.rb-drawer-open .rb-content { overflow: hidden; }" in css
    # WCAG 2.5.8 target-size floors: the health pill was 2px vertical (~20.8px);
    # it is now 4px (~24.8px). The icon button gained an explicit min-size.
    hp = css[css.index(".rb-health-pill {"):]
    assert "padding: 4px" in hp[:hp.index("}")]
    icon = css[css.index(".rb-btn--icon"):]
    assert "min-height: 24px" in icon[:icon.index("}")]
