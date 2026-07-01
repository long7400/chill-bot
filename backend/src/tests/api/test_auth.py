"""Phase 3 — JWT auth & token lifecycle (TDD contract).

Exercises the full auth surface on a bare FastAPI app with ``api.mount``:

* ``POST /api/v1/auth/token``   — loopback-only mint (RT2/Validation Q1).
* ``POST /api/v1/auth/refresh`` — httpOnly+Secure+SameSite=Strict cookie,
  single-use rotation + reuse detection, Origin/CSRF enforced (RT12/RT13).
* ``GET  /api/v1/tokens``       — list issued tokens (protected).
* ``DELETE /api/v1/tokens/{jti}`` — revoke (protected).
* Every other ``/api/v1/*`` route — 401 without a valid, unrevoked JWT (RT5).

Signing secret is persistent: env var > keyring (if available) > a 0600 file
under the data dir, generated on first boot; fail-fast on an empty env value
(Deep Review D2 / RT3 / RT13).
"""

from __future__ import annotations

import asyncio
import time

import httpx
import jwt as pyjwt
import pytest

from row_bot.api import mount as mount_api
from row_bot.api import auth as api_auth
from row_bot.api import rate_limit as api_rate_limit
from row_bot.api.v1.routers import auth as auth_router  # noqa: F401  (imports wire routers)

TEST_SECRET = "test-signing-secret-not-for-production-0123456789"
TEST_ORIGIN = "https://testserver"


def _run(coro):
    return asyncio.run(coro)


def _client(app, host: str = "127.0.0.1") -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=app, client=(host, 0))
    return httpx.AsyncClient(transport=transport, base_url=TEST_ORIGIN)


def _make_app() -> "httpx.ASGITransport":  # actually a FastAPI app
    from fastapi import FastAPI

    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    mount_api(app)
    return app


@pytest.fixture(autouse=True)
def _isolated_auth(monkeypatch, tmp_path):
    """Fresh signing secret + token DB + rate limiter per test."""
    monkeypatch.setenv("ROW_BOT_JWT_SECRET", TEST_SECRET)
    monkeypatch.setenv("ROW_BOT_API_CORS_ORIGINS", TEST_ORIGIN)
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("ROW_BOT_AUTH_RATE_LIMIT", "1000/3600")  # effectively off
    api_auth.reset_for_tests()
    api_rate_limit.reset_for_tests()
    yield
    api_auth.reset_for_tests()
    api_rate_limit.reset_for_tests()


async def _mint(client: httpx.AsyncClient, *, client_id: str | None = None) -> httpx.Response:
    body = {} if client_id is None else {"client_id": client_id}
    return await client.post("/api/v1/auth/token", json=body)


def _bearer(response_body: dict) -> dict:
    return {"Authorization": f"Bearer {response_body['access_token']}"}


# ── Mint: loopback-only bootstrap (RT2 / Validation Q1) ──────────────────────


def test_mint_on_loopback_returns_access_and_refresh_cookie():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            resp = await _mint(c)
            return resp

    resp = _run(go())
    assert resp.status_code == 200
    body = resp.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["expires_in"] > 0
    assert body["client_id"]
    # Refresh rides an httpOnly + Secure + SameSite=Strict cookie.
    cookie = resp.cookies.get("rb_refresh")
    assert cookie, "refresh cookie must be set"
    raw = resp.headers["set-cookie"].lower()
    assert "httponly" in raw
    assert "secure" in raw
    assert "samesite=strict" in raw
    assert "path=/api/v1/auth" in raw


def test_mint_off_loopback_is_forbidden():
    app = _make_app()

    async def go():
        async with _client(app, host="203.0.113.5") as c:  # non-loopback peer
            return await _mint(c)

    resp = _run(go())
    assert resp.status_code == 403


