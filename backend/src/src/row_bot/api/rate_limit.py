"""Fixed-window rate limiter for the ``/api/v1/auth/*`` endpoints.

Auth endpoints are a token-minting surface, so they are throttled per peer IP.
In-memory and single-process by design: the deployment is ``uvicorn --workers 1``
while the in-process realtime bus is the backbone (migration Deep Review O2),
so there is exactly one limiter instance. If a multi-worker deploy is ever
adopted, this must move to a shared store (Redis) — a non-issue today.

Format: ``ROW_BOT_AUTH_RATE_LIMIT=count/window_seconds`` (default ``20/60``).
"""

from __future__ import annotations

import os
import threading
import time

_DEFAULT = "20/60"


def _parse_limit(raw: str) -> tuple[int, int]:
    """Return (count, window_seconds) from ``"count/window"``; default on error."""
    try:
        count_str, window_str = raw.split("/", 1)
        count = max(1, int(count_str))
        window = max(1, int(window_str))
        return count, window
    except (ValueError, AttributeError):
        return 20, 60


def limits() -> tuple[int, int]:
    """Configured (count, window) from ``ROW_BOT_AUTH_RATE_LIMIT``."""
    return _parse_limit(os.environ.get("ROW_BOT_AUTH_RATE_LIMIT", "").strip() or _DEFAULT)


# key (e.g. peer IP) -> (window_start_epoch, request_count)
_buckets: dict[str, tuple[float, int]] = {}
_lock = threading.Lock()


def reset_for_tests() -> None:
    """Clear all buckets (test isolation)."""
    with _lock:
        _buckets.clear()


def allow(key: str) -> bool:
    """Consume one slot for ``key``; return True if within the limit, else False.

    Fixed-window: the counter resets at the start of each ``window``-second span.
    A missing/empty key (no client peer) is throttled under the empty-string key.
    """
    if not key:
        key = "unknown"
    count, window = limits()
    now = time.monotonic()
    with _lock:
        start, hits = _buckets.get(key, (now, 0))
        if now - start >= window:
            start, hits = now, 0
        hits += 1
        _buckets[key] = (start, hits)
        return hits <= count
