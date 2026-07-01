"""Destructive-op confirm tokens for the ``/api/v1`` surface (Phase 6 D5/RT1).

Two-step ``:prepare`` / ``:execute`` confirmation for the small set of genuinely
irreversible ops (Deep Review D5). The server has no confirm gate today — the
console mutates immediately on a client-side ``hx-confirm`` JS prompt only
(RT1) — so this implements a real server-side one. A stolen JWT is full
compromise regardless, so the gate guards operator fat-finger + network
retries, not adversarial access.

Token lifecycle:

* :func:`prepare` mints an ``active`` token bound to ``(op, target, subject)``
  with a short TTL (<=60s, env-overridable), returning it with an impact
  summary the client shows the operator.
* :func:`execute` atomically claims the token (``BEGIN IMMEDIATE`` ->
  ``active`` -> ``used``) so only one execute performs the mutation, then runs
  the guarded op and caches its result. A repeated execute of the same token
  returns the cached result (idempotent replay — never re-runs). A mismatched
  op/target/subject, an unknown token, or an expired token is rejected without
  running.
* A guarded op that raises returns the token to ``active`` so the operator can
  retry instead of re-preparing (a failure must not burn the authorization).

Shares the auth surface's ``tokens.db`` (WAL + ``synchronous=FULL``, RT4) via a
dedicated ``confirm_token`` table — not the auth ``token_state`` table — so
confirm tokens have their own lifecycle without polluting refresh/access
revocation. The schema is created lazily on first open (like ``token_store``),
so tests isolate by pointing ``ROW_BOT_DATA_DIR`` at a tmp dir. Single-process
today (``uvicorn --workers 1``); the lock is belt-and-suspenders for the atomic
claim.
"""

from __future__ import annotations

import json
import os
import secrets
import sqlite3
import threading
import time
from typing import Any, Awaitable, Callable

from row_bot.data_paths import get_row_bot_data_dir

_CREATE_SQL = """\
CREATE TABLE IF NOT EXISTS confirm_token (
    token       TEXT PRIMARY KEY,
    op          TEXT NOT NULL,          -- e.g. 'workflow:delete'
    target_id   TEXT NOT NULL,          -- resource id the op targets
    subject     TEXT NOT NULL,          -- JWT subject (operator) that prepared
    status      TEXT NOT NULL,          -- 'active' | 'used'
    impact      TEXT,                   -- JSON impact summary shown at prepare
    result_json TEXT,                   -- cached execute result (idempotent replay)
    created_at  REAL NOT NULL,
    expires_at  REAL NOT NULL,
    used_at     REAL
)
"""
_INDEX_OP_SQL = (
    "CREATE INDEX IF NOT EXISTS ix_confirm_token_op ON confirm_token(op, target_id)"
)

_lock = threading.RLock()

_DEFAULT_TTL = 60
# A neutral replay result when a used token has no cached result (the guarded op
# crashed mid-execute in a prior process). Tells the client the op already
# reached the execute step without fabricating domain-specific output.
_REPLAY_NEUTRAL = {"ok": True, "message": "Already executed."}


def _db_path() -> str:
    return str(get_row_bot_data_dir() / "tokens.db")


def _open() -> sqlite3.Connection:
    conn = sqlite3.connect(_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=FULL")
    conn.execute(_CREATE_SQL)
    conn.execute(_INDEX_OP_SQL)
    return conn


def init_store() -> None:
    """Ensure the schema exists (idempotent); called once at startup."""
    conn = _open()
    conn.close()


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, ""))
    except (TypeError, ValueError):
        return default


def confirm_ttl() -> int:
    """Confirm-token TTL in seconds (<=60 recommended). Env-overridable for tests."""
    return max(0, _int_env("ROW_BOT_CONFIRM_TTL", _DEFAULT_TTL))


def purge_expired(now: float | None = None) -> int:
    """Delete already-expired tokens; return the count removed (startup housekeeping)."""
    if now is None:
        now = time.time()
    with _lock:
        conn = _open()
        try:
            cur = conn.execute("DELETE FROM confirm_token WHERE expires_at < ?", (now,))
            conn.commit()
            return cur.rowcount
        finally:
            conn.close()