def test_mint_emits_kid_header():
    """RT13: a kid is emitted from day one so key rotation is possible later."""
    app = _make_app()

    async def go():
        async with _client(app) as c:
            return (await _mint(c)).json()

    body = _run(go())
    unverified = pyjwt.get_unverified_header(body["access_token"])
    assert unverified["alg"] == "HS256"
    assert unverified.get("kid")


def test_mint_returns_503_when_secret_unconfigured(monkeypatch):
    """A misconfigured (empty) secret degrades the API to a clear 503, not 500."""
    monkeypatch.setenv("ROW_BOT_JWT_SECRET", "")
    api_auth.reset_for_tests()
    app = _make_app()

    async def go():
        async with _client(app) as c:
            return await _mint(c)

    resp = _run(go())
    assert resp.status_code == 503


# ── Protected gate: every /api/v1/* route 401s without a valid JWT (RT5) ──────


def test_protected_route_without_token_is_401():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            return await c.get("/api/v1/tokens")

    resp = _run(go())
    assert resp.status_code == 401
    assert resp.headers["www-authenticate"] == "Bearer"


def test_protected_route_with_valid_token_is_200():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = (await _mint(c)).json()
            return await c.get("/api/v1/tokens", headers=_bearer(minted))

    resp = _run(go())
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


def test_protected_route_with_expired_token_is_401(monkeypatch):
    monkeypatch.setenv("ROW_BOT_ACCESS_TOKEN_TTL", "1")
    monkeypatch.setenv("ROW_BOT_JWT_LEEWAY", "0")
    api_auth.reset_for_tests()
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = (await _mint(c)).json()
            await asyncio.sleep(1.5)
            return await c.get("/api/v1/tokens", headers=_bearer(minted))

    resp = _run(go())
    assert resp.status_code == 401


def test_protected_route_with_malformed_token_is_401():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            return await c.get(
                "/api/v1/tokens", headers={"Authorization": "Bearer not.a.jwt"}
            )

    resp = _run(go())
    assert resp.status_code == 401


def test_alg_none_forged_token_is_rejected():
    """RT9: decode pins algorithms=['HS256']; a forged alg:none token is rejected."""
    app = _make_app()
    forged = pyjwt.encode({"sub": "x", "exp": int(time.time()) + 60}, "", algorithm="none")

    async def go():
        async with _client(app) as c:
            return await c.get(
                "/api/v1/tokens", headers={"Authorization": f"Bearer {forged}"}
            )

    resp = _run(go())
    assert resp.status_code == 401


# ── Token-type guard (H1): only access tokens are access bearers ─────────────


def test_refresh_token_not_accepted_as_access_bearer():
    """A refresh token (typ=refresh) must NOT satisfy ``require_api_auth`` on a
    protected route — only access tokens are valid access bearers. Without this
    check a stolen 7-day refresh cookie would be 7 days of full access, defeating
    the 15-min/7-day TTL split (token confusion, H1)."""
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = await _mint(c)
            refresh = minted.cookies.get("rb_refresh")  # the refresh rides a cookie
            return await c.get(
                "/api/v1/tokens", headers={"Authorization": f"Bearer {refresh}"}
            )

    resp = _run(go())
    assert resp.status_code == 401


def test_revoked_access_token_is_immediately_401():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = (await _mint(c)).json()
            access = minted["access_token"]
            jti = pyjwt.decode(access, TEST_SECRET, algorithms=["HS256"])["jti"]
            revoke = await c.delete(
                f"/api/v1/tokens/{jti}", headers=_bearer(minted)
            )
            assert revoke.status_code == 200
            return await c.get("/api/v1/tokens", headers={"Authorization": f"Bearer {access}"})

    resp = _run(go())
    assert resp.status_code == 401


def test_revoked_refresh_cannot_rotate():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = (await _mint(c))
            refresh = minted.cookies.get("rb_refresh")
            listed = (await c.get("/api/v1/tokens", headers=_bearer(minted.json()))).json()
            jti = next(t["jti"] for t in listed if t["kind"] == "refresh")
            await c.delete(f"/api/v1/tokens/{jti}", headers=_bearer(minted.json()))
            # Replaying the now-revoked refresh must fail.
            return await c.post(
                "/api/v1/auth/refresh",
                cookies={"rb_refresh": refresh},
                headers={"Origin": TEST_ORIGIN},
            )

    resp = _run(go())
    assert resp.status_code == 401


