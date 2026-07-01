#!/usr/bin/env python3
"""API migration inventory guard (RT15).

Verifies ``docs/api-migration-inventory.md`` covers every HTMX route registered
in source, derived mechanically (no hardcoded counts). Fails when a route is
missing from the doc, present in the doc but not in source, duplicated, or when
the totals disagree.

Source of truth (all registered routes):
  * console registrations: ``_add_route(app, "/...", handler, ["METHOD"])``
    in ``src/row_bot/web/console.py``
  * app.py IPC routes:      ``app.add_route("/...", handler, methods=["METHOD"])``
    in ``src/row_bot/app.py`` (launcher/webhook/client-error; ungated by design)
  * sms webhook:            ``_server_app.add_route("/sms", ..., methods=["POST"])``
    in ``src/row_bot/channels/sms.py``

The doc table format is fixed: the first cell is the path, the second is the
HTTP method, e.g. ``| /area/workflows/save | POST | ... |``.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONSOLE = ROOT / "src/row_bot/web/console.py"
APP = ROOT / "src/row_bot/app.py"
SMS = ROOT / "src/row_bot/channels/sms.py"
DOC = ROOT / "docs/api-migration-inventory.md"

# Registration calls only (the `def _add_route(...)` signature has no string
# literal after `app,`, so it never matches).
CONSOLE_RE = re.compile(r'_add_route\(app,\s*"([^"]+)",\s*[^,]+,\s*\["(GET|POST)"\]')
APP_RE = re.compile(r'\.add_route\("(/[^"]+)",\s*[^,]+,\s*methods=\["(GET|POST)"\]')
SMS_RE = re.compile(r'add_route\("(/sms)",\s*[^,]+,\s*methods=\["(GET|POST)"\]')
# NOTE: all three regexes accept GET|POST only — every console route today is
# HTMX GET/POST. If a PUT/PATCH/DELETE route is ever registered directly, widen
# these alternations or it will silently slip past coverage.

# Doc table data row: leading cell = path (optionally backtick-wrapped for
# readability), next cell = the HTMX method (GET/POST).
DOC_ROW_RE = re.compile(r"^\|\s+`?(/[^|`]*?)`?\s+\|\s+(GET|POST)\s+\|")


def source_routes() -> list[tuple[str, str, str]]:
    """Return (path, method, origin) for every registered route in source."""
    pairs: list[tuple[str, str, str]] = []
    for line in CONSOLE.read_text().splitlines():
        if line.lstrip().startswith("def "):
            continue
        m = CONSOLE_RE.search(line)
        if m:
            pairs.append((m.group(1), m.group(2), "console"))
    for line in APP.read_text().splitlines():
        m = APP_RE.search(line)
        if m:
            pairs.append((m.group(1), m.group(2), "app.py"))
    for line in SMS.read_text().splitlines():
        m = SMS_RE.search(line)
        if m:
            pairs.append((m.group(1), m.group(2), "sms"))
    return pairs


def doc_routes() -> list[tuple[str, str]]:
    """Return (path, method) for every data row in the inventory doc."""
    if not DOC.exists():
        return []
    pairs: list[tuple[str, str]] = []
    for line in DOC.read_text().splitlines():
        m = DOC_ROW_RE.match(line)
        if m:
            pairs.append((m.group(1).strip(), m.group(2)))
    return pairs


def _pytest_baseline() -> str:
    """Best-effort collected-test count for reference (RT15). Non-fatal."""
    try:
        out = subprocess.run(
            [sys.executable, "-m", "pytest", "--collect-only", "-q"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return "unavailable"
    m = re.search(r"(\d+) tests collected", out.stdout)
    return m.group(1) if m else "unknown"


def main() -> int:
    src = source_routes()
    src_keys = [(p, meth) for p, meth, _ in src]
    src_set = set(src_keys)

    doc = doc_routes()
    doc_set = set(doc)

    by_origin: dict[str, int] = {}
    for _, _, origin in src:
        by_origin[origin] = by_origin.get(origin, 0) + 1

    errors: list[str] = []

    # Source-internal duplicates would mean a registration landed twice.
    if len(src_keys) != len(src_set):
        dupes = {k for k in src_keys if src_keys.count(k) > 1}
        errors.append(f"source has duplicate (path,method): {sorted(dupes)}")

    if len(src) != len(doc):
        errors.append(f"count mismatch: source={len(src)} doc={len(doc)}")

    missing = src_set - doc_set
    extra = doc_set - src_set
    if missing:
        errors.append(f"{len(missing)} source route(s) missing from doc: {sorted(missing)}")
    if extra:
        errors.append(f"{len(extra)} doc route(s) absent from source: {sorted(extra)}")

    if len(doc) != len(doc_set):
        dupes = {k for k in doc if doc.count(k) > 1}
        errors.append(f"doc has duplicate (path,method): {sorted(dupes)}")

    print(f"source routes : {len(src)}  by origin {by_origin}")
    print(f"doc rows      : {len(doc)} (unique {len(doc_set)})")
    print(f"pytest baseline (reference only): {_pytest_baseline()}")

    if errors:
        print("\nFAIL:")
        for err in errors:
            print(f"  - {err}")
        return 1

    print("\nOK: inventory covers every source route (count + set + no-dupes).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
