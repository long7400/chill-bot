"""Phase 6c Accounts — GitHub PAT, Google combined auth, X credentials.
Masking (S3), env allowlist, async auth/upload (token paths redirected to tmp so
real tokens are never touched), CSRF on writes. X Authenticate is intentionally
NOT under test (deferred — red-team #14 state-validation gap).
"""

from __future__ import annotations

import asyncio
import pathlib
import re
import types

import httpx
import pytest
from starlette.applications import Starlette

from row_bot.web import register
from row_bot.web.views import accounts

_CSRF_RE = re.compile(r'name="rb-csrf-token"\s+content="([^"]+)"')


class _FakeUpload:
    def __init__(self, filename, data):
        self.filename = filename
        self._data = data

    async def read(self):
        return self._data


# ── GitHub ───────────────────────────────────────────────────────────────────

def test_github_row_masks_token_and_never_exposes_value(monkeypatch):
    monkeypatch.setattr("row_bot.github_account.get_verified_github_account_status",
                        lambda **k: types.SimpleNamespace(
                            state="connected", connected=True, source="keyring", user="alice",
                            settings_message="ok", token_valid=True, anonymous_ok=False))
    monkeypatch.setattr("row_bot.github_account.resolve_github_token",
                        lambda **k: types.SimpleNamespace(value="SECRET", source="keyring", fingerprint="****7890"))
    monkeypatch.setattr(accounts, "masked_key_status", lambda env: {
        "has_secret": True, "source_label": "Saved securely", "fingerprint": "****7890"})
    row = accounts._github_row()
    assert row["connected"] is True and row["user"] == "alice"
    assert row["fingerprint"] == "****7890"
    assert "SECRET" not in str(row) and "value" not in row  # plaintext never present


def test_save_github_token_writes_and_clears_cache(monkeypatch):
    calls: dict = {}
    monkeypatch.setattr(accounts, "set_key", lambda env, val: calls.__setitem__("set", (env, val)))
    monkeypatch.setattr(accounts, "_clear_agent_cache", lambda: calls.__setitem__("cleared", True))
    assert accounts.save_github_token("  ghp_x  ")["ok"] is True
    assert calls["set"] == ("GITHUB_TOKEN", "ghp_x") and calls["cleared"] is True


def test_save_github_token_empty_rejected(monkeypatch):
    monkeypatch.setattr(accounts, "set_key", lambda *a: pytest.fail("must not save"))
    assert accounts.save_github_token("   ")["ok"] is False


def test_clear_github_token_deletes(monkeypatch):
    deleted: list = []
    monkeypatch.setattr(accounts, "delete_key", lambda env: deleted.append(env))
    monkeypatch.setattr(accounts, "_clear_agent_cache", lambda: None)
    assert accounts.clear_github_token()["ok"] is True
    assert deleted == ["GITHUB_TOKEN"]


def test_check_github_runs_off_thread(monkeypatch):
    monkeypatch.setattr("row_bot.github_account.check_github_access",
                        lambda timeout=10: types.SimpleNamespace(connected=True, settings_message="Connected"))
    result = asyncio.run(accounts.check_github())
    assert result["ok"] is True and "Connected" in result["message"]


# ── Google ───────────────────────────────────────────────────────────────────

def test_google_row_maps_combined_health(monkeypatch):
    fake_gmail = types.SimpleNamespace(has_credentials_file=lambda: True,
                                       check_token_health=lambda: ("valid", "ok"))
    fake_cal = types.SimpleNamespace(check_token_health=lambda: ("expired", "reauth"))
    monkeypatch.setattr("row_bot.tools.gmail_tool.GmailTool", lambda: fake_gmail)
    monkeypatch.setattr("row_bot.tools.calendar_tool.CalendarTool", lambda: fake_cal)
    monkeypatch.setattr(accounts, "is_enabled", lambda n: n == "gmail")
    row = accounts._google_row()
    assert row["has_credentials_file"] is True
    assert row["gmail_status"] == "valid" and row["calendar_status"] == "expired"
    assert row["gmail_enabled"] is True and row["calendar_enabled"] is False


def test_google_authenticate_success(monkeypatch):
    monkeypatch.setattr(accounts, "_google_combined_auth", lambda: None)
    cleared: list = []
    monkeypatch.setattr(accounts, "_clear_agent_cache", lambda: cleared.append(1))
    result = asyncio.run(accounts.google_authenticate())
    assert result["ok"] is True and cleared == [1]


