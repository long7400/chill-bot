from __future__ import annotations


def test_registry_consumes_alias_once_and_clears_primary_lookup():
    from row_bot.channels.task_approval import TaskApprovalRegistry

    registry = TaskApprovalRegistry()
    registry.register(
        "slack",
        "1700000000.123",
        resume_token="resume-1",
        task_name="Daily report",
        aliases=["D123"],
    )

    pending = registry.consume("slack", "D123")

    assert pending is not None
    assert pending.resume_token == "resume-1"
    assert pending.task_name == "Daily report"
    assert registry.consume("slack", "D123") is None
    assert registry.consume("slack", "1700000000.123") is None


def test_registry_cleanup_can_be_scoped_to_one_channel():
    from row_bot.channels.task_approval import TaskApprovalRegistry

    registry = TaskApprovalRegistry(time_fn=lambda: 10_000.0)
    registry.register(
        "telegram",
        42,
        resume_token="resume-telegram",
        task_name="Telegram task",
        created_at=0.0,
    )
    registry.register(
        "slack",
        "1700000000.123",
        resume_token="resume-slack",
        task_name="Slack task",
        aliases=["D123"],
        created_at=0.0,
    )

    removed = registry.cleanup_older_than(3600, channel="telegram")

    assert removed == 1
    assert registry.get("telegram", 42) is None
    assert registry.get("slack", "D123") is not None


def test_registry_reassigning_alias_keeps_new_primary_alias_live():
    from row_bot.channels.task_approval import TaskApprovalRegistry

    registry = TaskApprovalRegistry()
    registry.register(
        "slack",
        "1700000000.123",
        resume_token="resume-old",
        task_name="Old approval",
        aliases=["D123"],
    )
    registry.register(
        "slack",
        "1700000001.456",
        resume_token="resume-new",
        task_name="New approval",
        aliases=["D123"],
    )

    assert registry.consume("slack", "1700000000.123") is not None

    pending = registry.consume("slack", "D123")
    assert pending is not None
    assert pending.resume_token == "resume-new"


def test_slack_durable_ref_updates_message_after_registry_loss(monkeypatch):
    from row_bot.channels import slack
    from row_bot.channels import task_approval as task_approval_helpers

    monkeypatch.setattr(
        task_approval_helpers,
        "_registry",
        task_approval_helpers.TaskApprovalRegistry(),
    )
    monkeypatch.setattr(
        slack,
        "_send_and_capture_channel",
        lambda _target, _text, blocks=None: ("D123", "1700000000.123"),
    )
    updates: list[tuple[str, str, str]] = []
    fallbacks: list[tuple[str, str]] = []
    monkeypatch.setattr(
        slack,
        "_update_message_blocks",
        lambda channel, ts, text: updates.append((channel, ts, text)),
    )
    monkeypatch.setattr(
        slack,
        "send_outbound",
        lambda channel, text: fallbacks.append((channel, text)),
    )

    channel = slack.SlackChannel()
    message_ref = channel.send_approval_request(
        "U123",
        {},
        {
            "task_name": "Daily report",
            "message": "Ship it?",
            "resume_token": "resume-1",
        },
    )
    monkeypatch.setattr(
        task_approval_helpers,
        "_registry",
        task_approval_helpers.TaskApprovalRegistry(),
    )

    channel.update_approval_message(message_ref or "", "approved", source="web")

    assert [(channel, ts) for channel, ts, _text in updates] == [
        ("D123", "1700000000.123"),
    ]
    assert "Approved" in updates[0][2]
    assert "Task" in updates[0][2]
    assert "(via web)" in updates[0][2]
    assert fallbacks == []


def test_telegram_cleanup_scopes_task_approval_gc_to_telegram(monkeypatch):
    from row_bot.channels import telegram
    from row_bot.channels import task_approval as task_approval_helpers

    registry = task_approval_helpers.TaskApprovalRegistry(time_fn=lambda: 10_000.0)
    registry.register(
        "telegram",
        42,
        resume_token="resume-telegram",
        task_name="Telegram task",
        created_at=0.0,
    )
    registry.register(
        "slack",
        "1700000000.123",
        resume_token="resume-slack",
        task_name="Slack task",
        aliases=["D123"],
        created_at=0.0,
    )
    monkeypatch.setattr(task_approval_helpers, "_registry", registry)
    monkeypatch.setattr(telegram, "_pending_interrupts", {})
    monkeypatch.setattr(telegram, "_pending_skill_choices", {})

    telegram._cleanup_stale_pending()

    assert registry.get("telegram", 42) is None
    assert registry.get("slack", "D123") is not None


def test_handle_decision_uses_full_token_and_reports_processed_outcome():
    from row_bot.channels.task_approval import TaskApprovalRegistry, handle_decision

    calls: list[tuple[str, bool, str, str]] = []

    def responder(resume_token: str, approved: bool, note: str, source: str) -> bool:
        calls.append((resume_token, approved, note, source))
        return True

    registry = TaskApprovalRegistry()
    registry.register(
        "telegram",
        42,
        resume_token="full-resume-token",
        task_name="Publish digest",
    )

    outcome = handle_decision(
        registry,
        "telegram",
        42,
        approved=True,
        responder=responder,
    )

    assert outcome.status == "processed"
    assert outcome.approved is True
    assert outcome.task_name == "Publish digest"
    assert calls == [(
        "full-resume-token",
        True,
        "Approved via Telegram",
        "telegram",
    )]


def test_handle_text_decision_ignores_unrelated_text_without_consuming_pending():
    from row_bot.channels.task_approval import TaskApprovalRegistry, handle_text_decision

    registry = TaskApprovalRegistry()
    registry.register(
        "sms",
        "+15551234567",
        resume_token="resume-2",
        task_name="Nightly cleanup",
    )

    outcome = handle_text_decision(
        registry,
        "sms",
        "+15551234567",
        "maybe later",
        responder=lambda *_args: True,
    )

    assert outcome.status == "ignored"
    assert registry.get("sms", "+15551234567") is not None


def test_handle_text_decision_reports_expired_or_resolved_after_consume():
    from row_bot.channels.task_approval import TaskApprovalRegistry, handle_text_decision

    registry = TaskApprovalRegistry()
    registry.register(
        "whatsapp",
        "chat-1",
        resume_token="resume-3",
        task_name="Research brief",
    )

    outcome = handle_text_decision(
        registry,
        "whatsapp",
        "chat-1",
        "no",
        responder=lambda *_args: False,
    )

    assert outcome.status == "expired_or_resolved"
    assert outcome.approved is False
    assert outcome.task_name == "Research brief"
    assert registry.get("whatsapp", "chat-1") is None
