import importlib
import json
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace


def _case_dir():
    path = Path(".tmp") / "pytest-embedding-provider-config" / f"case-{uuid.uuid4().hex}"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _reload_embedding_config(monkeypatch, data_dir):
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(data_dir))
    import row_bot.embedding_config as embedding_config

    return importlib.reload(embedding_config)


def test_embedding_config_defaults_and_index_metadata(monkeypatch):
    data_dir = _case_dir()
    embedding_config = _reload_embedding_config(monkeypatch, data_dir)

    cfg = embedding_config.get_embedding_config()
    assert cfg["provider"] == "local"
    assert cfg["local_model"] == "mxbai-large-v1"

    active = embedding_config.active_embedding_metadata(cfg)
    assert active["provider"] == "local"
    assert active["model"] == "mixedbread-ai/mxbai-embed-large-v1"
    assert active["dimension"] == 1024

    vector_dir = data_dir / "vector_store"
    assert not embedding_config.index_metadata_matches(vector_dir, active)

    embedding_config.write_index_metadata(vector_dir, active)
    assert embedding_config.index_metadata_matches(vector_dir, active)

    saved = embedding_config.save_embedding_config(
        {
            "provider": "cloud",
            "cloud_model": "openai:text-embedding-3-small",
            "dimension": 512,
            "batch_size": 999,
        }
    )
    assert saved["batch_size"] == 256
    assert embedding_config.active_embedding_metadata(saved)["dimension"] == 512
    assert not embedding_config.index_metadata_matches(vector_dir)


def test_embedding_config_recovers_from_invalid_values(monkeypatch):
    data_dir = _case_dir()
    embedding_config = _reload_embedding_config(monkeypatch, data_dir)
    embedding_config.CONFIG_PATH.write_text(
        json.dumps(
            {
                "provider": "unknown",
                "local_model": "missing",
                "cloud_model": "missing",
                "dimension": "0",
                "batch_size": "not-a-number",
            }
        ),
        encoding="utf-8",
    )

    cfg = embedding_config.get_embedding_config()

    assert cfg["provider"] == "local"
    assert cfg["local_model"] == "mxbai-large-v1"
    assert cfg["cloud_model"] == "openai:text-embedding-3-small"
    assert cfg["dimension"] is None
    assert cfg["batch_size"] == 32


def test_nomic_dependency_is_explicit():
    requirements = Path("requirements.txt").read_text(encoding="utf-8")

    import row_bot.embedding_config as embedding_config

    assert "sentence-transformers" in requirements
    assert "langchain-huggingface" in requirements
    assert "einops" in requirements
    assert embedding_config.LOCAL_MODELS["nomic-v1.5"]["required_packages"] == ["einops"]


def test_runtime_dependency_verifier_covers_embedding_stack():
    verifier = Path("scripts/verify_runtime_dependencies.py").read_text(encoding="utf-8")

    assert '"embeddings"' in verifier
    assert '"core"' in verifier
    assert '"providers"' in verifier
    assert '"channels"' in verifier
    assert '"tools"' in verifier
    assert '"voice"' in verifier
    assert '"youtube"' in verifier
    assert '"sentence_transformers"' in verifier
    assert '"langchain_huggingface"' in verifier
    assert '"httpx"' in verifier
    assert '"google.genai"' in verifier
    assert '"youtube_transcript_api"' in verifier

def test_startup_diagnostics_reports_required_embedding_packages(monkeypatch):
    import row_bot.startup_diagnostics as startup_diagnostics

    def _missing_transformers(name):
        if name == "transformers":
            return None
        return object()

    monkeypatch.setattr(startup_diagnostics.importlib.util, "find_spec", _missing_transformers)

    missing = startup_diagnostics.preflight_required_runtime_packages()

    assert missing == {"embeddings": ["transformers"]}


def test_local_embedding_preflight_reports_missing_base_packages(monkeypatch):
    import row_bot.embedding_providers as embedding_providers

    def _missing_base_package(name):
        if name == "sentence_transformers":
            return None
        return object()

    monkeypatch.setattr(embedding_providers.importlib.util, "find_spec", _missing_base_package)

    try:
        embedding_providers.ensure_embedding_runtime_available(
            {"provider": "local", "local_model": "mxbai-large-v1"}
        )
    except RuntimeError as exc:
        assert "sentence_transformers" in str(exc)
        assert "Active Python:" in str(exc)
    else:
        raise AssertionError("missing sentence_transformers should fail preflight")


def test_dimension_adapter_trims_query_and_document_vectors():
    from langchain_core.embeddings import Embeddings

    from row_bot.embedding_providers import _DimensionAdapter

    class FakeProvider(Embeddings):
        def embed_query(self, text):
            return [1.0, 2.0, 3.0]

        def embed_documents(self, texts):
            return [[1.0, 2.0, 3.0] for _ in texts]

    adapter = _DimensionAdapter(FakeProvider(), 2)

    assert isinstance(adapter, Embeddings)
    assert adapter.embed_query("hello") == [1.0, 2.0]
    assert adapter.embed_documents(["a", "b"]) == [[1.0, 2.0], [1.0, 2.0]]


def test_release_embedding_resources_skips_unavailable_mps(monkeypatch):
    import row_bot.embedding_providers as embedding_providers

    def _unexpected_empty_cache():
        raise AssertionError("MPS cache should not be touched when unavailable")

    fake_torch = SimpleNamespace(
        cuda=SimpleNamespace(is_available=lambda: False, empty_cache=lambda: None),
        backends=SimpleNamespace(mps=SimpleNamespace(is_available=lambda: False)),
        mps=SimpleNamespace(empty_cache=_unexpected_empty_cache),
    )
    monkeypatch.setitem(sys.modules, "torch", fake_torch)

    embedding_providers.release_embedding_resources("test")


def test_markdown_loader_uses_builtin_encoding_fallback():
    import row_bot.documents as documents

    path = _case_dir() / "notes.md"
    path.write_bytes("# Cafe notes\n\nSmart quote: \x93hello\x94".encode("latin-1"))

    loader = documents.DocumentLoader.supported_file_types[".md"](str(path))
    pages = loader.load()

    assert pages
    assert "Cafe notes" in pages[0].page_content
    assert "autodetect_encoding" not in Path("src/row_bot/documents.py").read_text(encoding="utf-8")


