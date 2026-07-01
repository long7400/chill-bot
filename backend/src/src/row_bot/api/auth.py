"""JWT bearer auth for the ``/api/v1`` REST surface (Phase 3).

HS256 access + refresh tokens, operator-issued. The mint endpoint is
loopback-only (no account system; the operator is the trust anchor — Validation
Q1), so there is no shared bootstrap secret to steal. The refresh token rides an
httpOnly+Secure+SameSite=Strict cookie and is single-use: each rotation issues a
new refresh and burns the old one, and a replayed (already-used) refresh revokes
the entire family (Validation Q3 / RT13).

Signing secret is persistent across restarts (RT3) and survives on a bare
headless VPS with no OS keyring (Deep Review D2): env var > OS keyring (when
available) > a 0600 file under the data dir, generated on first boot. An
explicitly-empty env value fails fast (RT13 — never sign with an empty string).
A ``kid`` header is emitted from day one so multi-key rotation is possible
later; for now rotation is "re-mint all tokens" (no grace period — see docs).

Decode always passes ``algorithms=["HS256"]`` so a forged ``alg`` header (incl.
``alg:none``) can never select the verifier (RT9).
"""

from __future__ import annotations

import hashlib
import os
import secrets
import time

import jwt as pyjwt

from row_bot.api import confirm_store, token_store
from row_bot.data_paths import get_row_bot_data_dir

ALGORITHM = "HS256"

# A ``kid`` lets a future multi-key rotation verify under several keys. Today
# there is one key; rotation = re-mint (no grace window). See docs/runbook.
_JWT_SECRET_ENV = "ROW_BOT_JWT_SECRET"
_KEYRING_NAME = "jwt-signing-secret"
_KEYRING_NAMESPACE = "api"
_FILE_NAME = "jwt-secret"

# Persisted (file/keyring) secret is resolved once and cached; the env override
# is checked fresh on every call so tests/operator rotation take effect at once.
_persisted_secret: tuple[str, str] | None = None


class TokenInvalid(Exception):
    """Raised for any rejectable token (forged, expired, revoked, reused)."""


class AuthNotConfigured(RuntimeError):
    """Raised when no signing secret can be resolved (empty env / unwritable data dir).

    Subclasses ``RuntimeError`` so existing ``pytest.raises(RuntimeError)``
    guards still hold. Surfaced as HTTP 503 (not 500) so external clients get a
    diagnosable "auth unavailable" status, and caught at startup so the rest of
    the app (support bot, console) keeps serving — the API alone degrades.
    """


# ── secret resolution ───────────────────────────────────────────────────────


def _kid(secret: str) -> str:
    return hashlib.sha256(secret.encode("utf-8")).hexdigest()[:12]


def _load_or_create_persisted() -> tuple[str, str]:
    """Resolve the secret from keyring (if available) or a 0600 data-dir file."""
    from row_bot import secret_store

    if secret_store.is_available():
        value = secret_store.get_secret(_KEYRING_NAME, namespace=_KEYRING_NAMESPACE)
        if not value:
            value = secrets.token_urlsafe(48)
            secret_store.set_secret(_KEYRING_NAME, value, namespace=_KEYRING_NAMESPACE)
        return value, _kid(value)

    path = get_row_bot_data_dir() / _FILE_NAME
    if path.exists():
        value = path.read_text(encoding="utf-8").strip()
        if value:
            # Re-tighten a pre-existing weak mode (M1): a file restored/copied as
            # 0644 would otherwise let any local user read the signing secret and
            # forge tokens. chmod is idempotent and harmless on a 0600 file.
            os.chmod(path, 0o600)
            return value, _kid(value)
    value = secrets.token_urlsafe(48)
    fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.write(fd, value.encode("utf-8"))
    finally:
        os.close(fd)
    os.chmod(path, 0o600)  # enforce, umask may have weakened the open mode
    return value, _kid(value)


def get_signing_secret() -> tuple[str, str]:
    """Return (secret, kid). Env wins; else cached persisted secret; fail-fast empty."""
    env = os.environ.get(_JWT_SECRET_ENV)
    if env is not None:
        if not env.strip():
            raise AuthNotConfigured(
                f"{_JWT_SECRET_ENV} is set but empty; refusing to sign JWTs with an empty secret"
            )
        return env, _kid(env)
    global _persisted_secret
    if _persisted_secret is None:
        _persisted_secret = _load_or_create_persisted()
    return _persisted_secret


def reset_for_tests() -> None:
    """Clear the persisted-secret cache (test isolation)."""
    global _persisted_secret
    _persisted_secret = None


def bootstrap() -> None:
    """Production startup: resolve the secret + ensure the store + purge expired rows.

    Raises :class:`AuthNotConfigured` if no secret can be resolved. The caller
    (``app.on_startup``) catches this and degrades gracefully — the API alone
    503s while the support bot + console keep serving — because this one process
    hosts the user-facing surfaces too. A pure-API service would instead re-raise.
    """
    get_signing_secret()
    token_store.init_store()
    token_store.purge_expired()
    # Destructive-op confirm tokens (Phase 6 D5/RT1) share tokens.db; ensure the
    # table exists + drop any tokens left expired across a restart.
    confirm_store.init_store()
    confirm_store.purge_expired()


