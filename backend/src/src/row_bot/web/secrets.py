"""Server-side secret-status helpers for the console (Phase 5+).

Red-team S3: a secret surface renders ONLY a masked sentinel (fingerprint
``****`` + last-4), a ``has_secret`` boolean, and the storage source — never
plaintext. Full plaintext leaves the keyring only on write(set). The invariant
(no template calls ``get_secret``/``get_key`` for display) is enforced by
``tests/test_web_providers.py``.
"""

from __future__ import annotations

from row_bot.api_keys import key_status

_SOURCE_LABEL = {
    "keyring": "Saved securely",
    "environment": "Set by environment",
    "legacy_plaintext": "Saved in legacy plaintext",
    "session": "Saved for this session",
}


def masked_key_status(env_var: str) -> dict:
    """Masked status for an env-var-backed secret (never the plaintext value)."""
    status = key_status(env_var)
    source = status.get("source") or ""
    configured = bool(status.get("configured"))
    return {
        "env": env_var,
        "configured": configured,
        "has_secret": configured,
        "source": source,
        "source_label": _SOURCE_LABEL.get(source, "Not saved"),
        "fingerprint": status.get("fingerprint") or "",
    }


_CHANNEL_SOURCE_LABEL = {
    "channel keyring": "Saved securely",
    "environment": "Set by environment",
    "legacy api_keys": "Legacy key store",
}


def masked_channel_status(channel_name: str, env_key: str) -> dict:
    """Masked status for a channel-namespaced secret (Phase 5c)."""
    from row_bot.channels.auth_store import channel_secret_status

    status = channel_secret_status(channel_name, env_key)
    source = status.get("source") or ""
    configured = bool(status.get("configured"))
    return {
        "configured": configured,
        "has_secret": configured,
        "source": source,
        "source_label": _CHANNEL_SOURCE_LABEL.get(source, "Not saved"),
        "fingerprint": status.get("fingerprint") or "",
    }


def masked_plugin_status(plugin_id: str, key: str) -> dict:
    """Masked status for a plugin API key (Phase 6b).

    Plugin secrets use a separate keyring namespace ('plugin_secrets') with no
    env-var ``key_status`` path, so the fingerprint is computed server-side from
    the keyring value via ``secret_store.fingerprint``. The plaintext leaves the
    keyring ONLY here, never reaches a template (the returned dict carries just
    has_secret + fingerprint + source label). Mirrors masked_channel_status shape.
    """
    from row_bot.plugins.state import get_plugin_secret
    from row_bot.secret_store import fingerprint

    value = get_plugin_secret(plugin_id, key)
    configured = bool(value)
    return {
        "configured": configured,
        "has_secret": configured,
        "source_label": "Saved securely" if configured else "Not saved",
        "fingerprint": fingerprint(value) if configured else "",
    }
