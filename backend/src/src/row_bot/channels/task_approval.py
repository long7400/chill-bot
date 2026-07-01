"""Shared task approval coordination for channel adapters.

This module owns only the in-memory channel lookup layer. Durable approval truth
stays in ``row_bot.tasks``.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import threading
import time
from typing import Any, Callable, Iterable, Mapping


Responder = Callable[[str, bool, str, str], bool]

_CHANNEL_LABELS = {
    "discord": "Discord",
    "slack": "Slack",
    "sms": "SMS",
    "telegram": "Telegram",
    "whatsapp": "WhatsApp",
}


@dataclass(frozen=True)
class PendingTaskApproval:
    channel: str
    message_ref: str
    resume_token: str
    task_name: str
    created_at: float
    metadata: Mapping[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class TaskApprovalOutcome:
    status: str
    approved: bool | None = None
    task_name: str = ""
    pending: PendingTaskApproval | None = None

    @property
    def processed(self) -> bool:
        return self.status == "processed"


class TaskApprovalRegistry:
    """In-memory lookup registry for channel task approval prompts."""

    def __init__(self, *, time_fn: Callable[[], float] | None = None) -> None:
        self._time_fn = time_fn or time.time
        self._lock = threading.RLock()
        self._pending: dict[tuple[str, str], PendingTaskApproval] = {}
        self._aliases: dict[tuple[str, str], tuple[str, str]] = {}
        self._aliases_by_primary: dict[tuple[str, str], set[tuple[str, str]]] = {}

    def register(
        self,
        channel: str,
        message_ref: str | int,
        *,
        resume_token: str,
        task_name: str,
        aliases: Iterable[str | int] = (),
        metadata: Mapping[str, Any] | None = None,
        created_at: float | None = None,
    ) -> PendingTaskApproval:
        primary_key = self._key(channel, message_ref)
        pending = PendingTaskApproval(
            channel=str(channel),
            message_ref=str(message_ref),
            resume_token=resume_token,
            task_name=task_name,
            created_at=self._time_fn() if created_at is None else created_at,
            metadata=dict(metadata or {}),
        )
        with self._lock:
            self._remove_locked(primary_key)
            self._pending[primary_key] = pending
            for alias in aliases:
                alias_key = self._key(channel, alias)
                if alias_key == primary_key:
                    continue
                old_primary_key = self._aliases.get(alias_key)
                if old_primary_key is not None and old_primary_key != primary_key:
                    old_aliases = self._aliases_by_primary.get(old_primary_key)
                    if old_aliases is not None:
                        old_aliases.discard(alias_key)
                        if not old_aliases:
                            self._aliases_by_primary.pop(old_primary_key, None)
                self._aliases[alias_key] = primary_key
                self._aliases_by_primary.setdefault(primary_key, set()).add(alias_key)
        return pending

    def get(self, channel: str, lookup_key: str | int) -> PendingTaskApproval | None:
        key = self._key(channel, lookup_key)
        with self._lock:
            primary_key = self._aliases.get(key, key)
            return self._pending.get(primary_key)

    def consume(self, channel: str, lookup_key: str | int) -> PendingTaskApproval | None:
        key = self._key(channel, lookup_key)
        with self._lock:
            primary_key = self._aliases.get(key, key)
            return self._remove_locked(primary_key)

    def discard(self, channel: str, lookup_key: str | int) -> PendingTaskApproval | None:
        return self.consume(channel, lookup_key)

    def cleanup_older_than(self, ttl_seconds: float, *, channel: str | None = None) -> int:
        cutoff = self._time_fn() - ttl_seconds
        normalized_channel = None if channel is None else str(channel)
        with self._lock:
            stale = [
                key
                for key, pending in self._pending.items()
                if pending.created_at < cutoff
                and (normalized_channel is None or pending.channel == normalized_channel)
            ]
            for key in stale:
                self._remove_locked(key)
        return len(stale)

    @staticmethod
    def _key(channel: str, lookup_key: str | int) -> tuple[str, str]:
        return str(channel), str(lookup_key)

    def _remove_locked(self, primary_key: tuple[str, str]) -> PendingTaskApproval | None:
        pending = self._pending.pop(primary_key, None)
        aliases = self._aliases_by_primary.pop(primary_key, set())
        for alias_key in aliases:
            if self._aliases.get(alias_key) == primary_key:
                self._aliases.pop(alias_key, None)
        if self._aliases.get(primary_key) == primary_key:
            self._aliases.pop(primary_key, None)
        return pending


_registry = TaskApprovalRegistry()


def register(
    channel: str,
    message_ref: str | int,
    *,
    resume_token: str,
    task_name: str,
    aliases: Iterable[str | int] = (),
    metadata: Mapping[str, Any] | None = None,
) -> PendingTaskApproval:
    return _registry.register(
        channel,
        message_ref,
        resume_token=resume_token,
        task_name=task_name,
        aliases=aliases,
        metadata=metadata,
    )


def consume(channel: str, lookup_key: str | int) -> PendingTaskApproval | None:
    return _registry.consume(channel, lookup_key)


def discard(channel: str, lookup_key: str | int) -> PendingTaskApproval | None:
    return _registry.discard(channel, lookup_key)


def get(channel: str, lookup_key: str | int) -> PendingTaskApproval | None:
    return _registry.get(channel, lookup_key)


def cleanup_older_than(ttl_seconds: float, *, channel: str | None = None) -> int:
    return _registry.cleanup_older_than(ttl_seconds, channel=channel)


def handle_decision(
    registry: TaskApprovalRegistry,
    channel: str,
    lookup_key: str | int,
    *,
    approved: bool,
    responder: Responder | None = None,
) -> TaskApprovalOutcome:
    pending = registry.consume(channel, lookup_key)
    if pending is None:
        return TaskApprovalOutcome(status="not_pending", approved=approved)

    return respond_to_pending(pending, approved, responder=responder)


def respond_to_pending(
    pending: PendingTaskApproval,
    approved: bool,
    *,
    responder: Responder | None = None,
) -> TaskApprovalOutcome:
    channel = pending.channel

    note = f"{'Approved' if approved else 'Denied'} via {_channel_label(channel)}"
    did_process = (responder or _default_responder)(
        pending.resume_token,
        approved,
        note,
        str(channel),
    )
    return TaskApprovalOutcome(
        status="processed" if did_process else "expired_or_resolved",
        approved=approved,
        task_name=pending.task_name,
        pending=pending,
    )


def handle_default_decision(
    channel: str,
    lookup_key: str | int,
    *,
    approved: bool,
    responder: Responder | None = None,
) -> TaskApprovalOutcome:
    return handle_decision(
        _registry,
        channel,
        lookup_key,
        approved=approved,
        responder=responder,
    )


def handle_text_decision(
    registry: TaskApprovalRegistry,
    channel: str,
    lookup_key: str | int,
    text: str,
    *,
    responder: Responder | None = None,
) -> TaskApprovalOutcome:
    from row_bot.channels import approval as approval_helpers

    decision = approval_helpers.is_approval_text(text)
    if decision is None:
        return TaskApprovalOutcome(status="ignored")
    return handle_decision(
        registry,
        channel,
        lookup_key,
        approved=decision,
        responder=responder,
    )


def handle_default_text_decision(
    channel: str,
    lookup_key: str | int,
    text: str,
    *,
    responder: Responder | None = None,
) -> TaskApprovalOutcome:
    return handle_text_decision(
        _registry,
        channel,
        lookup_key,
        text,
        responder=responder,
    )


def _channel_label(channel: str) -> str:
    key = str(channel).lower()
    return _CHANNEL_LABELS.get(key, str(channel).replace("_", " ").title())


def _default_responder(
    resume_token: str,
    approved: bool,
    note: str,
    source: str,
) -> bool:
    from row_bot.tasks import respond_to_approval

    return respond_to_approval(resume_token, approved, note=note, source=source)
