"""Unified notification system — desktop alerts, sounds, and in-app toasts.

All background subsystems (workflows, timers) call ``notify()`` to fire
an immediate desktop notification + sound, and queue a toast message for
the next Streamlit rerun.
"""

from __future__ import annotations

import logging
import pathlib
import queue
import subprocess
import sys
import atexit
import threading

from row_bot.runtime_paths import sounds_dir

logger = logging.getLogger(__name__)

# ── Toast queue (thread-safe) ────────────────────────────────────────────────
# Background threads push messages here; the Streamlit render loop drains them.
_toast_queue: queue.Queue[dict] = queue.Queue()

# Keep fire-and-forget notification helpers alive until they exit.  Dropping a
# running Popen object emits ResourceWarning on Python 3.14, which also masks
# real test failures when warnings are treated as errors.
_process_lock = threading.Lock()
_notification_processes: set[subprocess.Popen] = set()

# ── Sound files ──────────────────────────────────────────────────────────────
_SOUNDS_DIR = sounds_dir()
_SOUND_MAP: dict[str, pathlib.Path] = {
    "workflow": _SOUNDS_DIR / "workflow.wav",
    "timer": _SOUNDS_DIR / "timer.wav",
}


def notify(
    title: str,
    message: str,
    sound: str = "default",
    icon: str = "🔔",
    toast_type: str = "positive",
) -> None:
    """Fire a notification through all channels.

    Parameters
    ----------
    title : str
        Notification title (shown in desktop toast and plyer).
    message : str
        Notification body text.
    sound : str
        Sound key: ``"workflow"``, ``"timer"``, or ``"default"``
        (falls back to Windows system beep).
    icon : str
        Emoji prefix for the Streamlit ``st.toast()`` message.
    """
    from datetime import datetime
    timestamp = datetime.now().strftime("%I:%M %p")
    try:
        from row_bot.buddy.events import BuddyEventType, emit_buddy_event
        emit_buddy_event(
            BuddyEventType.NOTIFICATION,
            source="notifications",
            payload={"title": title, "message": message, "label": title},
        )
    except Exception:
        logger.debug("Buddy notification event failed", exc_info=True)

    # 1. Desktop notification (plyer) — immediate
    _desktop_notify(title, f"{message} ({timestamp})")

    # 2. Sound — immediate, non-blocking
    _play_sound(sound)

    # 3. Queue toast for next Streamlit rerun
    _toast_queue.put({"icon": icon, "message": f"{message} ({timestamp})",
                      "toast_type": toast_type})


def drain_toasts() -> list[dict]:
    """Drain all pending toast messages (called by the Streamlit render loop).

    Returns a list of ``{"icon": str, "message": str}`` dicts.
    """
    toasts: list[dict] = []
    while True:
        try:
            toasts.append(_toast_queue.get_nowait())
        except queue.Empty:
            break
    return toasts


# ── Internal helpers ─────────────────────────────────────────────────────────

def _prune_notification_processes() -> None:
    with _process_lock:
        finished = [proc for proc in _notification_processes if proc.poll() is not None]
        for proc in finished:
            try:
                proc.wait(timeout=0)
            except Exception:
                pass
            _notification_processes.discard(proc)


def _spawn_notification_process(args: list[str]) -> None:
    _prune_notification_processes()
    proc = subprocess.Popen(
        args,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
    )
    with _process_lock:
        _notification_processes.add(proc)


def _cleanup_notification_processes() -> None:
    with _process_lock:
        processes = list(_notification_processes)
        _notification_processes.clear()
    for proc in processes:
        if proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=0.5)
            except Exception:
                try:
                    proc.kill()
                    proc.wait(timeout=0.5)
                except Exception:
                    pass
        else:
            try:
                proc.wait(timeout=0)
            except Exception:
                pass


atexit.register(_cleanup_notification_processes)

def _desktop_notify(title: str, message: str) -> None:
    """Show a desktop notification via plyer (Windows) or osascript (macOS)."""
    if sys.platform == "darwin":
        # macOS: use native osascript — avoids pyobjus dependency
        try:
            safe_title = title.replace('"', '\\"')
            safe_msg   = message.replace('"', '\\"')
            _spawn_notification_process(
                [
                    "osascript",
                    "-e",
                    f'display notification "{safe_msg}" with title "{safe_title}"',
                ]
            )
            return
        except Exception:
            pass
    try:
        from plyer import notification
        # Windows balloon tips limit message to 256 chars
        if len(message) > 253:
            message = message[:253] + "…"
        notification.notify(
            title=title,
            message=message,
            app_name="Row-Bot",
            timeout=15,
        )
    except Exception:
        logger.debug("Desktop notification failed (non-fatal)")


def _play_sound(sound: str) -> None:
    """Play a notification sound asynchronously."""
    try:
        wav_path = _SOUND_MAP.get(sound)

        if sys.platform == "win32":
            import winsound
            if wav_path and wav_path.exists():
                winsound.PlaySound(
                    str(wav_path),
                    winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT,
                )
            else:
                # Fallback: Windows system asterisk sound
                winsound.PlaySound("SystemAsterisk", winsound.SND_ALIAS | winsound.SND_ASYNC)

        elif sys.platform == "darwin":
            if wav_path and wav_path.exists():
                _spawn_notification_process(["afplay", str(wav_path)])
            else:
                # Fallback: macOS built-in Glass sound
                _spawn_notification_process(["afplay", "/System/Library/Sounds/Glass.aiff"])

        else:
            # Linux — use aplay (ALSA utils) if available
            if wav_path and wav_path.exists():
                _spawn_notification_process(["aplay", "-q", str(wav_path)])

    except Exception:
        logger.debug("Sound playback failed (non-fatal)")
