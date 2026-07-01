"""Durable token-state store for the ``/api/v1`` JWT surface.

Two concerns share one SQLite database (``tokens.db`` under the Row-Bot data
dir), both crash-durable per migration red-team RT4:

1. **Refresh-token lifecycle** — every issued refresh token is recorded so a
   replayed (already-used) refresh can be detected and the whole token family
   burned (single-use rotation with reuse detection; RT13 / Validation Q3).
2. **Revocation** — a refresh token, or an access token's ``jti``, marked
   ``revoked`` is rejected immediately on the next request (RT4).

A *dedicated* DB (not ``tasks.db``) on purpose: ``tasks.py`` can wipe and
recreate its DB on corruption, which would silently nuke the revocation list if
they shared a file. The on-disk pattern (WAL + ``synchronous=FULL``) matches the
rest of the app's SQLite usage. Single-process (``uvicorn --workers 1``) today;
the lock is belt-and-suspenders for the atomic rotate.
"""

from __future__ import annotations

import sqlite3
import threading
import time

from row_bot.data_paths import get_row_bot_data_dir

_CREATE_SQL = """\
CREATE TABLE IF NOT EXISTS token_state (
    jti        TEXT PRIMARY KEY,
    kind       TEXT NOT NULL,        -- 'access' | 'refresh'
    family_id  TEXT,                 -- refresh family; NULL for access revocations
    subject    TEXT NOT NULL,
    client_id  TEXT,
    status     TEXT NOT NULL,        -- 'active' | 'used' | 'revoked'
    issued_at  REAL NOT NULL,
    expires_at REAL NOT NULL,
    revoked_at REAL
)
"""
_INDEX_FAMILY_SQL = (
    "CREATE INDEX IF NOT EXISTS ix_token_state_family ON token_state(family_id)"
)
_INDEX_SUBJECT_SQL = (
    "CREATE INDEX IF NOT EXISTS ix_token_state_subject ON token_state(subject)"
)

_lock = threading.RLock()


def _db_path() -> str:
    return str(get_row_bot_data_dir() / "tokens.db")


def _open() -> sqlite3.Connection:
    conn = sqlite3.connect(_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=FULL")
    conn.execute(_CREATE_SQL)
    conn.execute(_INDEX_FAMILY_SQL)
    conn.execute(_INDEX_SUBJECT_SQL)
    return conn


def init_store() -> None:
    """Ensure the schema exists (idempotent); called once at startup."""
    conn = _open()
    conn.close()


def purge_expired(now: float | None = None) -> int:
    """Delete rows whose tokens have already expired; return the count removed.

    Safe under reuse detection: a refresh token only reaches
    :func:`consume_refresh` after :func:`decode_token` accepted it, which means
    ``expires_at > now`` — so an expired row can never be the live token being
    rotated. Expired access-revocation tombstones are likewise useless once the
    token itself is past ``exp``. Called from :func:`bootstrap` at startup so the
    store does not grow without bound (H1).
    """
    if now is None:
        now = time.time()
    with _lock:
        conn = _open()
        try:
            cur = conn.execute("DELETE FROM token_state WHERE expires_at < ?", (now,))
            conn.commit()
            return cur.rowcount
        finally:
            conn.close()


def record_refresh(
    *, jti: str, family_id: str, subject: str, client_id: str, expires_at: float
) -> None:
    """Record a freshly issued refresh token as ``active``."""
    now = time.time()
    with _lock:
        conn = _open()
        try:
            conn.execute(
                "INSERT INTO token_state "
                "(jti, kind, family_id, subject, client_id, status, issued_at, expires_at) "
                "VALUES (?, 'refresh', ?, ?, ?, 'active', ?, ?)",
                (jti, family_id, subject, client_id, now, expires_at),
            )
            conn.commit()
        finally:
            conn.close()


def consume_refresh(
    *,
    old_jti: str,
    new_jti: str,
    subject: str,
    client_id: str,
    new_expires_at: float,
) -> str:
    """Atomically rotate a refresh token; return the outcome.

    - ``"rotated"``  — the old token was active; marked ``used``, a new active
      refresh recorded (same family). Caller issues the new refresh token.
    - ``"reused"``   — the old token was already ``used``: reuse detected. The
      ENTIRE family is burned to ``revoked``. Caller rejects (401).
    - ``"revoked"``  — the old token was already revoked. Caller rejects (401).
    - ``"unknown"``  — not issued by this store (forged or purged). Reject (401).
    """
    now = time.time()
    with _lock:
        conn = _open()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT status, family_id FROM token_state WHERE jti = ?",
                (old_jti,),
            ).fetchone()
            if row is None:
                conn.rollback()
                return "unknown"
            if row["status"] == "used":
                conn.execute(
                    "UPDATE token_state SET status = 'revoked', revoked_at = ? "
                    "WHERE family_id = ?",
                    (now, row["family_id"]),
                )
                conn.commit()
                return "reused"
            if row["status"] == "revoked":
                conn.rollback()
                return "revoked"
            conn.execute(
                "UPDATE token_state SET status = 'used' WHERE jti = ?", (old_jti,)
            )
            conn.execute(
                "INSERT INTO token_state "
                "(jti, kind, family_id, subject, client_id, status, issued_at, expires_at) "
                "VALUES (?, 'refresh', ?, ?, ?, 'active', ?, ?)",
                (new_jti, row["family_id"], subject, client_id, now, new_expires_at),
            )
            conn.commit()
            return "rotated"
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def revoke_jti(
    *, jti: str, kind: str = "access", subject: str = "?", expires_at: float = 0.0
) -> bool:
    """Mark a token revoked. Accepts any ``jti`` (refresh or a never-stored access).

    Returns True if a row now exists in the revoked state (existing token updated
    or a revocation row inserted). Idempotent.
    """
    now = time.time()
    with _lock:
        conn = _open()
        try:
            cur = conn.execute(
                "UPDATE token_state SET status = 'revoked', revoked_at = ? WHERE jti = ?",
                (now, jti),
            )
            if cur.rowcount == 0:
                conn.execute(
                    "INSERT INTO token_state "
                    "(jti, kind, family_id, subject, client_id, status, issued_at, expires_at, revoked_at) "
                    "VALUES (?, ?, NULL, ?, NULL, 'revoked', ?, ?, ?)",
                    (jti, kind, subject, now, expires_at or now, now),
                )
            conn.commit()
            return True
        finally:
            conn.close()


def is_revoked(jti: str) -> bool:
    """True only if ``jti`` is recorded in the ``revoked`` state."""
    with _lock:
        conn = _open()
        try:
            row = conn.execute(
                "SELECT status FROM token_state WHERE jti = ?", (jti,)
            ).fetchone()
            return bool(row and row["status"] == "revoked")
        finally:
            conn.close()


def list_tokens(subject: str | None = None) -> list[dict]:
    """List issued refresh tokens (newest first), optionally filtered by subject."""
    with _lock:
        conn = _open()
        try:
            if subject is None:
                rows = conn.execute(
                    "SELECT jti, kind, family_id, subject, client_id, status, "
                    "issued_at, expires_at, revoked_at FROM token_state "
                    "WHERE kind = 'refresh' ORDER BY issued_at DESC"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT jti, kind, family_id, subject, client_id, status, "
                    "issued_at, expires_at, revoked_at FROM token_state "
                    "WHERE kind = 'refresh' AND subject = ? ORDER BY issued_at DESC",
                    (subject,),
                ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()
