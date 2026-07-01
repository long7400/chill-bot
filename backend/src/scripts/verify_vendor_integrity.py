#!/usr/bin/env python3
"""Verify vendored-JS integrity for the HTMX console (red-team S5/C7).

Computes the SHA-384 base64 (SRI) hash of each pinned file under
``static/vendor/`` and compares it to the value recorded in the
``static/vendor/INTEGRITY.md`` table. Exits 0 when every pinned file is present
and its hash matches; nonzero on drift or a missing/unpinned file.

Usage::

    python scripts/verify_vendor_integrity.py            # check
    python scripts/verify_vendor_integrity.py --update   # rewrite the table

Run from the repository root. No third-party dependencies (stdlib only).

The INTEGRITY.md table is parsed by splitting rows on ``|`` and matching the
asset name in the first column, so column spacing in the markdown does not
matter. The hash lives in the last data column (``sha384-…`` or ``<fill>``).
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
INTEGRITY_MD = REPO_ROOT / "static" / "vendor" / "INTEGRITY.md"

# Pin set — asset name + local path. The version/URL live in the markdown table.
PINS = [
    {"asset": "htmx", "path": "static/vendor/htmx.min.js"},
    {"asset": "alpine", "path": "static/vendor/alpine.min.js"},
]


def sri_hash(path: Path) -> str:
    """Return the base64 SHA-384 digest of *path* (no ``sha384-`` prefix)."""
    digest = hashlib.sha384(path.read_bytes()).digest()
    return base64.b64encode(digest).decode("ascii")


def _read_table() -> dict[str, list[str]]:
    """Return ``{asset: [raw cells]}`` for each pin row in INTEGRITY.md.

    Cells are the raw (un-stripped) strings between ``|`` separators, so the
    caller can rewrite a row preserving the original spacing.
    """
    rows: dict[str, list[str]] = {}
    for line in INTEGRITY_MD.read_text(encoding="utf-8").splitlines():
        if not line.startswith("|") or set(line.strip()) <= {"|", "-", " "}:
            continue
        cells = line.split("|")
        if len(cells) < 6:
            continue
        asset = cells[1].strip()
        if any(asset == p["asset"] for p in PINS):
            rows[asset] = cells
    return rows


def _hash_cell_value(cells: list[str]) -> str | None:
    """Extract the recorded hash (without ``sha384-`` / backticks) or None."""
    raw = cells[-2].strip().strip("`")
    return None if raw in ("", "<fill>") or not raw.startswith("sha384-") else raw[len("sha384-"):]


def check() -> int:
    """Verify each pin; return a process exit code."""
    rows = _read_table()
    failures = 0
    for pin in PINS:
        asset, path = pin["asset"], REPO_ROOT / pin["path"]
        if not path.exists():
            print(f"MISSING  {asset}: {pin['path']} (run the vendor step)")
            failures += 1
            continue
        actual = sri_hash(path)
        cells = rows.get(asset)
        wanted = _hash_cell_value(cells) if cells else None
        if wanted is None:
            print(f"UNPINNED {asset}: file present but INTEGRITY.md hash is <fill>/absent")
            print(f"         actual sha384-{actual}")
            failures += 1
        elif actual == wanted:
            print(f"OK       {asset}: sha384-{actual[:24]}… matches pin")
        else:
            print(f"DRIFT    {asset}: expected sha384-{wanted[:24]}…, actual sha384-{actual[:24]}…")
            failures += 1
    if failures:
        print(f"\n{failures} pin(s) failed — re-vendor or update INTEGRITY.md.")
        return 1
    print("\nAll vendored-JS pins verified.")
    return 0


def update() -> int:
    """Rewrite the recorded hashes in INTEGRITY.md from the vendored files."""
    lines = INTEGRITY_MD.read_text(encoding="utf-8").splitlines()
    changed = 0
    for i, line in enumerate(lines):
        if not line.startswith("|") or set(line.strip()) <= {"|", "-", " "}:
            continue
        cells = line.split("|")
        if len(cells) < 6:
            continue
        asset = cells[1].strip()
        if not any(asset == p["asset"] for p in PINS):
            continue
        path = REPO_ROOT / next(p["path"] for p in PINS if p["asset"] == asset)
        if not path.exists():
            print(f"SKIP {asset}: {path} missing (vendor it first)")
            continue
        digest = f"sha384-{sri_hash(path)}"
        new_cell = f" `{digest}` "
        if cells[-2] != new_cell:
            cells[-2] = new_cell
            lines[i] = "|".join(cells)
            changed += 1
            print(f"updated {asset}: {digest}")
    if changed:
        INTEGRITY_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"\nWrote {changed} hash(es) to {INTEGRITY_MD.relative_to(REPO_ROOT)}.")
    else:
        print("No changes needed (hashes already current).")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify vendored-JS SRI hashes.")
    parser.add_argument("--update", action="store_true",
                        help="rewrite INTEGRITY.md hashes from the vendored files")
    args = parser.parse_args()
    return update() if args.update else check()


if __name__ == "__main__":
    sys.exit(main())