def test_google_authenticate_no_credentials(monkeypatch):
    def boom():
        raise FileNotFoundError("Upload credentials.json first.")
    monkeypatch.setattr(accounts, "_google_combined_auth", boom)
    result = asyncio.run(accounts.google_authenticate())
    assert result["ok"] is False and "credentials.json" in result["message"]


def test_google_reauth_does_not_lock_out_on_cancel(monkeypatch, tmp_path):
    # Reauth must NOT pre-delete tokens — a cancelled consent leaves them intact.
    gmail_tok = tmp_path / "gmail.json"; cal_tok = tmp_path / "cal.json"
    gmail_tok.write_text("old"); cal_tok.write_text("old")
    monkeypatch.setattr("row_bot.tools.gmail_tool.DEFAULT_TOKEN_PATH", str(gmail_tok))
    monkeypatch.setattr("row_bot.tools.calendar_tool.DEFAULT_TOKEN_PATH", str(cal_tok))

    def cancel():
        raise RuntimeError("user cancelled consent")
    monkeypatch.setattr(accounts, "_google_combined_auth", cancel)
    result = asyncio.run(accounts.google_reauth())
    assert result["ok"] is False                     # auth failed…
    assert gmail_tok.exists() and cal_tok.exists()   # …but tokens survive (no lockout)
    assert gmail_tok.read_text() == "old"


def test_google_authenticate_writes_both_tokens_atomically(monkeypatch, tmp_path):
    gmail_tok = tmp_path / "gmail.json"; cal_tok = tmp_path / "cal.json"
    monkeypatch.setattr("row_bot.tools.gmail_tool.DEFAULT_TOKEN_PATH", str(gmail_tok))
    monkeypatch.setattr("row_bot.tools.calendar_tool.DEFAULT_TOKEN_PATH", str(cal_tok))
    monkeypatch.setattr("row_bot.tools.gmail_tool.DEFAULT_CREDENTIALS_PATH", str(tmp_path / "c.json"))
    pathlib.Path(tmp_path / "c.json").write_text("{}")

    class _FakeCreds:
        def to_json(self):
            return '{"token":"new"}'

    def fake_flow():
        # Mirror the real fn's writes via the module's atomic helper.
        accounts._atomic_write(str(gmail_tok), b'{"token":"new"}')
        accounts._atomic_write(str(cal_tok), b'{"token":"new"}')
    monkeypatch.setattr(accounts, "_google_combined_auth", fake_flow)
    monkeypatch.setattr(accounts, "_clear_agent_cache", lambda: None)
    result = asyncio.run(accounts.google_authenticate())
    assert result["ok"] is True
    assert gmail_tok.read_text() == '{"token":"new"}' == cal_tok.read_text()


def test_upload_credentials_writes_json_and_rejects_others(monkeypatch, tmp_path):
    creds = tmp_path / "credentials.json"
    monkeypatch.setattr("row_bot.tools.gmail_tool.DEFAULT_CREDENTIALS_PATH", str(creds))
    ok = asyncio.run(accounts.upload_credentials(_FakeUpload("credentials.json", b'{"k":1}')))
    assert ok["ok"] is True and creds.read_bytes() == b'{"k":1}'
    bad = asyncio.run(accounts.upload_credentials(_FakeUpload("evil.exe", b'x')))
    assert bad["ok"] is False and "credentials.json" in bad["message"]


def test_upload_credentials_rejects_invalid_json_and_oversize(monkeypatch, tmp_path):
    creds = tmp_path / "credentials.json"
    creds.write_text('{"existing":1}')  # pre-existing valid file
    monkeypatch.setattr("row_bot.tools.gmail_tool.DEFAULT_CREDENTIALS_PATH", str(creds))
    # Malformed .json must NOT overwrite the existing valid file.
    bad = asyncio.run(accounts.upload_credentials(_FakeUpload("bad.json", b'not json{')))
    assert bad["ok"] is False and "valid JSON" in bad["message"]
    assert creds.read_bytes() == b'{"existing":1}'   # original preserved
    # Oversize rejected.
    big = asyncio.run(accounts.upload_credentials(
        _FakeUpload("big.json", b'{"x":1}' + b' ' * (accounts._MAX_CREDENTIALS_BYTES + 1))))
    assert big["ok"] is False and "too large" in big["message"].lower()


# ── X ────────────────────────────────────────────────────────────────────────

