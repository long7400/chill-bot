"""Row-Bot release-status helper for the admin console.

The supported product shape is a NiceGUI administrator console plus channel
runtimes such as Telegram. This module only polls GitHub Releases and stores
version/status metadata; it does not fetch release artifacts or restart the app.

Design principles
-----------------
- **Silent-on-failure**: any network/parse/IO error during a background check
  is logged at DEBUG and swallowed. Never blocks startup, never surfaces a
  modal error for a routine poll.
- **No opt-in**: checking is on by default. Users can still pick channel
  (stable/beta), skip specific versions, or ignore the prompt.
- **Stdlib-only networking** via ``urllib.request`` so the updater has no
  new external dependencies and can run before heavier modules are imported.
- **Thread-based scheduler** — avoids touching the NiceGUI event loop.

Data model
~~~~~~~~~~
- ``UpdateInfo``  — a parsed release (version, notes, release URL).
- ``UpdateState`` — persisted preferences + last-check / skipped-versions.
"""

from __future__ import annotations

import dataclasses
import json
import logging
import os
import re
import threading
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Optional

from packaging.version import InvalidVersion, Version

from row_bot.brand import (
    APP_RELEASES_LATEST_URL,
    APP_RELEASES_URL,
    UPDATER_USER_AGENT,
)
from row_bot.data_paths import get_row_bot_data_dir
from row_bot.runtime_paths import app_root as runtime_app_root
from row_bot.version import __version__

logger = logging.getLogger(__name__)

# ════════════════════════════════════════════════════════════════════════════
# CONSTANTS
# ════════════════════════════════════════════════════════════════════════════

_DATA_DIR = get_row_bot_data_dir()
_DATA_DIR.mkdir(parents=True, exist_ok=True)
_CONFIG_PATH = _DATA_DIR / "update_config.json"
_GITHUB_API_HOST = "api.github.com"
_GITHUB_DOWNLOAD_HOST = "github.com"
_RELEASES_LATEST_URL = APP_RELEASES_LATEST_URL
_RELEASES_URL = APP_RELEASES_URL

_USER_AGENT = UPDATER_USER_AGENT
_HTTP_TIMEOUT = 15
_CHECK_STARTUP_DELAY_SEC = 30
_CHECK_INTERVAL_SEC = 6 * 60 * 60      # 6 hours between scheduler ticks
_CHECK_DEBOUNCE_SEC = 24 * 60 * 60     # min 24h between actual network calls

_FENCED_CODE_BLOCK_RE = re.compile(r"```[\s\S]*?```")


# ════════════════════════════════════════════════════════════════════════════
# DATA TYPES
# ════════════════════════════════════════════════════════════════════════════

@dataclass
class UpdateInfo:
    """A parsed GitHub release for display/status purposes."""

    version: str
    channel: str  # 'stable' or 'beta'
    published_at: str  # ISO-8601
    notes_md: str
    notes_summary: str
    html_url: str
    is_prerelease: bool

    def to_dict(self) -> dict[str, Any]:
        return dataclasses.asdict(self)


@dataclass
class UpdateState:
    """Persisted updater preferences + runtime state."""

    channel: str = "stable"
    auto_check: bool = True                      # kept for completeness, defaults on
    check_interval_hours: int = 24
    last_check: Optional[str] = None             # ISO-8601
    last_success: Optional[str] = None
    skipped_versions: list[str] = field(default_factory=list)
    dismissed_banner_versions: list[str] = field(default_factory=list)
    # Runtime-only, not persisted:
    available: Optional[UpdateInfo] = None
    current_version: str = __version__
    current_channel: str = "stable"

    def to_dict(self) -> dict[str, Any]:
        d = dataclasses.asdict(self)
        d.pop("available", None)
        d.pop("current_version", None)
        d.pop("current_channel", None)
        return d


# ════════════════════════════════════════════════════════════════════════════
# STATE PERSISTENCE
# ════════════════════════════════════════════════════════════════════════════

_state_lock = threading.RLock()
_state: Optional[UpdateState] = None
_listeners: list[Callable[[UpdateState], None]] = []


