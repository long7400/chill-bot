from __future__ import annotations

import json
import re
from dataclasses import asdict
from datetime import datetime, timezone
from hashlib import sha1
from pathlib import Path
from typing import Any

from row_bot.data_paths import get_row_bot_data_dir
from row_bot.tool_recipes.models import ToolRecipe, ToolRecipeDraft

DATA_DIR = get_row_bot_data_dir()
TOOL_RECIPES_DIR = DATA_DIR / "tool_recipes"
TOOL_RECIPES_DIR.mkdir(parents=True, exist_ok=True)

RECIPES_PATH = TOOL_RECIPES_DIR / "recipes.json"
DRAFTS_PATH = TOOL_RECIPES_DIR / "drafts.json"
SOURCE_INSTALL_ROOT = TOOL_RECIPES_DIR / "sources"
SOURCE_INSTALL_ROOT.mkdir(parents=True, exist_ok=True)

LEGACY_CAPSULES_PATH = DATA_DIR / "developer" / "tool_capsules.json"
LEGACY_DRAFTS_PATH = DATA_DIR / "developer" / "custom_tool_drafts.json"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def write_json_atomic(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, sort_keys=True), encoding="utf-8")
    tmp.replace(path)


def recipe_id(name_or_url: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", name_or_url.strip().lower()).strip("-")
    return slug[:80] or "tool-recipe"


def plugin_slug(value: str, *, sep: str = "-") -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", sep, value.strip().lower()).strip(sep)
    return slug or "tool-recipe"


def promoted_plugin_id(recipe_id_value: str) -> str:
    return f"tool-recipe-{plugin_slug(recipe_id_value)}"[:64].rstrip("-")


def command_tool_name(recipe: ToolRecipe, command: dict[str, Any]) -> str:
    recipe_slug = plugin_slug(recipe.id, sep="_")
    command_slug = plugin_slug(str(command.get("name", "run")), sep="_")
    return f"tool_recipe_{recipe_slug}_{command_slug}"[:64].rstrip("_")


def draft_id(source_url: str, source_path: str) -> str:
    key = f"{source_url.strip()}|{Path(source_path).expanduser().resolve()}"
    return f"draft-{sha1(key.encode('utf-8', errors='ignore')).hexdigest()[:12]}"


def _load_json(path: Path, fallback: dict[str, Any]) -> dict[str, Any]:
    if not path.exists():
        return dict(fallback)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return dict(fallback)
    return data if isinstance(data, dict) else dict(fallback)


def _legacy_recipe_from_capsule(item: dict[str, Any]) -> ToolRecipe | None:
    try:
        return ToolRecipe(
            id=str(item.get("id") or recipe_id(str(item.get("name") or item.get("source_url") or ""))),
            name=str(item.get("name") or "Tool Recipe"),
            source_url=str(item.get("source_url") or ""),
            source_path=str(item.get("source_path") or item.get("installed_path") or ""),
            version=str(item.get("version") or "1.0.0"),
            enabled=bool(item.get("enabled")),
            commands=list(item.get("commands") or []),
            promoted_plugin_id=str(item.get("promoted_plugin_id") or ""),
            promoted_at=str(item.get("promoted_at") or ""),
        )
    except Exception:
        return None


def _legacy_draft_from_item(item: dict[str, Any]) -> ToolRecipeDraft | None:
    try:
        source_path = str(item.get("source_path") or item.get("installed_path") or "")
        source_url = str(item.get("source_url") or "")
        return ToolRecipeDraft(
            id=str(item.get("id") or draft_id(source_url, source_path)),
            source_url=source_url,
            source_path=source_path,
            name=str(item.get("name") or "Tool Recipe"),
            version=str(item.get("version") or "1.0.0"),
            commands=list(item.get("commands") or []),
            warnings=list(item.get("warnings") or []),
            test_results=dict(item.get("test_results") or {}),
            status=str(item.get("status") or "draft"),
            created_recipe_id=str(item.get("created_recipe_id") or item.get("created_tool_id") or ""),
            created_at=str(item.get("created_at") or ""),
            updated_at=str(item.get("updated_at") or ""),
        )
    except Exception:
        return None


def _load_recipe_state() -> dict[str, Any]:
    data = _load_json(RECIPES_PATH, {"recipes": []})
    data.setdefault("recipes", [])
    if data.get("recipes") or not LEGACY_CAPSULES_PATH.exists():
        return data
    legacy = _load_json(LEGACY_CAPSULES_PATH, {"capsules": []})
    recipes = [
        asdict(recipe)
        for item in legacy.get("capsules", [])
        if isinstance(item, dict)
        for recipe in [_legacy_recipe_from_capsule(item)]
        if recipe is not None
    ]
    if recipes:
        data["recipes"] = recipes
        write_json_atomic(RECIPES_PATH, data)
    return data


def _save_recipe_state(data: dict[str, Any]) -> None:
    data.setdefault("recipes", [])
    write_json_atomic(RECIPES_PATH, data)


def _load_draft_state() -> dict[str, Any]:
    data = _load_json(DRAFTS_PATH, {"drafts": []})
    data.setdefault("drafts", [])
    if data.get("drafts") or not LEGACY_DRAFTS_PATH.exists():
        return data
    legacy = _load_json(LEGACY_DRAFTS_PATH, {"drafts": []})
    drafts = [
        asdict(draft)
        for item in legacy.get("drafts", [])
        if isinstance(item, dict)
        for draft in [_legacy_draft_from_item(item)]
        if draft is not None
    ]
    if drafts:
        data["drafts"] = drafts
        write_json_atomic(DRAFTS_PATH, data)
    return data


def _save_draft_state(data: dict[str, Any]) -> None:
    data.setdefault("drafts", [])
    write_json_atomic(DRAFTS_PATH, data)


def list_recipes() -> list[ToolRecipe]:
    recipes: list[ToolRecipe] = []
    for item in _load_recipe_state().get("recipes", []):
        if not isinstance(item, dict):
            continue
        try:
            recipes.append(ToolRecipe(**item))
        except TypeError:
            continue
    return recipes


def save_recipe(recipe: ToolRecipe) -> ToolRecipe:
    data = _load_recipe_state()
    rows = [item for item in data.get("recipes", []) if item.get("id") != recipe.id]
    rows.append(asdict(recipe))
    data["recipes"] = rows
    _save_recipe_state(data)
    return recipe


def get_recipe(recipe_id_value: str) -> ToolRecipe:
    for recipe in list_recipes():
        if recipe.id == recipe_id_value:
            return recipe
    raise KeyError(f"Tool Recipe not found: {recipe_id_value}")


def remove_recipe(recipe_id_value: str) -> ToolRecipe:
    recipe = get_recipe(recipe_id_value)
    data = _load_recipe_state()
    data["recipes"] = [item for item in data.get("recipes", []) if item.get("id") != recipe_id_value]
    _save_recipe_state(data)
    return recipe


def list_tool_recipe_drafts() -> list[ToolRecipeDraft]:
    drafts: list[ToolRecipeDraft] = []
    for item in _load_draft_state().get("drafts", []):
        if not isinstance(item, dict):
            continue
        try:
            drafts.append(ToolRecipeDraft(**item))
        except TypeError:
            continue
    return drafts


def save_draft(draft: ToolRecipeDraft) -> ToolRecipeDraft:
    draft.updated_at = now_iso()
    data = _load_draft_state()
    rows = [item for item in data.get("drafts", []) if item.get("id") != draft.id]
    rows.append(asdict(draft))
    data["drafts"] = rows
    _save_draft_state(data)
    return draft


def get_draft(draft_id_value: str) -> ToolRecipeDraft:
    for draft in list_tool_recipe_drafts():
        if draft.id == draft_id_value:
            return draft
    raise KeyError(f"Tool Recipe draft not found: {draft_id_value}")


def delete_draft(draft_id_value: str) -> None:
    data = _load_draft_state()
    data["drafts"] = [item for item in data.get("drafts", []) if item.get("id") != draft_id_value]
    _save_draft_state(data)
