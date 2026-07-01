"""Regression tests for ROW_BOT_HOST-aware console client operations.

The launcher (parent process) must use ROW_BOT_HOST for its own client-side
operations (ping probe, port-in-use probe, printed/opened URL) so a non-default
bind does not defeat reuse detection or print/open the wrong address. These
tests do not touch the network: probes are monkeypatched to capture the target
host/URL.
"""

from __future__ import annotations

from types import SimpleNamespace

import row_bot.launcher as launcher
from row_bot.app_port import ROW_BOT_HOST_ENV
from row_bot.brand import APP_PING_ID


def test_resolve_console_host_defaults_when_unset(monkeypatch):
    monkeypatch.delenv(ROW_BOT_HOST_ENV, raising=False)
    assert launcher._resolve_console_host() == "127.0.0.1"


def test_resolve_console_host_empty_falls_back(monkeypatch):
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "   ")
    assert launcher._resolve_console_host() == "127.0.0.1"


def test_resolve_console_host_returns_non_loopback_ip(monkeypatch):
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "192.168.1.10")
    assert launcher._resolve_console_host() == "192.168.1.10"


def test_resolve_console_host_ipv6_literal(monkeypatch):
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "::1")
    assert launcher._resolve_console_host() == "::1"


def test_resolve_console_host_invalid_falls_back(monkeypatch):
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "not a host")
    assert launcher._resolve_console_host() == "127.0.0.1"


def test_client_host_substitutes_wildcard():
    assert launcher._client_host("0.0.0.0") == "127.0.0.1"
    assert launcher._client_host("::") == "::1"
    # Non-wildcard passes through unchanged.
    assert launcher._client_host("192.168.1.10") == "192.168.1.10"
    assert launcher._client_host("127.0.0.1") == "127.0.0.1"


def test_console_url_brackets_ipv6():
    assert launcher._console_url("127.0.0.1", 8080) == "http://127.0.0.1:8080"
    assert launcher._console_url("::1", 8080) == "http://[::1]:8080"
    assert launcher._console_url("::1", 8080, "/api/launcher-ping") == "http://[::1]:8080/api/launcher-ping"
    assert launcher._console_url("192.168.1.10", 9000) == "http://192.168.1.10:9000"


def test_is_row_bot_server_pings_resolved_host(monkeypatch):
    """When ROW_BOT_HOST is a non-loopback IP, the ping URL must target it."""
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "192.168.1.10")

    captured = {}

    class _FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def read(self, limit=-1):
            return APP_PING_ID.encode("utf-8")

    def _fake_urlopen(url, timeout=None):
        captured["url"] = url
        captured["timeout"] = timeout
        return _FakeResponse()

    monkeypatch.setattr(launcher.urllib.request, "urlopen", _fake_urlopen)

    host = launcher._resolve_console_host()
    assert launcher._is_row_bot_server(8080, host=host) is True
    assert captured["url"] == "http://192.168.1.10:8080/api/launcher-ping"


def test_is_row_bot_server_brackets_ipv6_ping(monkeypatch):
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "::1")

    captured = {}

    class _FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def read(self, limit=-1):
            return APP_PING_ID.encode("utf-8")

    monkeypatch.setattr(
        launcher.urllib.request,
        "urlopen",
        lambda url, timeout=None: captured.__setitem__("url", url) or _FakeResponse(),
    )

    host = launcher._resolve_console_host()
    assert launcher._is_row_bot_server(8080, host=host) is True
    assert captured["url"] == "http://[::1]:8080/api/launcher-ping"


def test_select_app_port_uses_wildcard_loopback_substitution(monkeypatch):
    """ROW_BOT_HOST=0.0.0.0 -> probes must target 127.0.0.1, not 0.0.0.0."""
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "0.0.0.0")

    probed_hosts = []

    def fake_port_in_use(port, host="127.0.0.1"):
        probed_hosts.append(host)
        return True  # force identity probe path

    monkeypatch.setattr(launcher, "_is_port_in_use", fake_port_in_use)
    monkeypatch.setattr(launcher, "_is_row_bot_server", lambda port, host="127.0.0.1": True)

    port, reused = launcher._select_app_port(preferred=8080, max_tries=3)
    assert (port, reused) == (8080, True)
    assert all(h == "127.0.0.1" for h in probed_hosts), probed_hosts


