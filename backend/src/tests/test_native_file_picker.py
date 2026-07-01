import asyncio
from pathlib import Path

from row_bot.ui import helpers


def test_browse_file_uses_server_side_fallback(monkeypatch):
    selected = r"C:\Users\tester\Downloads\client_secret.json"

    def fake_native(title, initial_dir, filetypes):
        assert title == "Select credentials.json"
        assert initial_dir == r"C:\Users\tester\Downloads"
        assert filetypes == [("JSON files", "*.json")]
        return selected

    monkeypatch.setattr(helpers, "_pick_file_native", fake_native)

    result = asyncio.run(
        helpers.browse_file(
            "Select credentials.json",
            r"C:\Users\tester\Downloads",
            [("JSON files", "*.json")],
        )
    )

    assert result == selected


def test_browse_folder_uses_server_side_fallback(monkeypatch):
    selected = r"C:\Users\tester\RowBotData"

    def fake_native(title, initial_dir):
        assert title == "Select folder"
        assert initial_dir == r"C:\Users\tester"
        return selected

    monkeypatch.setattr(helpers, "_pick_folder_native", fake_native)

    result = asyncio.run(helpers.browse_folder("Select folder", r"C:\Users\tester"))

    assert result == selected


