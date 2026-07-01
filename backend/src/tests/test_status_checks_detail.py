"""Detail-formatting coverage for retained status checks (recovered when the
buddy-UI test file was deleted in Phase 8b). These assert the human-readable
``detail`` strings + registry uniqueness of live ``status_checks`` functions —
coverage that is not duplicated elsewhere.

The engine buddy state machine is covered by ``tests/test_buddy_core.py``; the
orphaned ``status_bar.py`` source contracts are dropped with Phase 9.
"""

from __future__ import annotations

import json
import types


def test_document_status_uses_processed_file_count(monkeypatch, tmp_path):
    import row_bot.documents as documents
    from row_bot.ui.status_checks import check_document_store

    processed_path = tmp_path / "processed_files.json"
    vector_dir = tmp_path / "vector_store"
    vector_dir.mkdir()
    processed_path.write_text(json.dumps(["alpha.pdf", "beta.md", "gamma.txt"]), encoding="utf-8")

    monkeypatch.setattr(documents, "PROCESSED_FILES_PATH", processed_path)
    monkeypatch.setattr(documents, "VECTOR_STORE_DIR", vector_dir)
    monkeypatch.setattr(documents, "document_vector_status", lambda: {"exists": True, "stale": False})

    result = check_document_store()

    assert result.name == "Documents"
    assert result.status == "ok"
    assert result.detail == "3 docs indexed"
    assert result.settings_tab == "Documents"


def test_workflow_status_reports_running_and_pending(monkeypatch, tmp_path):
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path))
    import row_bot.tasks as tasks
    from row_bot.ui.status_checks import check_task_scheduler

    monkeypatch.setattr(tasks, "_scheduler", types.SimpleNamespace(get_jobs=lambda: [object(), object()]))
    monkeypatch.setattr(tasks, "get_running_tasks", lambda: {"thread-1": {}, "thread-2": {}})
    monkeypatch.setattr(tasks, "get_pending_approvals", lambda: [{"id": "a1"}])

    result = check_task_scheduler()

    assert result.name == "Workflows"
    assert result.status == "warn"
    assert "2 scheduled" in result.detail
    assert "2 running" in result.detail
    assert "1 approval waiting" in result.detail


def test_home_status_has_single_faiss_check():
    from row_bot.ui.status_checks import ALL_CHECKS, run_all_checks

    faiss_check_count = sum(1 for fn in ALL_CHECKS if fn.__name__ == "check_faiss_index")
    assert faiss_check_count == 1

    results = run_all_checks()
    names = [result.name for result in results]
    assert names.count("FAISS Index") == 1
    assert names.count("Disk") == 1
    assert names.count("Threads DB") == 1
