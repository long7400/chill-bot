from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_launcher_no_longer_mentions_webview_storage():
    launcher_src = (ROOT / "src" / "row_bot" / "launcher.py").read_text(encoding="utf-8")

    assert "ROW_BOT_WEBVIEW_STORAGE_PATH" not in launcher_src
    assert "pywebview" not in launcher_src