def _load_state() -> UpdateState:
    """Load persisted state from disk; return defaults on any error."""
    state = UpdateState()
    if not _CONFIG_PATH.exists():
        return state
    try:
        data = json.loads(_CONFIG_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            for key in ("channel", "last_check", "last_success"):
                if isinstance(data.get(key), str):
                    setattr(state, key, data[key])
            if isinstance(data.get("auto_check"), bool):
                state.auto_check = data["auto_check"]
            if isinstance(data.get("check_interval_hours"), int):
                state.check_interval_hours = max(1, data["check_interval_hours"])
            for key in ("skipped_versions", "dismissed_banner_versions"):
                val = data.get(key)
                if isinstance(val, list):
                    setattr(state, key, [str(v) for v in val if isinstance(v, str)])
    except (json.JSONDecodeError, OSError) as exc:
        logger.debug("Failed to load update_config.json (using defaults): %s", exc)
    # Normalize channel
    if state.channel not in ("stable", "beta"):
        state.channel = "stable"
    state.current_channel = state.channel
    return state


def _save_state(state: UpdateState) -> None:
    try:
        _CONFIG_PATH.write_text(
            json.dumps(state.to_dict(), indent=2), encoding="utf-8"
        )
    except OSError as exc:
        logger.debug("Failed to save update_config.json: %s", exc)


def get_update_state() -> UpdateState:
    """Return the (cached) update state. Safe to call from any thread."""
    global _state
    with _state_lock:
        if _state is None:
            _state = _load_state()
        return _state


def set_channel(channel: str) -> None:
    """Change the update channel (stable|beta) and persist."""
    if channel not in ("stable", "beta"):
        raise ValueError(f"invalid channel: {channel!r}")
    with _state_lock:
        st = get_update_state()
        st.channel = channel
        st.current_channel = channel
        # clear any cached update — it's for the old channel
        st.available = None
        _save_state(st)
    _notify()


def skip_version(version: str) -> None:
    """Add *version* to the skipped list and clear any pending update for it."""
    with _state_lock:
        st = get_update_state()
        if version and version not in st.skipped_versions:
            st.skipped_versions.append(version)
        if st.available and st.available.version == version:
            st.available = None
        _save_state(st)
    _notify()


def dismiss_banner(version: str) -> None:
    with _state_lock:
        st = get_update_state()
        if version and version not in st.dismissed_banner_versions:
            st.dismissed_banner_versions.append(version)
            _save_state(st)
    _notify()


def subscribe(callback: Callable[[UpdateState], None]) -> Callable[[], None]:
    """Register a listener; returns an unsubscribe callable."""
    with _state_lock:
        _listeners.append(callback)

    def _unsub() -> None:
        with _state_lock:
            try:
                _listeners.remove(callback)
            except ValueError:
                pass

    return _unsub


def _notify() -> None:
    with _state_lock:
        listeners = list(_listeners)
        st = get_update_state()
    for cb in listeners:
        try:
            cb(st)
        except Exception:
            logger.exception("Updater listener raised")


# ════════════════════════════════════════════════════════════════════════════
# HELPERS — DEV INSTALL DETECTION
# ════════════════════════════════════════════════════════════════════════════

def is_dev_install() -> bool:
    """Return True when running from a git checkout."""
    try:
        app_root = runtime_app_root()
        return (app_root / ".git").exists()
    except Exception:
        return False


# ════════════════════════════════════════════════════════════════════════════
# HELPERS — RELEASE PARSING
# ════════════════════════════════════════════════════════════════════════════

def _summarize_notes(markdown: str, max_chars: int = 280) -> str:
    """Return a one-paragraph summary of the release notes for status-bar
    tooltips and banners."""
    if not markdown:
        return ""
    cleaned = _FENCED_CODE_BLOCK_RE.sub("", markdown)
    # Strip HTML comments, headings, bold/italic markers.
    cleaned = re.sub(r"<!--.*?-->", "", cleaned, flags=re.DOTALL)
    cleaned = re.sub(r"^#+\s*", "", cleaned, flags=re.MULTILINE)
    cleaned = re.sub(r"\*\*([^*]+)\*\*", r"\1", cleaned)
    cleaned = re.sub(r"^\s*[-*]\s+", "• ", cleaned, flags=re.MULTILINE)
    # Collapse blank lines.
    cleaned = re.sub(r"\n{2,}", "\n", cleaned).strip()
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[:max_chars].rstrip() + "…"


def _parse_release(release: dict[str, Any], channel: str) -> Optional[UpdateInfo]:
    """Turn a GitHub release JSON payload into an UpdateInfo."""
    tag = (release.get("tag_name") or "").lstrip("v")
    if not tag:
        return None

    notes_md = release.get("body") or ""
    return UpdateInfo(
        version=tag,
        channel=channel,
        published_at=release.get("published_at") or "",
        notes_md=notes_md,
        notes_summary=_summarize_notes(notes_md),
        html_url=release.get("html_url") or "",
        is_prerelease=bool(release.get("prerelease")),
    )


def compare_versions(current: str, candidate: str) -> int:
    """Return >0 if candidate > current, <0 if less, 0 if equal. Invalid
    versions compare as 0 (treat as no update)."""
    try:
        c = Version(current)
        n = Version(candidate)
    except InvalidVersion:
        return 0
    if n > c:
        return 1
    if n < c:
        return -1
    return 0


# ════════════════════════════════════════════════════════════════════════════
# NETWORKING — GITHUB API
# ════════════════════════════════════════════════════════════════════════════

def _http_get(url: str, *, accept: str = "application/vnd.github+json") -> Optional[bytes]:
    """Minimal HTTPS GET. Returns response body bytes or None on any error."""
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https":
        logger.debug("Refusing non-https URL: %s", url)
        return None
    if parsed.hostname not in (_GITHUB_API_HOST, _GITHUB_DOWNLOAD_HOST,
                               "objects.githubusercontent.com",
                               "codeload.github.com"):
        logger.debug("Refusing unknown host: %s", parsed.hostname)
        return None
    req = urllib.request.Request(
        url,
        headers={
            "Accept": accept,
            "User-Agent": _USER_AGENT,
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("ROW_BOT_UPDATER_TOKEN")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=_HTTP_TIMEOUT) as resp:  # nosec
            if resp.status == 200:
                return resp.read()
            logger.debug("GitHub HTTP %s for %s", resp.status, url)
            return None
    except urllib.error.HTTPError as exc:
        logger.debug("GitHub HTTPError %s for %s: %s", exc.code, url, exc.reason)
        return None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.debug("GitHub request failed for %s: %s", url, exc)
        return None


def _fetch_releases_payload(channel: str) -> Optional[list[dict[str, Any]]]:
    """Fetch the relevant release(s) for *channel*. Returns a list so the
    caller can iterate (stable → length 1, beta → up to 10)."""
    if channel == "stable":
        data = _http_get(_RELEASES_LATEST_URL)
        if not data:
            return None
        try:
            payload = json.loads(data.decode("utf-8"))
            return [payload] if isinstance(payload, dict) else None
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            logger.debug("Failed to parse stable release JSON: %s", exc)
            return None
    # beta: take top 10 releases (including pre-releases, excluding drafts)
    data = _http_get(f"{_RELEASES_URL}?per_page=10")
    if not data:
        return None
    try:
        payload = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        logger.debug("Failed to parse releases JSON: %s", exc)
        return None
    if not isinstance(payload, list):
        return None
    return [r for r in payload if isinstance(r, dict) and not r.get("draft")]


# ════════════════════════════════════════════════════════════════════════════
# CORE CHECK
# ════════════════════════════════════════════════════════════════════════════

def check_for_updates(*, force: bool = False) -> Optional[UpdateInfo]:
    """Poll GitHub for a newer release on the user's channel.

    Returns the UpdateInfo when an applicable newer release exists, else
    None. Never raises — all failures are swallowed and logged at DEBUG.
    Results are cached on ``UpdateState.available``.
    """
    st = get_update_state()
    now = datetime.now(timezone.utc)
    if not force and st.last_check:
        try:
            last = datetime.fromisoformat(st.last_check)
            if (now - last).total_seconds() < _CHECK_DEBOUNCE_SEC:
                logger.debug("Skipping update check — debounce (%s)", st.last_check)
                return st.available
        except ValueError:
            pass

    with _state_lock:
        st.last_check = now.isoformat()
        _save_state(st)

    releases = _fetch_releases_payload(st.channel)
    if releases is None:
        logger.debug("Update check: no network / rate-limited / parse failure")
        _notify()
        return st.available

    best: Optional[UpdateInfo] = None
    for r in releases:
        info = _parse_release(r, st.channel)
        if info is None:
            continue
        if st.channel == "stable" and info.is_prerelease:
            continue
        if compare_versions(__version__, info.version) <= 0:
            continue
        if info.version in st.skipped_versions:
            continue
        if best is None or compare_versions(best.version, info.version) < 0:
            best = info

    with _state_lock:
        st.last_success = now.isoformat()
        st.available = best
        _save_state(st)
    _notify()
    if best:
        logger.info("Update available: v%s (%s channel)", best.version, best.channel)
    else:
        logger.debug("No update available")
    return best


# ════════════════════════════════════════════════════════════════════════════
# SCHEDULER
# ════════════════════════════════════════════════════════════════════════════

_scheduler_thread: Optional[threading.Thread] = None
_scheduler_stop = threading.Event()


def start_update_scheduler() -> None:
    """Start the background poll loop. Idempotent. Silent on all failures."""
    global _scheduler_thread
    if _scheduler_thread is not None and _scheduler_thread.is_alive():
        return
    if is_dev_install():
        logger.info("Updater: dev install detected — scheduler disabled")
        return

    _scheduler_stop.clear()

    def _loop() -> None:
        # Startup delay so we don't compete with heavy init
        if _scheduler_stop.wait(_CHECK_STARTUP_DELAY_SEC):
            return
        while not _scheduler_stop.is_set():
            try:
                check_for_updates()
            except Exception:
                logger.debug("Updater scheduler tick failed", exc_info=True)
            if _scheduler_stop.wait(_CHECK_INTERVAL_SEC):
                return

    t = threading.Thread(target=_loop, name="row-bot-updater", daemon=True)
    t.start()
    _scheduler_thread = t
    logger.info("Updater scheduler started (channel=%s)",
                get_update_state().channel)


def stop_update_scheduler() -> None:
    _scheduler_stop.set()


# ════════════════════════════════════════════════════════════════════════════
# CONVENIENCE
# ════════════════════════════════════════════════════════════════════════════

def summary_for_status() -> dict[str, Any]:
    """Return a JSON-serializable summary for the row_bot_status tool."""
    st = get_update_state()
    info = st.available
    return {
        "current_version": __version__,
        "channel": st.channel,
        "auto_check": st.auto_check,
        "last_check": st.last_check,
        "last_success": st.last_success,
        "update_available": info is not None,
        "available_version": info.version if info else None,
        "available_notes_summary": info.notes_summary if info else None,
        "skipped_versions": list(st.skipped_versions),
        "dev_install": is_dev_install(),
    }