def test_x_row_masks_credentials(monkeypatch):
    fake_x = types.SimpleNamespace(has_credentials=lambda: True,
                                   check_token_health=lambda: ("valid", ""),
                                   get_authenticated_username=lambda: "alice")
    monkeypatch.setattr("row_bot.tools.x_tool.XTool", lambda: fake_x)
    monkeypatch.setattr(accounts, "is_enabled", lambda n: True)
    monkeypatch.setattr(accounts, "masked_key_status", lambda env: {
        "has_secret": True, "source_label": "Saved securely", "fingerprint": "****abcd"})
    row = accounts._x_row()
    assert row["has_credentials"] is True and row["username"] == "alice"
    assert row["client_id"]["fingerprint"] == "****abcd"
    assert "value" not in row["client_id"]


def test_save_x_credentials(monkeypatch):
    wrote: list = []
    monkeypatch.setattr(accounts, "set_key", lambda env, val: wrote.append((env, val)))
    monkeypatch.setattr(accounts, "_clear_agent_cache", lambda: None)
    assert accounts.save_x_credentials("id123", "secret456")["ok"] is True
    assert ("X_CLIENT_ID", "id123") in wrote and ("X_CLIENT_SECRET", "secret456") in wrote
    assert accounts.save_x_credentials("", "")["ok"] is False  # nothing to save


def test_toggle_tool_allowlist(monkeypatch):
    toggled: list = []
    monkeypatch.setattr(accounts, "set_enabled", lambda n, v: toggled.append((n, v)))
    assert accounts.toggle_tool("gmail", True)["ok"] is True
    assert accounts.toggle_tool("not_an_account", True)["ok"] is False
    assert toggled == [("gmail", True)]


# ── Integration via httpx.ASGITransport ──────────────────────────────────────

@pytest.fixture
def console_app(monkeypatch):
    monkeypatch.setattr(accounts, "_github_row", lambda: {
        "available": True, "state": "connected", "connected": True, "source": "keyring",
        "user": "alice", "settings_message": "ok", "token_valid": True, "anonymous_ok": False,
        "has_secret": True, "fingerprint": "****7890", "source_label": "Saved securely"})
    monkeypatch.setattr(accounts, "_google_row", lambda: {
        "gmail_enabled": True, "calendar_enabled": False, "has_credentials_file": True,
        "gmail_status": "valid", "gmail_detail": "", "calendar_status": "valid", "calendar_detail": ""})
    monkeypatch.setattr(accounts, "_x_row", lambda: {
        "x_enabled": False, "has_credentials": False,
        "client_id": {"has_secret": False, "source_label": "Not saved", "fingerprint": ""},
        "client_secret": {"has_secret": False, "source_label": "Not saved", "fingerprint": ""},
        "status": "missing", "detail": "", "username": ""})
    from row_bot.web import readiness
    monkeypatch.setattr(readiness, "area_cards", lambda: [])
    monkeypatch.setattr(readiness, "recent_events", lambda n=15: [])
    monkeypatch.setattr(readiness, "next_steps", lambda: {"done": 0, "total": 9, "percent": 0, "complete": False, "steps": []})
    app = Starlette()
    register(app)
    return app


def _client(app):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 0)),
        base_url="https://testserver",
    )


def test_accounts_subtab_renders_all_three(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.get("/area/tools/accounts")
    body = asyncio.run(go()).text
    assert "Accounts" in body and "GitHub" in body and "Google (Gmail + Calendar)" in body
    assert "X (Twitter)" in body
    assert "****7890" in body                 # masked fingerprint
    assert "Authenticate (pending fix)" in body  # X deferred marker
    assert "ghp_" not in body                 # no plaintext token


def test_github_save_requires_csrf(console_app):
    async def go():
        async with _client(console_app) as c:
            return await c.post("/area/tools/accounts/github/save", data={"value": "x"})
    assert asyncio.run(go()).status_code == 403


def test_github_save_with_csrf_persists(console_app, monkeypatch):
    saved: list = []
    monkeypatch.setattr(accounts, "set_key", lambda env, val: saved.append((env, val)))
    monkeypatch.setattr(accounts, "_clear_agent_cache", lambda: None)
    async def go():
        async with _client(console_app) as c:
            shell = await c.get("/")
            token = _CSRF_RE.search(shell.text).group(1)
            return await c.post("/area/tools/accounts/github/save",
                                data={"value": "ghp_new"}, headers={"X-CSRFToken": token})
    resp = asyncio.run(go())
    assert resp.status_code == 200 and saved == [("GITHUB_TOKEN", "ghp_new")]
    assert "GitHub token saved." in resp.text
