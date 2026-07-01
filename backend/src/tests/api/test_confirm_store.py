"""Destructive-op confirm-token store (Phase 6, Deep Review D5 / RT1 / RT4).

A stolen JWT = full compromise regardless (the attacker can call ``:prepare``
then ``:execute``), so the two-step gate protects only against operator
fat-finger + network retries. The contract it must hold:

* **single-use** — only one ``execute`` performs the mutation; a concurrent or
  repeated ``execute`` of the same token never re-runs it.
* **idempotent replay** — a retried ``execute`` (e.g. the network ate the 200)
  returns the cached result, not an error, so a client that already succeeded
  is not punished for retrying (Stripe-style idempotency key = the token).
* **bound** — a token is scoped to one (op, target, subject); a token minted
  for ``workflow:delete`` cannot execute a different op/target, and a token
  minted under one operator cannot execute under another.
* **short-lived** — ≤60s TTL (env-overridable); an expired token is rejected.
* **durable** — persisted in the ``tokens.db`` SQLite (WAL + synchronous=FULL)
  the auth surface already uses (RT4), so a restart does not silently widen the
  window, and concurrent writes serialize.
* **failed mutation does not burn the token** — if the guarded op raises, the
  token returns to ``active`` so the operator can retry instead of re-preparing.
"""

from __future__ import annotations

import pytest

from row_bot.api import confirm_store


@pytest.fixture
def store_dir(monkeypatch, tmp_path):
    """Isolate the confirm-token DB to a fresh tmp dir per test."""
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path))
    return tmp_path


def _prepare(store_dir, **over):
    kwargs = dict(op="workflow:delete", target_id="t1", subject="operator",
                  impact={"name": "Daily", "message": "delete it"})
    kwargs.update(over)
    return confirm_store.prepare(**kwargs)


# ── prepare ───────────────────────────────────────────────────────────────────


def test_prepare_mints_scoped_short_lived_token(store_dir):
    rec = _prepare(store_dir)
    assert rec["op"] == "workflow:delete"
    assert rec["target_id"] == "t1"
    assert rec["subject"] == "operator"
    assert rec["impact"] == {"name": "Daily", "message": "delete it"}
    assert isinstance(rec["confirm_token"], str) and len(rec["confirm_token"]) >= 32
    assert rec["ttl"] == 60
    import time

    now = time.time()
    assert now - 1 <= rec["expires_at"] <= now + 120
    # Two prepares mint distinct tokens.
    other = _prepare(store_dir)
    assert other["confirm_token"] != rec["confirm_token"]


def test_prepare_honors_env_ttl_override(store_dir, monkeypatch):
    monkeypatch.setenv("ROW_BOT_CONFIRM_TTL", "15")
    rec = _prepare(store_dir)
    assert rec["ttl"] == 15


# ── execute: first use, replay, single-use ────────────────────────────────────


def test_execute_first_use_runs_once_and_caches(store_dir):
    rec = _prepare(store_dir)
    calls = []

    def run():
        calls.append(1)
        return {"ok": True, "message": "Deleted."}

    out = confirm_store.execute(op="workflow:delete", target_id="t1",
                                subject="operator", token=rec["confirm_token"], run=run)
    assert out["status"] == "executed"
    assert out["result"] == {"ok": True, "message": "Deleted."}
    assert len(calls) == 1

    # Retry with the same token → idempotent replay, mutation NOT re-run.
    out2 = confirm_store.execute(op="workflow:delete", target_id="t1",
                                 subject="operator", token=rec["confirm_token"], run=run)
    assert out2["status"] == "replayed"
    assert out2["result"] == {"ok": True, "message": "Deleted."}
    assert len(calls) == 1


