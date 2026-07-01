"""Pydantic contract for ``GET /api/v1/plugins/{id}/config`` (Phase 5).

Driven from a **live** ``web.views.plugins.plugin_state_view`` call (RT11) — the
config-panel context the HTMX plugin config view renders: manifest metadata, the
plugin's tools + skills, and the typed key/config form-field descriptors. An
unknown plugin id is 404 (``plugin_state_view`` returns ``None`` — the resource
does not exist).

``current`` config values and ``options`` are operator/plugin-defined (text,
number, bool, select), so they are typed permissively.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel


class PluginTool(BaseModel):
    """A tool the plugin exposes."""

    name: str
    display_name: str
    description: str


class PluginKeyField(BaseModel):
    """A masked API-key form field (mirrors ``_key_fields``)."""

    key: str
    label: str
    required: bool
    placeholder: str
    has_secret: bool
    fingerprint: str
    source_label: str


class PluginConfigField(BaseModel):
    """A typed config form field (mirrors ``_config_fields``)."""

    key: str
    label: str
    type: str
    options: list[Any]
    current: Any


class PluginConfig(BaseModel):
    """``GET /api/v1/plugins/{id}/config`` body — the config-panel context."""

    id: str
    name: str
    version: str
    icon: str
    description: str
    author: str
    license: str
    tools: list[PluginTool]
    skills: list[Any]
    key_fields: list[PluginKeyField]
    config_fields: list[PluginConfigField]