def prepare(
    *,
    op: str,
    target_id: str,
    subject: str,
    impact: dict | None = None,
    ttl: int | None = None,
) -> dict:
    """Mint an ``active`` confirm token bound to (op, target, subject)."""
    if ttl is None:
        ttl = confirm_ttl()
    now = time.time()
    token = secrets.token_urlsafe(32)
    expires_at = now + ttl
    impact_json = json.dumps(impact) if impact is not None else None
    with _lock:
        conn = _open()
        try:
            conn.execute(
                "INSERT INTO confirm_token "
                "(token, op, target_id, subject, status, impact, result_json, "
                " created_at, expires_at, used_at) "
                "VALUES (?, ?, ?, ?, 'active', ?, NULL, ?, ?, NULL)",
                (token, op, target_id, subject, impact_json, now, expires_at),
            )
            conn.commit()
        finally:
            conn.close()
    return {
        "confirm_token": token,
        "op": op,
        "target_id": target_id,
        "subject": subject,
        "impact": impact,
        "ttl": ttl,
        "expires_at": expires_at,
    }


def _claim_for_execute(
    *, op: str, target_id: str, subject: str, token: str, now: float
) -> dict:
    """Atomically claim a token for first execution, or report replay/reject.

    Holds the write lock + a ``BEGIN IMMEDIATE`` txn so two concurrent executes
    cannot both transition the same active token. Returns one of:

    * ``{"action": "run"}``                — claimed (active → used); caller runs the op then caches the result.
    * ``{"action": "replay", "result": r}`` — token already used for this ``(op, target)``; do NOT run; return cached ``r``.
    * ``{"action": "reject", "reason": x}`` — ``unknown`` / ``expired`` / ``subject`` / ``mismatch``; do NOT run.

    The TTL gates only the FIRST execution of an active token; a used token never
    expires for replay purposes (the guarded op already ran). Subject is checked
    first so a cross-subject replay never leaks the cached outcome.
    """
    with _lock:
        conn = _open()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT op, target_id, subject, status, result_json, expires_at "
                "FROM confirm_token WHERE token = ?",
                (token,),
            ).fetchone()
            if row is None:
                conn.rollback()
                return {"action": "reject", "reason": "unknown"}
            # Never authorize or leak an outcome to a different subject (used or
            # active) — checked first so a cross-subject replay never returns the
            # cached result.
            if row["subject"] != subject:
                conn.rollback()
                return {"action": "reject", "reason": "subject"}
            if row["status"] == "used":
                # Already executed for this (op, target) → idempotent replay. This
                # holds PAST the TTL: the guarded op already ran, so a late retry
                # (the network ate the 200, the laptop slept) still gets the cached
                # outcome instead of an opaque "expired" (Stripe-style idempotency).
                if row["op"] == op and row["target_id"] == target_id:
                    cached = (
                        json.loads(row["result_json"]) if row["result_json"] else None
                    )
                    conn.rollback()  # read-only path
                    return {
                        "action": "replay",
                        "result": cached if cached is not None else _REPLAY_NEUTRAL,
                    }
                # A used token presented against a different op/target is rejected,
                # not replayed.
                conn.rollback()
                return {"action": "reject", "reason": "mismatch"}
            # active token: TTL + (op, target) gate the FIRST execution only.
            if row["expires_at"] < now:
                conn.rollback()
                return {"action": "reject", "reason": "expired"}
            if row["op"] != op or row["target_id"] != target_id:
                conn.rollback()
                return {"action": "reject", "reason": "mismatch"}
            # active + matched: claim atomically (single-use under the write lock).
            conn.execute(
                "UPDATE confirm_token SET status='used', used_at=? "
                "WHERE token=? AND status='active'",
                (now, token),
            )
            conn.commit()
            return {"action": "run"}
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def _record_result(*, token: str, result: dict) -> None:
    """Cache a guarded op's result so a retried execute replays it (idempotency)."""
    with _lock:
        conn = _open()
        try:
            conn.execute(
                "UPDATE confirm_token SET result_json=? WHERE token=?",
                (json.dumps(result), token),
            )
            conn.commit()
        finally:
            conn.close()


