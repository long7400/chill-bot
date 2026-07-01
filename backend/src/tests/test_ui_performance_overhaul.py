from __future__ import annotations

from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def _read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")
















def test_shared_data_summary_api_exists() -> None:
    kg_src = _read("src/row_bot/knowledge_graph.py")
    mem_src = _read("src/row_bot/memory.py")
    assert "def list_entity_summaries" in kg_src
    assert "substr(description, 1, ?)" in kg_src
    assert "def list_memory_summaries" in mem_src


def test_ui_performance_harness_profiles_real_transcripts() -> None:
    harness_src = _read("scripts/ui_performance_harness.py")

    assert "--profile-transcript" in harness_src
    assert "--profile-blank-thread" in harness_src
    assert "load_thread_messages(thread_id)" in harness_src
    assert "choose_transcript_window" in harness_src
    assert '"transcript_load_ms": 1000' in harness_src
    assert '"transcript_initial_rows": 60' in harness_src