# ── Refresh rotation + reuse detection (RT12 / RT13) ─────────────────────────


def test_refresh_rotates_and_invalidates_old_refresh():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = await _mint(c)
            old_refresh = minted.cookies.get("rb_refresh")
            rotate = await c.post(
                "/api/v1/auth/refresh",
                cookies={"rb_refresh": old_refresh},
                headers={"Origin": TEST_ORIGIN},
            )
            return rotate, old_refresh

    resp, old_refresh = _run(go())
    assert resp.status_code == 200
    body = resp.json()
    assert body["access_token"]
    new_refresh = resp.cookies.get("rb_refresh")
    assert new_refresh and new_refresh != old_refresh


def test_reuse_of_spent_refresh_revokes_whole_family():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = await _mint(c)
            old_refresh = minted.cookies.get("rb_refresh")
            rotate = await c.post(
                "/api/v1/auth/refresh",
                cookies={"rb_refresh": old_refresh},
                headers={"Origin": TEST_ORIGIN},
            )
            new_refresh = rotate.cookies.get("rb_refresh")
            # Replay the already-used old refresh -> reuse detected.
            replay = await c.post(
                "/api/v1/auth/refresh",
                cookies={"rb_refresh": old_refresh},
                headers={"Origin": TEST_ORIGIN},
            )
            # The brand-new refresh from the legitimate rotation is now dead too.
            family_dead = await c.post(
                "/api/v1/auth/refresh",
                cookies={"rb_refresh": new_refresh},
                headers={"Origin": TEST_ORIGIN},
            )
            return replay, family_dead

    replay, family_dead = _run(go())
    assert replay.status_code == 401
    assert family_dead.status_code == 401


def test_expired_refresh_is_401(monkeypatch):
    monkeypatch.setenv("ROW_BOT_REFRESH_TOKEN_TTL", "1")
    monkeypatch.setenv("ROW_BOT_JWT_LEEWAY", "0")
    api_auth.reset_for_tests()
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = await _mint(c)
            refresh = minted.cookies.get("rb_refresh")
            await asyncio.sleep(1.5)
            return await c.post(
                "/api/v1/auth/refresh",
                cookies={"rb_refresh": refresh},
                headers={"Origin": TEST_ORIGIN},
            )

    resp = _run(go())
    assert resp.status_code == 401


# ── CSRF / Origin on the cookie-based refresh (RT12) ─────────────────────────


def test_cross_origin_refresh_is_rejected():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = await _mint(c)
            refresh = minted.cookies.get("rb_refresh")
            return await c.post(
                "/api/v1/auth/refresh",
                cookies={"rb_refresh": refresh},
                headers={"Origin": "https://evil.example"},
            )

    resp = _run(go())
    assert resp.status_code == 403


def test_refresh_without_origin_is_rejected():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = await _mint(c)
            refresh = minted.cookies.get("rb_refresh")
            return await c.post(
                "/api/v1/auth/refresh", cookies={"rb_refresh": refresh}
            )

    resp = _run(go())
    assert resp.status_code == 403


def test_refresh_without_cookie_is_401():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            return await c.post(
                "/api/v1/auth/refresh", headers={"Origin": TEST_ORIGIN}
            )

    resp = _run(go())
    assert resp.status_code == 401


# ── Signing-secret persistence + fail-fast (D2 / RT3 / RT13) ─────────────────


def test_empty_env_secret_fails_fast(monkeypatch):
    """RT13: never sign with an empty string; an explicitly-empty env raises."""
    monkeypatch.setenv("ROW_BOT_JWT_SECRET", "")
    api_auth.reset_for_tests()
    with pytest.raises(RuntimeError):
        api_auth.get_signing_secret()


