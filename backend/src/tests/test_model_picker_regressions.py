from pathlib import Path

import row_bot.providers.config as provider_config
from row_bot.providers.custom import custom_provider_id, save_custom_endpoint


ROOT = Path(__file__).resolve().parents[1]


def test_agent_tool_error_uses_active_thread_override(tmp_path, monkeypatch):
    data_dir = tmp_path / ".row-bot"
    data_dir.mkdir()
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(data_dir))

    import row_bot.agent as agent

    token = agent._model_override_var.set("model:ollama:vendor/non-tool-chat:14b")
    try:
        message = agent._friendly_api_error("This model does not support tools")
    finally:
        agent._model_override_var.reset(token)

    assert "vendor/non-tool-chat:14b" in message
    assert "model:codex:gpt-5.5" not in message


def test_model_picker_labels_use_clean_text_without_mojibake(monkeypatch):
    from row_bot.providers.selection import (
        format_model_choice_label,
        list_model_choice_options,
        model_ref,
    )
    import row_bot.providers.selection as selection

    cfg = {
        "quick_choices": [{
            "id": model_ref("openai", "gpt-4o"),
            "kind": "model",
            "provider_id": "openai",
            "model_id": "gpt-4o",
            "display_name": "GPT-4o",
            "visibility": ["chat"],
            "active": True,
            "inactive_reason": "",
            "capabilities_snapshot": {
                "tasks": ["chat"],
                "input_modalities": ["text"],
                "output_modalities": ["text"],
            },
        }],
    }

    monkeypatch.setattr(selection, "load_provider_config", lambda: cfg)
    labels = [
        format_model_choice_label("openai", "gpt-4o"),
        *[str(option["label"]) for option in list_model_choice_options("chat")],
    ]

    for label in labels:
        assert "GPT" in label or "gpt" in label
        assert not any(sentinel in label for sentinel in ("Ã", "Â", "â", "ð", "�"))
        assert " - " in label


def test_non_tool_custom_endpoint_is_blocked_for_agent_mode(tmp_path, monkeypatch):
    monkeypatch.setattr(provider_config, "CONFIG_PATH", tmp_path / "providers.json")
    save_custom_endpoint({
        "id": "lm-studio",
        "name": "LM Studio",
        "profile": "lmstudio",
        "base_url": "http://127.0.0.1:1234/v1",
        "execution_location": "local",
        "auth_required": False,
    })

    import row_bot.models as models
    import row_bot.providers.readiness as readiness

    provider_id = custom_provider_id("lm-studio")
    model_ref = f"model:{custom_provider_id('lm-studio')}:qwen/qwen3.5-9b"
    monkeypatch.setattr(readiness, "provider_status", lambda provider_id: {"configured": True})
    monkeypatch.setattr(models, "get_context_policy", lambda value: models.ContextPolicy(
        model_ref=model_ref,
        provider_id=provider_id,
        runtime_model="qwen/qwen3.5-9b",
        native_max=65_536,
        user_cap=65_536,
        effective_context=65_536,
        policy_kind="local",
        cap_source="provider_metadata",
        request_application="trim_only",
    ))

    result = readiness.evaluate_agent_readiness(model_ref)

    assert result.ready is False
    assert "structured tool calling" in "; ".join(result.errors)


def test_agent_runtime_no_longer_uses_plain_chat_fallback():
    source = (ROOT / "src" / "row_bot" / "agent.py").read_text(encoding="utf-8")

    assert "get_plain_chat_system_prompt" not in source
    assert "plain_custom" not in source
    assert "_pre_model_trim_plain_chat" not in source












