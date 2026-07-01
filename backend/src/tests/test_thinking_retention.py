

def test_attach_thinking_to_message_preserves_nonempty_reasoning():
    from row_bot.ui.helpers import attach_thinking_to_message

    msg = {"role": "assistant", "content": "final answer"}

    result = attach_thinking_to_message(msg, "  reasoning tokens  ")

    assert result is msg
    assert msg["thinking"] == "reasoning tokens"


def test_attach_thinking_to_message_skips_empty_reasoning():
    from row_bot.ui.helpers import attach_thinking_to_message

    msg = {"role": "assistant", "content": "final answer"}

    attach_thinking_to_message(msg, "   ")

    assert "thinking" not in msg