def test_used_token_replays_past_ttl(store_dir):
    """M1 regression: a successfully-executed token replays its cached result
    even once the TTL has elapsed. The guarded op already ran, so a late retry
    (network ate the 200, laptop slept) must still learn the outcome rather than
    an opaque "expired". The TTL gates only the FIRST execution of an active token.
    """
    import time

    rec = _prepare(store_dir, ttl=60)
    calls = []

    def run():
        calls.append(1)
        return {"ok": True, "message": "Deleted."}

    first = confirm_store.execute(op="workflow:delete", target_id="t1",
                                  subject="operator", token=rec["confirm_token"], run=run)
    assert first["status"] == "executed"
    # retry WELL past the TTL → replayed (cached), NOT rejected/expired; not re-run.
    later = confirm_store.execute(op="workflow:delete", target_id="t1",
                                  subject="operator", token=rec["confirm_token"],
                                  run=run, now=time.time() + 9999)
    assert later["status"] == "replayed"
    assert later["result"] == {"ok": True, "message": "Deleted."}
    assert len(calls) == 1


def test_replay_without_cached_result_is_neutral_ok(store_dir):
    # Simulate a token marked used with no cached result (crash mid-execute in a
    # prior process). Replay must not blow up; it returns a neutral success.
    rec = _prepare(store_dir)
    confirm_store._force_used(rec["confirm_token"])  # test seam: used, no result
    calls = []

    def run():
        calls.append(1)
        return {"ok": True, "message": "Deleted."}

    out = confirm_store.execute(op="workflow:delete", target_id="t1",
                                subject="operator", token=rec["confirm_token"], run=run)
    assert out["status"] == "replayed"
    assert out["result"]["ok"] is True
    assert len(calls) == 0


# ── execute: rejections ───────────────────────────────────────────────────────


def test_execute_rejects_unknown_token(store_dir):
    calls = []
    out = confirm_store.execute(op="workflow:delete", target_id="t1",
                                subject="operator", token="never-issued",
                                run=lambda: calls.append(1) or {"ok": True})
    assert out["status"] == "rejected" and out["reason"] == "unknown"
    assert out["result"] is None
    assert calls == []


def test_execute_rejects_expired_token(store_dir):
    import time

    rec = _prepare(store_dir, ttl=60)
    out = confirm_store.execute(op="workflow:delete", target_id="t1",
                                subject="operator", token=rec["confirm_token"],
                                run=lambda: {"ok": True}, now=time.time() + 9999)
    assert out["status"] == "rejected" and out["reason"] == "expired"


def test_execute_rejects_wrong_subject(store_dir):
    rec = _prepare(store_dir)
    out = confirm_store.execute(op="workflow:delete", target_id="t1",
                                subject="intruder", token=rec["confirm_token"],
                                run=lambda: {"ok": True})
    assert out["status"] == "rejected" and out["reason"] == "subject"


def test_execute_rejects_op_target_mismatch_on_used_token(store_dir):
    rec = _prepare(store_dir)
    # First: legit execute consumes it for workflow:delete / t1.
    confirm_store.execute(op="workflow:delete", target_id="t1",
                          subject="operator", token=rec["confirm_token"],
                          run=lambda: {"ok": True, "message": "Deleted."})
    # Replay against a DIFFERENT op must NOT be treated as idempotent replay.
    out = confirm_store.execute(op="tracker:clear", target_id="t1",
                                subject="operator", token=rec["confirm_token"],
                                run=lambda: {"ok": True})
    assert out["status"] == "rejected" and out["reason"] == "mismatch"


def test_execute_rejects_mismatched_target(store_dir):
    rec = _prepare(store_dir)
    out = confirm_store.execute(op="workflow:delete", target_id="other",
                                subject="operator", token=rec["confirm_token"],
                                run=lambda: {"ok": True})
    assert out["status"] == "rejected" and out["reason"] == "mismatch"


# ── failed mutation does not burn the token ───────────────────────────────────


