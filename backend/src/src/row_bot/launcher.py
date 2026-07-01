"""Server launcher for the Row-Bot admin console.

The product no longer ships a desktop/native shell. This launcher only starts
the admin server (a plain Starlette/uvicorn app), reuses an existing Row-Bot
server when possible, and keeps a few operational recovery commands for local
data repair.
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import logging
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from collections.abc import Mapping
from pathlib import Path

from row_bot.app_port import DEFAULT_APP_PORT, ROW_BOT_HOST_ENV, ROW_BOT_PORT_ENV, parse_app_port
from row_bot.brand import APP_AUTO_START_OLLAMA_ENV, APP_DISPLAY_NAME, APP_PING_ID
from row_bot.data_paths import get_memory_db_path, get_tasks_db_path, get_threads_db_path, get_row_bot_data_dir

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logger = logging.getLogger(__name__)

_LAUNCH_STARTED = time.perf_counter()
_LAUNCH_SESSION_ID = os.environ.get("ROW_BOT_LAUNCH_SESSION_ID") or uuid.uuid4().hex
_PORT = DEFAULT_APP_PORT
_OLLAMA_PORT = 11434
_OLLAMA_AUTOSTART_ENV = APP_AUTO_START_OLLAMA_ENV
# Default client-facing host for the admin console. Preserved exactly when
# ROW_BOT_HOST is unset so the default case behaves identically to before.
_DEFAULT_CONSOLE_HOST = "127.0.0.1"
# Wildcard bind addresses must not be used as client connect targets
# (connecting to 0.0.0.0 / :: is undefined across platforms). The server bound
# to a wildcard IS reachable via loopback from the same host, so substitute the
# matching loopback address for client-side ping/print/open operations.
_WILDCARD_TO_LOOPBACK = {"0.0.0.0": "127.0.0.1", "::": "::1"}


def _resolve_console_host(environ: Mapping[str, str] | None = None) -> str:
    """Return the admin console host the launcher should target for its own
    client operations (ping probe, port-in-use probe, printed/opened URL).

    Reads ROW_BOT_HOST from the environment, defaulting to 127.0.0.1 when unset
    or empty so the default behavior is unchanged. Invalid input falls back to
    127.0.0.1 with a warning rather than raising.
    """
    env = os.environ if environ is None else environ
    raw = (env.get(ROW_BOT_HOST_ENV) or "").strip()
    if not raw:
        return _DEFAULT_CONSOLE_HOST
    try:
        ipaddress.ip_address(raw)
    except ValueError:
        # Not an IP literal; accept as a hostname only if it is non-empty and
        # free of whitespace/control characters (already stripped above).
        if raw and not any(ch.isspace() for ch in raw):
            return raw
        logger.warning("Invalid %s value %r; falling back to %s", ROW_BOT_HOST_ENV, raw, _DEFAULT_CONSOLE_HOST)
        return _DEFAULT_CONSOLE_HOST
    return raw


def _client_host(resolved: str) -> str:
    """Return a host safe to use as a client connect target.

    Wildcard binds (0.0.0.0 / ::) are replaced with the matching loopback
    address; everything else passes through unchanged.
    """
    return _WILDCARD_TO_LOOPBACK.get(resolved, resolved)


def _format_host_for_url(host: str) -> str:
    """Bracket IPv6 literals for use in a URL; leave IPv4/hostname as-is."""
    if ":" in host and not host.startswith("["):
        return f"[{host}]"
    return host


def _console_url(host: str, port: int, path: str = "") -> str:
    """Build a console URL with correct IPv6 bracketing."""
    url = f"http://{_format_host_for_url(host)}:{port}"
    return f"{url}{path}" if path else url


def _launch_event(event: str, **fields) -> None:
    elapsed_ms = (time.perf_counter() - _LAUNCH_STARTED) * 1000.0
    compact = " ".join(
        f"{key}={value}"
        for key, value in {**fields, "session": _LAUNCH_SESSION_ID}.items()
        if value is not None
    )
    logger.info("launcher.%s elapsed_ms=%.1f%s%s", event, elapsed_ms, " " if compact else "", compact)


def _read_json_file(path: Path) -> dict:
    try:
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except Exception:
        logger.debug("Could not read launcher settings from %s", path, exc_info=True)
    return {}


def _model_ref_requires_ollama(model_name: str | None) -> bool:
    value = str(model_name or "").strip()
    if not value:
        return False
    if value.startswith("model:"):
        parts = value.split(":", 2)
        return len(parts) >= 3 and parts[1].strip().lower() in {"ollama", "local"}
    lowered = value.lower()
    if lowered.startswith("gpt-oss"):
        return True
    cloud_prefixes = ("gpt-", "o1", "o3", "o4", "chatgpt-", "claude", "gemini", "grok", "minimax")
    if lowered.startswith(cloud_prefixes):
        return False
    cloud_provider_slugs = (
        "openai/", "anthropic/", "google/", "google-ai/", "xai/", "x-ai/",
        "minimax/", "openrouter/", "codex/", "chatgpt/",
    )
    if lowered.startswith(cloud_provider_slugs):
        return False
    return True


def _should_auto_start_ollama() -> bool:
    override = os.environ.get(_OLLAMA_AUTOSTART_ENV)
    if override is not None:
        return override.strip().lower() in {"1", "true", "yes", "on"}

    data_dir = get_row_bot_data_dir()
    if _model_ref_requires_ollama(_read_json_file(data_dir / "model_settings.json").get("model")):
        return True
    vision_settings = data_dir / "vision_settings.json"
    if vision_settings.exists() and _model_ref_requires_ollama(_read_json_file(vision_settings).get("model")):
        return True
    return False


def _is_ollama_running() -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(1)
        return sock.connect_ex(("127.0.0.1", _OLLAMA_PORT)) == 0


def _start_ollama() -> None:
    if _is_ollama_running():
        return
    try:
        subprocess.Popen(["ollama", "serve"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        logger.info("Started Ollama daemon")
    except FileNotFoundError:
        logger.info("Ollama is not installed; skipping auto-start")
    except Exception as exc:
        logger.warning("Could not start Ollama: %s", exc)


def _maybe_start_ollama(*, no_ollama: bool = False) -> None:
    if no_ollama:
        logger.info("Skipping Ollama auto-start (--no-ollama)")
        return
    if _should_auto_start_ollama():
        _start_ollama()


def _is_port_in_use(port: int = _PORT, host: str = _DEFAULT_CONSOLE_HOST) -> bool:
    try:
        with socket.create_connection((host, port), timeout=0.25):
            return True
    except OSError:
        return False


def _is_row_bot_server(port: int, host: str = _DEFAULT_CONSOLE_HOST, timeout: float = 0.25) -> bool:
    try:
        with urllib.request.urlopen(_console_url(host, port, "/api/launcher-ping"), timeout=timeout) as response:
            body = response.read(512).decode("utf-8", errors="replace").lower()
        return response.status == 200 and APP_PING_ID in body
    except Exception:
        return False


def _select_app_port(preferred: int = _PORT, max_tries: int = 50) -> tuple[int, bool]:
    client_host = _client_host(_resolve_console_host())
    for offset in range(max_tries):
        port = preferred + offset
        if not _is_port_in_use(port, host=client_host):
            return port, False
        if _is_row_bot_server(port, host=client_host):
            return port, True
    raise RuntimeError(f"No free {APP_DISPLAY_NAME} port found starting at {preferred}")


class _RowBotProcess:
    def __init__(self, port: int = _PORT, host: str | None = None):
        self.port = port
        self.host = host
        self.proc: subprocess.Popen | None = None
        self._log_handle = None

    def start(self) -> None:
        env = os.environ.copy()
        env[ROW_BOT_PORT_ENV] = str(self.port)
        if self.host:
            env[ROW_BOT_HOST_ENV] = self.host
        for key in tuple(env):
            if key.startswith("THOTH_"):
                env.pop(key, None)
        app_path = Path(__file__).resolve().parents[2] / "app.py"
        log_path = get_row_bot_data_dir() / "row_bot_app.log"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        self._log_handle = log_path.open("a", encoding="utf-8")
        self.proc = subprocess.Popen(
            [sys.executable, str(app_path)],
            env=env,
            stdout=self._log_handle,
            stderr=subprocess.STDOUT,
            cwd=str(app_path.parent),
        )
        _launch_event("server_started", port=self.port, pid=self.proc.pid, log=log_path)

    def poll(self) -> int | None:
        return self.proc.poll() if self.proc else None

    def stop(self) -> None:
        proc = self.proc
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
        self._close_log_handle()

    def _close_log_handle(self) -> None:
        if self._log_handle is not None:
            self._log_handle.close()
            self._log_handle = None


def _wait_for_server(
    port: int = _PORT,
    timeout: float | None = None,
    server: _RowBotProcess | None = None,
    host: str = _DEFAULT_CONSOLE_HOST,
) -> bool:
    deadline = time.monotonic() + (timeout or 120.0)
    while time.monotonic() < deadline:
        if server is not None and server.poll() is not None:
            return False
        if _is_row_bot_server(port, host=host, timeout=1.0):
            return True
        time.sleep(0.5)
    return False


def _run_direct(args: argparse.Namespace) -> None:
    preferred = parse_app_port(args.port, default=_PORT)
    client_host = _client_host(_resolve_console_host())
    port, reused = _select_app_port(preferred)
    if reused:
        print(f"{APP_DISPLAY_NAME} admin console is already running at {_console_url(client_host, port)}")
        return
    _maybe_start_ollama(no_ollama=args.no_ollama)
    server = _RowBotProcess(port=port, host=args.host)
    server.start()
    try:
        if not _wait_for_server(port, server=server, host=client_host):
            raise RuntimeError(f"{APP_DISPLAY_NAME} admin server did not become ready on port {port}")
        print(f"{APP_DISPLAY_NAME} admin console running at {_console_url(client_host, port)}")
        if args.no_open:
            while server.poll() is None:
                time.sleep(1)
        else:
            import webbrowser

            webbrowser.open(_console_url(client_host, port))
            while server.poll() is None:
                time.sleep(1)
    except KeyboardInterrupt:
        logger.info("Interrupted; stopping admin server")
    finally:
        server.stop()


def _timestamp() -> str:
    return time.strftime("%Y%m%d-%H%M%S")


def _backup_family(path: Path, backup_dir: Path) -> list[tuple[Path, Path]]:
    backup_dir.mkdir(parents=True, exist_ok=True)
    backups: list[tuple[Path, Path]] = []
    for candidate in (path, Path(str(path) + "-wal"), Path(str(path) + "-shm")):
        if candidate.exists():
            target = backup_dir / candidate.name
            shutil.move(str(candidate), str(target))
            backups.append((candidate, target))
    return backups


def _reset_tasks_db() -> int:
    backup_dir = get_row_bot_data_dir() / "backups" / f"tasks-reset-{_timestamp()}"
    backup_dir.mkdir(parents=True, exist_ok=True)
    backups = _backup_family(get_tasks_db_path(), backup_dir)
    print(f"Backed up {len(backups)} task DB file(s) to {backup_dir}")
    return 0


def _reset_all_local_dbs() -> int:
    backup_dir = get_row_bot_data_dir() / "backups" / f"db-reset-{_timestamp()}"
    backup_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    for path in (get_threads_db_path(), get_tasks_db_path(), get_memory_db_path()):
        count += len(_backup_family(path, backup_dir))
    print(f"Backed up {count} DB file(s) to {backup_dir}")
    return 0


def _restore_data(selector: str | None = None) -> int:
    backup_root = get_row_bot_data_dir() / "backups"
    if not backup_root.exists():
        print("No backups found")
        return 1
    candidates = sorted((p for p in backup_root.iterdir() if p.is_dir()), reverse=True)
    if selector:
        candidates = [p for p in candidates if selector in p.name]
    if not candidates:
        print("No matching backup found")
        return 1
    selected = candidates[0]
    restored = 0
    for source in selected.iterdir():
        if source.name.startswith("threads.db"):
            target = get_threads_db_path().with_name(source.name)
        elif source.name.startswith("tasks.db"):
            target = get_tasks_db_path().with_name(source.name)
        elif source.name.startswith("memory.db"):
            target = get_memory_db_path().with_name(source.name)
        else:
            continue
        shutil.copy2(source, target)
        restored += 1
    print(f"Restored {restored} file(s) from {selected}")
    return 0 if restored else 1


def _build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=f"Launch the {APP_DISPLAY_NAME} admin console")
    parser.add_argument("--port", default=str(_PORT), help="Port for the admin server")
    parser.add_argument("--host", default=None, help="Optional host for the admin server")
    parser.add_argument("--no-open", action="store_true", help="Do not open a browser after server start")
    parser.add_argument("--no-ollama", action="store_true", help="Skip best-effort Ollama auto-start")
    parser.add_argument("--reset-tasks-db", action="store_true", help="Backup and remove the local tasks database")
    parser.add_argument("--reset-db", action="store_true", help="Backup and remove local thread/task/memory databases")
    parser.add_argument("--restore-data", nargs="?", const="latest", help="Restore local DB files from the newest matching backup")
    return parser


def main(argv: list[str] | None = None) -> None:
    _launch_event("process_start", pid=os.getpid(), python=sys.executable, cwd=os.getcwd())
    args = _build_arg_parser().parse_args(argv)
    if args.reset_tasks_db:
        raise SystemExit(_reset_tasks_db())
    if args.reset_db:
        raise SystemExit(_reset_all_local_dbs())
    if args.restore_data is not None:
        selector = None if args.restore_data == "latest" else args.restore_data
        raise SystemExit(_restore_data(selector))
    _run_direct(args)


if __name__ == "__main__":
    main()
