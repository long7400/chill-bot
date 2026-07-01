import json
from types import SimpleNamespace

import row_bot.app_port as app_port
import row_bot.launcher as launcher
from row_bot.migration.row_bot_legacy_rebrand import LEGACY_RUNTIME_ENV_VARS

_LEGACY_PORT_ENV = next(name for name in LEGACY_RUNTIME_ENV_VARS if name.endswith("_PORT"))
_LEGACY_HOST_ENV = next(name for name in LEGACY_RUNTIME_ENV_VARS if name.endswith("_HOST"))
_LEGACY_DATA_ENV = next(name for name in LEGACY_RUNTIME_ENV_VARS if name.endswith("_DATA_DIR"))
_LEGACY_NATIVE_ENV = next(name for name in LEGACY_RUNTIME_ENV_VARS if name.endswith("_NATIVE"))


def test_get_app_port_defaults_and_validates_env():
    assert app_port.get_app_port(environ={}) == 8080
    assert app_port.get_app_port(environ={"ROW_BOT_PORT": "8123"}) == 8123
    assert app_port.get_app_port(environ={"ROW_BOT_PORT": "0"}) == 8080
    assert app_port.get_app_port(environ={"ROW_BOT_PORT": "70000"}) == 8080
    assert app_port.get_app_port(environ={"ROW_BOT_PORT": "not-a-port"}) == 8080
    assert app_port.get_app_port(environ={_LEGACY_PORT_ENV: "8123"}) == 8080


def test_launcher_selects_default_port_when_free(monkeypatch):
    checked_ports = []

    def fake_port_in_use(port, host="127.0.0.1"):
        checked_ports.append(port)
        return False

    monkeypatch.setattr(launcher, "_is_port_in_use", fake_port_in_use)
    monkeypatch.setattr(
        launcher,
        "_is_row_bot_server",
        lambda port, host="127.0.0.1": (_ for _ in ()).throw(AssertionError(f"unexpected identity probe: {port}")),
    )

    assert launcher._select_app_port(preferred=8080, max_tries=3) == (8080, False)
    assert checked_ports == [8080]


def test_launcher_reuses_existing_row_bot_on_default_port(monkeypatch):
    monkeypatch.setattr(launcher, "_is_port_in_use", lambda port, host="127.0.0.1": port == 8080)
    monkeypatch.setattr(launcher, "_is_row_bot_server", lambda port, host="127.0.0.1": port == 8080)

    assert launcher._select_app_port(preferred=8080, max_tries=3) == (8080, True)


def test_launcher_skips_foreign_ports_and_picks_next_free(monkeypatch):
    monkeypatch.setattr(launcher, "_is_port_in_use", lambda port, host="127.0.0.1": port in {8080, 8081})
    monkeypatch.setattr(launcher, "_is_row_bot_server", lambda port, host="127.0.0.1": False)

    assert launcher._select_app_port(preferred=8080, max_tries=4) == (8082, False)


def test_run_direct_reuses_existing_server_without_child_exit_check(monkeypatch):
    captured = {"wait_called": False}
    args = SimpleNamespace(no_ollama=True, port=8080, host=None, no_open=True)

    monkeypatch.setattr(launcher, "_select_app_port", lambda preferred: (preferred, True))
    monkeypatch.setattr(
        launcher,
        "_wait_for_server",
        lambda port, server=None: captured.__setitem__("wait_called", True),
    )

    launcher._run_direct(args)

    assert captured["wait_called"] is False


def test_launcher_skips_ollama_autostart_for_provider_model(monkeypatch, tmp_path):
    (tmp_path / "model_settings.json").write_text(
        json.dumps({"model": "model:codex:gpt-5.5"}),
        encoding="utf-8",
    )
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path))
    monkeypatch.delenv("ROW_BOT_AUTO_START_OLLAMA", raising=False)
    monkeypatch.setattr(
        launcher,
        "_start_ollama",
        lambda: (_ for _ in ()).throw(AssertionError("should not start Ollama")),
    )

    assert launcher._should_auto_start_ollama() is False
    launcher._maybe_start_ollama()


def test_launcher_starts_ollama_for_saved_local_model(monkeypatch, tmp_path):
    (tmp_path / "model_settings.json").write_text(
        json.dumps({"model": "model:ollama:qwen3:14b"}),
        encoding="utf-8",
    )
    calls = []
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path))
    monkeypatch.delenv("ROW_BOT_AUTO_START_OLLAMA", raising=False)
    monkeypatch.setattr(launcher, "_start_ollama", lambda: calls.append("start"))

    assert launcher._should_auto_start_ollama() is True
    launcher._maybe_start_ollama()
    assert calls == ["start"]


def test_row_bot_process_passes_selected_port_to_app(monkeypatch, tmp_path):
    captured = {}

    class _FakePopen:
        pid = 4242

        def poll(self):
            return None

    def _fake_popen(cmd, **kwargs):
        captured["cmd"] = cmd
        captured.update(kwargs)
        return _FakePopen()

    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(launcher.subprocess, "Popen", _fake_popen)
    monkeypatch.delenv(_LEGACY_PORT_ENV, raising=False)
    monkeypatch.delenv(_LEGACY_HOST_ENV, raising=False)

    process = launcher._RowBotProcess(port=8125, host="127.0.0.1")
    process.start()
    process._close_log_handle()

    assert captured["env"][app_port.ROW_BOT_PORT_ENV] == "8125"
    assert captured["env"][app_port.ROW_BOT_HOST_ENV] == "127.0.0.1"
    assert _LEGACY_DATA_ENV not in captured["env"]
    assert _LEGACY_PORT_ENV not in captured["env"]
    assert _LEGACY_HOST_ENV not in captured["env"]
    assert _LEGACY_NATIVE_ENV not in captured["env"]
    assert "ROW_BOT_NATIVE" not in captured["env"]
    assert captured["cmd"][-1].endswith("app.py")


def test_row_bot_process_stop_closes_parent_log_handle(monkeypatch, tmp_path):
    captured = {}

    class _FakePopen:
        pid = 4242

        def __init__(self):
            self._alive = True

        def poll(self):
            return None if self._alive else 0

        def terminate(self):
            self._alive = False

        def wait(self, timeout=None):
            self._alive = False
            return 0

        def kill(self):
            self._alive = False

    def _fake_popen(cmd, **kwargs):
        captured.update(kwargs)
        return _FakePopen()

    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(launcher.subprocess, "Popen", _fake_popen)

    process = launcher._RowBotProcess(port=8125, host="127.0.0.1")
    process.start()
    log_handle = captured["stdout"]

    assert not log_handle.closed

    process.stop()

    assert process._log_handle is None
    assert log_handle.closed