def _unclaim(*, token: str) -> None:
    """Return a claimed token to ``active`` so the operator retries after a failure."""
    with _lock:
        conn = _open()
        try:
            conn.execute(
                "UPDATE confirm_token SET status='active', used_at=NULL WHERE token=?",
                (token,),
            )
            conn.commit()
        finally:
            conn.close()


def execute(
    *,
    op: str,
    target_id: str,
    subject: str,
    token: str,
    run: Callable[[], dict],
    now: float | None = None,
) -> dict:
    """Consume a confirm token and run the guarded (synchronous) op exactly once.

    Returns ``{"status", "reason", "result"}``:

    * ``executed``  — first valid use; ``run()`` ran; ``result`` is its return.
    * ``replayed``  — token already used for the same (op, target); ``run()`` did
      NOT run; ``result`` is the cached outcome. Valid even past the TTL — the
      guarded op already ran, so a late retry still learns its outcome.
    * ``rejected``  — ``reason`` is ``unknown`` / ``expired`` / ``subject`` /
      ``mismatch``; ``run()`` did NOT run; ``result`` is ``None``. ``expired``
      applies only to a token's FIRST execution (an active token past its TTL); a
      used token never expires for replay purposes.

    Only a RAISED exception from ``run()`` un-claims the token (returns it to
    ``active`` for retry); a *returned* ``{"ok": False}`` is a terminal cached
    result — the guarded op ran, so the operator re-prepares rather than retries.

    For guarded ops that are themselves coroutines (e.g. ``documents.clear_all``),
    use :func:`execute_async`.
    """
    if now is None:
        now = time.time()
    decision = _claim_for_execute(
        op=op, target_id=target_id, subject=subject, token=token, now=now
    )
    action = decision["action"]
    if action == "replay":
        return {"status": "replayed", "reason": "", "result": decision["result"]}
    if action == "reject":
        return {"status": "rejected", "reason": decision["reason"], "result": None}
    # action == "run": the guarded op runs OUTSIDE the SQLite txn — it hits a
    # different DB, so it cannot be transactional with the claim. The token is
    # already claimed, so single-use is guaranteed for the realistic single-client
    # retry. On failure the token is un-claimed so the operator retries instead of
    # re-preparing.
    try:
        result: dict[str, Any] = run()
    except Exception:
        _unclaim(token=token)
        raise
    _record_result(token=token, result=result)
    return {"status": "executed", "reason": "", "result": result}


async def execute_async(
    *,
    op: str,
    target_id: str,
    subject: str,
    token: str,
    run: Callable[[], Awaitable[dict]],
    now: float | None = None,
) -> dict:
    """Async twin of :func:`execute` for guarded ops that are themselves coroutines.

    ``documents.clear_all`` / ``rebuild_vectors`` offload blocking model/index work
    to a thread via ``asyncio.to_thread``, so they are ``async def``; this variant
    ``await``s the guarded op. Claim / replay / reject / un-claim / cache semantics
    are identical to :func:`execute`. The ``await`` runs OUTSIDE the write lock
    (claim and cache hold it only briefly), so a long op never holds the lock and
    cannot deadlock a concurrent claim.
    """
    if now is None:
        now = time.time()
    decision = _claim_for_execute(
        op=op, target_id=target_id, subject=subject, token=token, now=now
    )
    action = decision["action"]
    if action == "replay":
        return {"status": "replayed", "reason": "", "result": decision["result"]}
    if action == "reject":
        return {"status": "rejected", "reason": decision["reason"], "result": None}
    try:
        result: dict[str, Any] = await run()
    except Exception:
        _unclaim(token=token)
        raise
    _record_result(token=token, result=result)
    return {"status": "executed", "reason": "", "result": result}


# ── test seams ────────────────────────────────────────────────────────────────


def _force_used(token: str) -> None:
    """Test seam: mark a token ``used`` with no cached result (crash mid-execute)."""
    with _lock:
        conn = _open()
        try:
            conn.execute(
                "UPDATE confirm_token SET status='used', used_at=? WHERE token=?",
                (time.time(), token),
            )
            conn.commit()
        finally:
            conn.close()
