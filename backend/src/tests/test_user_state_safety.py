from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest


def test_pytest_blocks_live_row_bot_user_state_writes():
    live_file = Path.home() / ".row-bot" / "pytest-live-write-guard.json"

    with pytest.raises(AssertionError, match="live app user state"):
        live_file.write_text("{}", encoding="utf-8")

    with pytest.raises(AssertionError, match="live app user state"):
        sqlite3.connect(Path.home() / ".row-bot" / "threads.db")