def test_failed_mutation_returns_token_to_active_for_retry(store_dir):
    rec = _prepare(store_dir)
    calls = []

    def flaky():
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("boom")
        return {"ok": True, "message": "Deleted."}

    with pytest.raises(RuntimeError):
        confirm_store.execute(op="workflow:delete", target_id="t1",
                              subject="operator", token=rec["confirm_token"], run=flaky)
    # Token is usable again; a retry executes (run called a 2nd time).
    out = confirm_store.execute(op="workflow:delete", target_id="t1",
                                subject="operator", token=rec["confirm_token"], run=flaky)
    assert out["status"] == "executed"
    assert len(calls) == 2


# ── execute_async: async guarded ops (documents clear-all / rebuild-vectors) ──


def test_execute_async_first_use_awaits_and_caches(store_dir):
    """The async twin runs the guarded coroutine exactly once, then replays the
    cached result on retry without re-awaiting it (same contract as ``execute``)."""
    import asyncio

    rec = _prepare(store_dir, op="documents:clear-all", target_id="*")
    calls = []

    async def run():
        calls.append(1)
        return {"ok": True, "message": "All documents and knowledge cleared."}

    out = asyncio.run(confirm_store.execute_async(
        op="documents:clear-all", target_id="*", subject="operator",
        token=rec["confirm_token"], run=run))
    assert out["status"] == "executed"
    assert out["result"] == {"ok": True, "message": "All documents and knowledge cleared."}
    assert len(calls) == 1

    out2 = asyncio.run(confirm_store.execute_async(
        op="documents:clear-all", target_id="*", subject="operator",
        token=rec["confirm_token"], run=run))
    assert out2["status"] == "replayed"
    assert out2["result"]["ok"] is True
    assert len(calls) == 1  # NOT re-awaited


def test_execute_async_rejects_without_awaiting(store_dir):
    """A rejected token (unknown / wrong subject) never awaits the guarded op."""
    import asyncio

    rec = _prepare(store_dir, op="documents:clear-all", target_id="*")
    called = []

    async def run():
        called.append(1)
        return {"ok": True}

    wrong_subject = asyncio.run(confirm_store.execute_async(
        op="documents:clear-all", target_id="*", subject="intruder",
        token=rec["confirm_token"], run=run))
    assert wrong_subject["status"] == "rejected" and wrong_subject["reason"] == "subject"

    unknown = asyncio.run(confirm_store.execute_async(
        op="documents:clear-all", target_id="*", subject="operator",
        token="never-issued", run=run))
    assert unknown["status"] == "rejected" and unknown["reason"] == "unknown"
    assert called == []  # the coroutine was never awaited


def test_execute_async_failed_mutation_unclaims_for_retry(store_dir):
    """A raised exception from the async op returns the token to ``active``."""
    import asyncio

    rec = _prepare(store_dir, op="documents:clear-all", target_id="*")
    calls = []

    async def flaky():
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("boom")
        return {"ok": True, "message": "Cleared."}

    with pytest.raises(RuntimeError):
        asyncio.run(confirm_store.execute_async(
            op="documents:clear-all", target_id="*", subject="operator",
            token=rec["confirm_token"], run=flaky))
    out = asyncio.run(confirm_store.execute_async(
        op="documents:clear-all", target_id="*", subject="operator",
        token=rec["confirm_token"], run=flaky))
    assert out["status"] == "executed"
    assert len(calls) == 2


# ── housekeeping ──────────────────────────────────────────────────────────────


def test_purge_expired_removes_only_expired_rows(store_dir):
    live = _prepare(store_dir, ttl=60)
    stale_token = _prepare(store_dir, ttl=-1)["confirm_token"]  # already expired

    removed = confirm_store.purge_expired()
    assert removed == 1
    # the expired token's row was purged → it now reads as unknown, not expired.
    assert confirm_store.execute(
        op="workflow:delete", target_id="t1", subject="operator",
        token=stale_token, run=lambda: {"ok": True},
    )["status"] == "rejected"
    # the live token still executes.
    out = confirm_store.execute(op="workflow:delete", target_id="t1",
                                subject="operator", token=live["confirm_token"],
                                run=lambda: {"ok": True, "message": "Deleted."})
    assert out["status"] == "executed"
