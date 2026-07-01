"""Phase 3 security gate — unit tests for the loopback + CSRF helpers.

The full middleware loop (loopback reject, CSRF accept/reject, cross-origin) is
covered in test_web_console_shell.py via httpx.ASGITransport.
"""

from __future__ import annotations

from row_bot.web import security


def test_loopback_accepts_loopback_ranges():
    for host in ("127.0.0.1", "127.5.6.7", "::1"):
        assert security.is_loopback_peer(host) is True


def test_loopback_rejects_non_loopback():
    # Private / link-local / public are all non-loopback → denied.
    for host in ("8.8.8.8", "10.0.0.1", "169.254.169.254", "192.168.1.1"):
        assert security.is_loopback_peer(host) is False


def test_loopback_fails_closed_on_non_ip_or_empty():
    # request.client.host is normally an IP; anything else is untrusted.
    for host in ("localhost", "", None, "not-an-ip", "evil.example"):
        assert security.is_loopback_peer(host) is False


def test_csrf_tokens_are_unique_and_long():
    a = security.new_csrf_token()
    b = security.new_csrf_token()
    assert a != b
    assert len(a) > 20 and len(b) > 20


def test_ensure_csrf_is_idempotent_per_session():
    session: dict = {}
    first = security.ensure_csrf(session)
    second = security.ensure_csrf(session)
    assert first == second
    assert session[security.CSRF_SESSION_KEY] == first


def test_ensure_csrf_seeds_empty_session():
    session: dict = {}
    token = security.ensure_csrf(session)
    assert token
    assert security.CSRF_SESSION_KEY in session
