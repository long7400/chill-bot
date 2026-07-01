"""Phase 6e Documents — embedding config + rebuild/upload/delete/clear-all. Heavy
ops run off-loop; upload guards path traversal (basename-only) and queues
extraction from a persistent staging copy. Cloud-model api_key renders as the env
NAME only. No secrets displayed.
"""

from __future__ import annotations

import asyncio
import pathlib
import re

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.views import documents as docs

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


class _FakeUpload:
    def __init__(self, filename, data):
        self.filename = filename
        self._data = data
        self._pos = 0

    async def read(self, size=-1):
        # Mirror Starlette UploadFile.read: -1/None → rest, else a bounded chunk.
        if size is None or size < 0:
            chunk, self._pos = self._data[self._pos:], len(self._data)
        else:
            chunk = self._data[self._pos:self._pos + size]
            self._pos += len(chunk)
        return chunk


@pytest.fixture(autouse=True)
def _stub_docs(monkeypatch):
    monkeypatch.setattr(docs.documents, "load_processed_files", lambda: {"a.pdf", "b.txt"})
    monkeypatch.setattr(docs.documents, "document_vector_status",
                        lambda: {"stale": False, "exists": True, "active_label": "x"})
    monkeypatch.setattr(docs.embedding_config, "get_embedding_config", lambda: {
        "provider": "local", "local_model": "qwen3-0.6b", "cloud_model": "openai:text-embedding-3-small",
        "dimension": None, "batch_size": 32, "auto_unload": True})
    monkeypatch.setattr(docs.embedding_config, "describe_active_embedding", lambda c=None: "Qwen (local)")
    monkeypatch.setattr(docs.embedding_config, "LOCAL_MODELS", {"qwen3-0.6b": {"label": "Qwen"}})
    monkeypatch.setattr(docs.embedding_config, "CLOUD_MODELS",
                        {"openai:text-embedding-3-small": {"label": "OpenAI small", "api_key": "OPENAI_API_KEY"}})
    monkeypatch.setattr(docs.document_extraction, "get_extraction_status", lambda: None)
    monkeypatch.setattr(docs.document_extraction, "get_queue_length", lambda: 0)
    yield


# ── Data + save ──────────────────────────────────────────────────────────────

def test_documents_data_maps_and_hides_cloud_secret():
    data = docs.documents_data()
    assert data["indexed_count"] == 2
    assert data["embedding_label"] == "Qwen (local)"
    # cloud env NAME is present, but no secret VALUE
    assert data["cloud_env_names"]["openai:text-embedding-3-small"] == "OPENAI_API_KEY"
    assert "sk-" not in str(data)


def test_save_embedding_persists_partial(monkeypatch):
    saved: dict = {}
    monkeypatch.setattr(docs.embedding_config, "save_embedding_config", lambda upd: saved.update(upd) or upd)
    monkeypatch.setattr(docs, "_clear_runtime_cache", lambda: None)
    result = docs.save_embedding({"provider": "cloud", "cloud_model": "openai:text-embedding-3-small",
                                   "batch_size": "64", "dimension": "", "auto_unload": "on"})
    assert result["ok"] is True
    assert saved["provider"] == "cloud" and saved["batch_size"] == 64 and saved["auto_unload"] is True
    assert "dimension" not in saved  # blank → omitted (model default)


# ── Heavy ops off-loop ───────────────────────────────────────────────────────

def test_rebuild_vectors_off_thread(monkeypatch):
    monkeypatch.setattr(docs.documents, "rebuild_vector_store_from_vault", lambda: 42)
    result = asyncio.run(docs.rebuild_vectors())
    assert result["ok"] is True and "42" in result["message"]


def test_rebuild_memory_vectors_off_thread(monkeypatch):
    called: list = []
    import row_bot.knowledge_graph as kg
    monkeypatch.setattr(kg, "rebuild_index", lambda: called.append(1))
    result = asyncio.run(docs.rebuild_memory_vectors())
    assert result["ok"] is True and called == [1]


def test_delete_document_basename_guard_and_pairs(monkeypatch):
    calls: list = []
    monkeypatch.setattr(docs.documents, "remove_document", lambda n: calls.append(("remove", n)) or True)
    import row_bot.knowledge_graph as kg
    monkeypatch.setattr(kg, "delete_entities_by_source", lambda src: calls.append(("kg", src)))
    result = asyncio.run(docs.delete_document("../../etc/passwd"))
    assert result["ok"] is True
    # basename-only: traversal stripped
    assert ("remove", "passwd") in calls
    assert ("kg", "document:passwd") in calls


def test_clear_all_pairs(monkeypatch):
    calls: list = []
    monkeypatch.setattr(docs.documents, "reset_vector_store", lambda: calls.append("reset"))
    import row_bot.knowledge_graph as kg
    monkeypatch.setattr(kg, "delete_entities_by_source_prefix", lambda p: calls.append(("kg", p)))
    assert asyncio.run(docs.clear_all())["ok"] is True
    assert "reset" in calls and ("kg", "document:") in calls


def test_upload_writes_staging_vectorizes_queues(monkeypatch, tmp_path):
    monkeypatch.setattr(docs, "get_row_bot_data_dir", lambda **k: tmp_path)
    monkeypatch.setattr(docs.documents, "load_and_vectorize_document", lambda *a: None)
    queued: list = []
    monkeypatch.setattr(docs.document_extraction, "queue_extraction", lambda path, name: queued.append((path, name)))
    result = asyncio.run(docs.upload([_FakeUpload("notes.txt", b"hello"),
                                       _FakeUpload("../evil.pdf", b"x")]))
    assert result["ok"] is True and "2 file" in result["message"]
    staged = {p.name for p in (tmp_path / "doc_staging").iterdir()}
    assert staged == {"notes.txt", "evil.pdf"}  # traversal stripped to basename
    assert len(queued) == 2
    assert all(name in ("notes.txt", "evil.pdf") for _, name in queued)


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    from row_bot.web import readiness
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps", lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def test_documents_subtab_renders(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/knowledge-memory/documents")
    body = asyncio.run(go()).text
    assert "Documents" in body and "Embedding engine" in body
    assert "a.pdf" in body and "b.txt" in body
    assert "OPENAI_API_KEY" in body  # env NAME shown
    assert "sk-" not in body


def test_save_embedding_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/knowledge-memory/documents/save-embedding", data={"provider": "local"})
    assert asyncio.run(go()).status_code == 403
