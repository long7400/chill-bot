"""Row-Bot UI â€” shared application state.

Contains the singleton ``AppState``, the per-thread ``GenerationState``
dataclass, the global
``_active_generations`` registry.

Every UI module receives these objects as explicit parameters â€” no hidden
closure captures.
"""

from __future__ import annotations

import threading
import queue
from dataclasses import dataclass, field
from typing import Any

from row_bot.models import get_current_model, get_user_context_size
from row_bot.vision import VisionService
from row_bot.tools.vision_tool import set_vision_service
from row_bot.approval_policy import DEFAULT_APPROVAL_MODE


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# SHARED APPLICATION STATE (module-level singleton)
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

class AppState:
    """Shared backend state â€” lives for the lifetime of the server process."""

    def __init__(self) -> None:
        self.thread_id: str | None = None
        self.thread_name: str | None = None
        self.thread_model_override: str = ""  # cloud model override for current thread
        self.thread_approval_mode: str = DEFAULT_APPROVAL_MODE
        self.messages: list[dict] = []
        self.current_model: str = get_current_model()
        self.context_size: int = get_user_context_size()
        self.is_generating: bool = False
        self.stop_event: threading.Event = threading.Event()
        self.pending_interrupt: dict | None = None
        self.show_onboarding: bool = False  # set by helpers._is_first_run()
        self.open_setup_center_on_next_load: bool = False
        self.vision_service = VisionService()
        set_vision_service(self.vision_service)
        self.attached_data_cache: dict[str, bytes] = {}
        self.preferred_home_tab: str | None = None  # tab to select on next rebuild
        # Per-thread message cache â€” avoids reading the LangGraph checkpoint
        # on every thread switch.  Keys are thread_ids; values are the
        # hydrated ``messages`` lists.  ``message_cache_dirty`` marks
        # threads whose checkpoint has been written to by a background
        # task (memory extraction, dream cycle, detached run finalize,
        # summarization) and therefore MUST be re-read on next select.
        self.message_cache: dict[str, list[dict]] = {}
        self.message_cache_dirty: set[str] = set()

    # â”€â”€ Message-cache helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    def cache_active_messages(self) -> None:
        """Snapshot ``self.messages`` into the per-thread cache."""
        tid = self.thread_id
        if tid:
            self.message_cache[tid] = list(self.messages)
            self.message_cache_dirty.discard(tid)

    def invalidate_thread_cache(self, thread_id: str | None) -> None:
        """Drop a cached thread (e.g. on delete)."""
        if not thread_id:
            return
        self.message_cache.pop(thread_id, None)
        self.message_cache_dirty.discard(thread_id)

    def mark_thread_dirty(self, thread_id: str | None) -> None:
        """Mark a thread's cache stale so the next select re-reads
        the checkpoint.  Safe to call with ``None`` / unknown ids."""
        if thread_id and thread_id in self.message_cache:
            self.message_cache_dirty.add(thread_id)


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
# PER-THREAD GENERATION STATE
# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

@dataclass
class GenerationState:
    """Tracks an in-flight generation for one thread.

    Allows concurrent streaming across multiple threads.  The consumer
    task checks ``detached`` before every UI update â€” when the user
    switches away, UI writes stop but accumulation continues so the
    response is ready when the user switches back.
    """
    thread_id: str
    q: queue.Queue
    stop_event: threading.Event
    config: dict
    enabled_tools: list
    # Accumulated output
    accumulated: str = ""
    thinking_text: str = ""
    tool_results: list = field(default_factory=list)
    pending_tools: dict = field(default_factory=dict)
    chart_data: list = field(default_factory=list)
    captured_images: list = field(default_factory=list)
    captured_images_persist: list = field(default_factory=list)
    captured_videos: list = field(default_factory=list)
    captured_videos_persist: list = field(default_factory=list)
    browser_step_count: int = 0
    interrupt_data: Any = None
    interrupt_rendered: bool = False
    status: str = "streaming"  # streaming | done | error | stopped
    error: str = ""
    # Consumer tracking
    first_content: bool = False
    thinking_collapsed: bool = False
    # UI attachment â€” set to None when detached
    detached: bool = False
    assistant_md: Any = None
    thinking_label: Any = None
    thinking_md: Any = None
    thinking_expansion: Any = None
    thinking_code: Any = None
    tool_col: Any = None
    wrapper: Any = None


# Global registry of active generations keyed by thread_id
_active_generations: dict[str, GenerationState] = {}


# â”€â”€ Startup gate â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
startup_ready = False
startup_status = "Startingâ€¦"
startup_warnings: list[str] = []  # toast messages queued during startup


# â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