def test_select_app_port_defaults_to_loopback_when_host_unset(monkeypatch):
    monkeypatch.delenv(ROW_BOT_HOST_ENV, raising=False)

    probed_hosts = []

    def fake_port_in_use(port, host="127.0.0.1"):
        probed_hosts.append(host)
        return False

    monkeypatch.setattr(launcher, "_is_port_in_use", fake_port_in_use)
    monkeypatch.setattr(launcher, "_is_row_bot_server", lambda port, host="127.0.0.1": False)

    assert launcher._select_app_port(preferred=8080, max_tries=3) == (8080, False)
    assert probed_hosts == ["127.0.0.1"]


def test_run_direct_prints_resolved_client_host_when_reused(monkeypatch, capsys):
    """Reused-server print must use the resolved client host, not a hardcoded
    127.0.0.1, when ROW_BOT_HOST is set to a non-loopback IP."""
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "192.168.1.10")
    monkeypatch.setattr(launcher, "_select_app_port", lambda preferred: (preferred, True))

    args = SimpleNamespace(no_ollama=True, port=8080, host=None, no_open=True)
    launcher._run_direct(args)

    captured = capsys.readouterr()
    assert "http://192.168.1.10:8080" in captured.out
    # Sanity: the loopback default must not appear once a real host is set.
    assert "http://127.0.0.1:8080" not in captured.out


def test_run_direct_prints_loopback_for_wildcard_bind(monkeypatch, capsys):
    """ROW_BOT_HOST=0.0.0.0 -> printed URL uses 127.0.0.1 (wildcard -> loopback)."""
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "0.0.0.0")
    monkeypatch.setattr(launcher, "_select_app_port", lambda preferred: (preferred, True))

    args = SimpleNamespace(no_ollama=True, port=8080, host=None, no_open=True)
    launcher._run_direct(args)

    captured = capsys.readouterr()
    assert "http://127.0.0.1:8080" in captured.out
    assert "0.0.0.0" not in captured.out


def test_run_direct_opens_resolved_client_host(monkeypatch):
    """webbrowser.open must receive the resolved client host URL."""
    monkeypatch.setenv(ROW_BOT_HOST_ENV, "192.168.1.10")
    monkeypatch.setattr(launcher, "_select_app_port", lambda preferred: (preferred, False))
    monkeypatch.setattr(launcher, "_maybe_start_ollama", lambda *, no_ollama=False: None)

    class _FakeServer:
        def __init__(self):
            self._alive = True

        def start(self):
            pass

        def poll(self):
            # Exit the serve loop after the first iteration.
            if self._alive:
                self._alive = False
                return None
            return 0

        def stop(self):
            pass

    fake_server = _FakeServer()
    monkeypatch.setattr(launcher, "_RowBotProcess", lambda port, host: fake_server)
    monkeypatch.setattr(launcher, "_wait_for_server", lambda port, server=None, host="127.0.0.1": True)

    opened = []
    import webbrowser as _wb

    monkeypatch.setattr(_wb, "open", lambda url: opened.append(url))

    args = SimpleNamespace(no_ollama=True, port=8080, host=None, no_open=False)
    launcher._run_direct(args)

    assert opened == ["http://192.168.1.10:8080"]


def test_wait_for_server_passes_host_to_ping(monkeypatch):
    """_wait_for_server must thread host into the identity ping."""
    pinged = []

    def fake_is_row_bot_server(port, host="127.0.0.1", timeout=0.25):
        pinged.append((host, port, timeout))
        return True

    monkeypatch.setattr(launcher, "_is_row_bot_server", fake_is_row_bot_server)

    assert launcher._wait_for_server(8123, host="192.168.1.10", timeout=1.0) is True
    assert pinged and pinged[0][0] == "192.168.1.10"


def test_ollama_probe_still_uses_loopback():
    """Ollama daemon checks MUST stay on 127.0.0.1 (separate service)."""
    import inspect

    src = inspect.getsource(launcher._is_ollama_running)
    assert "127.0.0.1" in src
    assert "create_connection" not in src  # unchanged AF_INET path