# ── TTLs (env-overridable so expiry is testable without long sleeps) ─────────


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, ""))
    except (TypeError, ValueError):
        return default


def access_ttl() -> int:
    return max(1, _int_env("ROW_BOT_ACCESS_TOKEN_TTL", 900))


def refresh_ttl() -> int:
    return max(1, _int_env("ROW_BOT_REFRESH_TOKEN_TTL", 7 * 24 * 3600))


def _leeway() -> int:
    # Leeway legitimately can be 0 (tests pin it to prove expiry); only negatives clamp.
    return max(0, _int_env("ROW_BOT_JWT_LEEWAY", 5))


# ── encode / decode ─────────────────────────────────────────────────────────


def _new_jti() -> str:
    return secrets.token_urlsafe(16)


def encode_access(subject: str, client_id: str) -> tuple[str, str, int]:
    """Return (token, jti, exp). Access tokens are short-lived and unstored."""
    now = int(time.time())
    exp = now + access_ttl()
    jti = _new_jti()
    payload = {"sub": subject, "cid": client_id, "typ": "access", "iat": now, "exp": exp, "jti": jti}
    secret, kid = get_signing_secret()
    token = pyjwt.encode(payload, secret, algorithm=ALGORITHM, headers={"kid": kid})
    return token, jti, exp


def encode_refresh(subject: str, client_id: str, family_id: str) -> tuple[str, str, int]:
    """Return (token, jti, exp). Refresh tokens are recorded as ``active``."""
    now = int(time.time())
    exp = now + refresh_ttl()
    jti = _new_jti()
    payload = {
        "sub": subject,
        "cid": client_id,
        "typ": "refresh",
        "fid": family_id,
        "iat": now,
        "exp": exp,
        "jti": jti,
    }
    secret, kid = get_signing_secret()
    token = pyjwt.encode(payload, secret, algorithm=ALGORITHM, headers={"kid": kid})
    return token, jti, exp


def decode_token(token: str) -> dict:
    """Verify signature + expiry. Algorithms pinned to HS256 (RT9)."""
    secret, _kid = get_signing_secret()
    return pyjwt.decode(
        token,
        secret,
        algorithms=[ALGORITHM],
        leeway=_leeway(),
        options={"require": ["exp", "jti", "sub"]},
    )


# ── high-level operations ───────────────────────────────────────────────────


def mint_token_pair(*, subject: str | None = None, client_id: str | None = None) -> dict:
    """Issue an access + refresh pair (loopback mint). Records the refresh token."""
    if not client_id:
        client_id = "client-" + secrets.token_urlsafe(8)
    if subject is None:
        subject = client_id
    family_id = "fam-" + secrets.token_urlsafe(12)

    access_token, _a_jti, _a_exp = encode_access(subject, client_id)
    refresh_token, r_jti, r_exp = encode_refresh(subject, client_id, family_id)
    token_store.record_refresh(
        jti=r_jti,
        family_id=family_id,
        subject=subject,
        client_id=client_id,
        expires_at=r_exp,
    )
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "refresh_jti": r_jti,
        "token_type": "bearer",
        "expires_in": access_ttl(),
        "client_id": client_id,
        "subject": subject,
        "family_id": family_id,
    }


def rotate_refresh(refresh_token: str) -> dict:
    """Validate + rotate a refresh token; return a fresh access + refresh pair.

    Raises :class:`TokenInvalid` for any rejection (forged/expired/unknown/
    revoked, or reuse — reuse also burns the whole family in the store).
    """
    try:
        claims = decode_token(refresh_token)
    except pyjwt.PyJWTError as exc:
        raise TokenInvalid("refresh token invalid or expired") from exc
    if claims.get("typ") != "refresh":
        raise TokenInvalid("not a refresh token")

    subject = claims["sub"]
    client_id = claims.get("cid", subject)
    family_id = claims.get("fid", "")
    new_refresh, new_jti, new_exp = encode_refresh(subject, client_id, family_id)

    outcome = token_store.consume_refresh(
        old_jti=claims["jti"],
        new_jti=new_jti,
        subject=subject,
        client_id=client_id,
        new_expires_at=new_exp,
    )
    if outcome != "rotated":
        # "reused" already burned the family; "revoked"/"unknown" just reject.
        raise TokenInvalid(f"refresh token {outcome}")

    access_token, _a_jti, _a_exp = encode_access(subject, client_id)
    return {
        "access_token": access_token,
        "refresh_token": new_refresh,
        "token_type": "bearer",
        "expires_in": access_ttl(),
        "client_id": client_id,
        "subject": subject,
    }


def revoke_token(jti: str, *, kind: str = "access", subject: str = "?", expires_at: float = 0.0) -> bool:
    """Revoke a token by jti (refresh or access). Idempotent."""
    return token_store.revoke_jti(jti=jti, kind=kind, subject=subject, expires_at=expires_at)