def test_file_backed_secret_starts_without_keyring(monkeypatch, tmp_path):
    """D2 acceptance: API starts with no keyring; secret auto-generated to a file."""
    import pathlib

    from row_bot import secret_store

    monkeypatch.delenv("ROW_BOT_JWT_SECRET", raising=False)
    monkeypatch.setattr(secret_store, "is_available", lambda: False)
    api_auth.reset_for_tests()

    secret, kid = api_auth.get_signing_secret()
    assert secret and len(secret) >= 32
    assert kid
    # The 0600 file was created under the data dir.
    secret_file = pathlib.Path(str(tmp_path)) / "jwt-secret"
    assert secret_file.exists()


def test_token_survives_simulated_restart(monkeypatch):
    """RT3: a token minted before a restart still validates after, because the
    secret persists (file-backed, no env override)."""
    from row_bot import secret_store

    monkeypatch.delenv("ROW_BOT_JWT_SECRET", raising=False)
    monkeypatch.setattr(secret_store, "is_available", lambda: False)
    api_auth.reset_for_tests()
    app = _make_app()

    async def go():
        async with _client(app) as c:
            minted = (await _mint(c)).json()
            token = minted["access_token"]
            # Simulate a new process: drop all in-process caches.
            api_auth.reset_for_tests()
            return token, await c.get("/api/v1/tokens", headers={"Authorization": f"Bearer {token}"})

    token, resp = _run(go())
    assert resp.status_code == 200


# ── Rate limiting on /auth/* ─────────────────────────────────────────────────


def test_auth_mint_rate_limited(monkeypatch):
    monkeypatch.setenv("ROW_BOT_AUTH_RATE_LIMIT", "2/3600")
    api_rate_limit.reset_for_tests()
    app = _make_app()

    async def go():
        async with _client(app) as c:
            r1 = await _mint(c)
            r2 = await _mint(c)
            r3 = await _mint(c)
            return r1, r2, r3

    r1, r2, r3 = _run(go())
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429


# ── RT5: JWT scope is /api/v1 only; launcher /api/* stays ungated ────────────


def test_launcher_api_route_not_gated_by_jwt():
    """RT5: a sibling /api/* route (launcher/webhook surface) must NOT require
    a JWT — only the /api/v1 router is gated. Proven with a stand-in route so
    the assertion does not depend on production app state."""
    from fastapi import FastAPI

    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)

    @app.get("/api/launcher-ping")
    def _ping():  # noqa: ANN202
        return {"ping": "ok"}

    mount_api(app)

    async def go():
        async with _client(app) as c:
            launcher = await c.get("/api/launcher-ping")  # no token
            protected = await c.get("/api/v1/tokens")  # no token
            return launcher, protected

    launcher, protected = _run(go())
    assert launcher.status_code == 200
    assert protected.status_code == 401


# ── Health stays public ──────────────────────────────────────────────────────


def test_health_still_public_without_token():
    app = _make_app()

    async def go():
        async with _client(app) as c:
            return await c.get("/api/v1/health")

    resp = _run(go())
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


# ── Store GC: expired rows purged (H1) ───────────────────────────────────────


def test_purge_expired_removes_only_expired_rows():
    from row_bot.api import token_store

    now = time.time()
    # An expired refresh tombstone and a live refresh token.
    token_store.record_refresh(
        jti="expired-jti",
        family_id="fam-old",
        subject="client-old",
        client_id="client-old",
        expires_at=now - 60,  # already expired
    )
    token_store.record_refresh(
        jti="live-jti",
        family_id="fam-live",
        subject="client-live",
        client_id="client-live",
        expires_at=now + 3600,  # valid for an hour
    )

    removed = token_store.purge_expired(now)
    assert removed == 1
    remaining = {t["jti"] for t in token_store.list_tokens()}
    assert remaining == {"live-jti"}
