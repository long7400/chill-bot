from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Any

from row_bot.tool_recipes.models import ToolRecipe, ToolRecipeDraft
from row_bot.tool_recipes.proposal import (
    clone_recipe_repository,
    create_recipe_draft,
    create_recipe_from_draft,
    is_public_source,
    looks_like_recipe_source,
    suggested_clone_name,
    delete_source_folder,
)
from row_bot.tool_recipes.runner import DEFAULT_RECIPE_TEST_QUERY, result_to_text, run_recipe_command, substitute_query
from row_bot.tool_recipes.storage import (
    delete_draft,
    get_draft,
    get_recipe,
    list_recipes,
    list_tool_recipe_drafts,
    promoted_plugin_id,
    remove_recipe,
    save_draft,
    save_recipe,
)


def _draft_summary(draft: ToolRecipeDraft) -> dict[str, Any]:
    return asdict(draft)


def _recipe_summary(recipe: ToolRecipe) -> dict[str, Any]:
    return asdict(recipe)


def _missing_draft_response(action: str, draft_id: str = "") -> dict[str, Any]:
    return {
        "needs_input": "draft_id",
        "message": (
            "No Tool Recipe draft is active yet. Start with action='start', then use the returned draft_id "
            f"before action='{action}'."
        ),
        "draft_id": draft_id,
    }


def _get_draft_or_response(action: str, draft_id: str) -> tuple[ToolRecipeDraft | None, dict[str, Any] | None]:
    if not draft_id:
        drafts = list_tool_recipe_drafts()
        if len(drafts) == 1:
            return drafts[0], None
        return None, _missing_draft_response(action, draft_id)
    try:
        return get_draft(draft_id), None
    except KeyError:
        return None, _missing_draft_response(action, draft_id)


def test_recipe_draft_command(draft: ToolRecipeDraft, command_name: str = "", query: str = ""):
    command = next((item for item in draft.commands if item.get("name") == command_name), None)
    if command is None:
        command = draft.commands[0] if draft.commands else None
    if command is None:
        raise ValueError("Tool Recipe draft has no commands to test.")
    command_text = substitute_query(str(command.get("command", "")), query, default_query=DEFAULT_RECIPE_TEST_QUERY)
    temp_recipe = ToolRecipe(
        id=draft.id,
        name=draft.name,
        source_url=draft.source_url,
        source_path=draft.source_path,
        version=draft.version,
        enabled=True,
        commands=list(draft.commands),
    )
    result = run_recipe_command(temp_recipe, command_text)
    draft.test_results[str(command.get("name") or "command")] = {
        "ran": result.ran,
        "ok": result.ok,
        "returncode": result.returncode,
        "stdout": result.stdout[-4000:],
        "stderr": result.stderr[-4000:],
    }
    save_draft(draft)
    return result


def promote_recipe(recipe_id_value: str, *, enabled: bool = True) -> ToolRecipe:
    recipe = get_recipe(recipe_id_value)
    recipe.promoted_plugin_id = promoted_plugin_id(recipe.id)
    from row_bot.tool_recipes.storage import now_iso

    recipe.promoted_at = now_iso()
    save_recipe(recipe)
    try:
        from row_bot.plugins import state as plugin_state

        plugin_state.set_plugin_enabled(recipe.promoted_plugin_id, enabled)
    except Exception:
        pass
    try:
        from row_bot.tool_recipes.plugin_bridge import register_promoted_recipes_with_plugins

        register_promoted_recipes_with_plugins()
    except Exception:
        pass
    return recipe


def remove_promoted_recipe_tool(recipe_id_value: str) -> None:
    recipe = get_recipe(recipe_id_value)
    plugin_id = recipe.promoted_plugin_id
    recipe.promoted_plugin_id = ""
    recipe.promoted_at = ""
    save_recipe(recipe)
    if plugin_id:
        try:
            from row_bot.plugins import registry as plugin_registry
            from row_bot.plugins import state as plugin_state

            plugin_registry.unregister_plugin(plugin_id)
            plugin_state.remove_plugin_state(plugin_id)
        except Exception:
            pass


def tool_recipe_builder(
    action: str,
    *,
    source_path: str = "",
    source_url: str = "",
    draft_id: str = "",
    instruction: str = "",
    command_name: str = "",
    fields: dict[str, Any] | None = None,
    enable: bool = True,
    overwrite: bool = False,
    delete_files: bool = False,
) -> dict[str, Any]:
    normalized = action.strip().lower()
    fields = fields or {}
    if normalized == "list":
        return {
            "drafts": [_draft_summary(draft) for draft in list_tool_recipe_drafts()],
            "recipes": [_recipe_summary(recipe) for recipe in list_recipes()],
        }
    if normalized == "start":
        path = source_path.strip()
        source = source_url.strip()
        if source and is_public_source(source) and path:
            maybe_parent = Path(path).expanduser()
            target = maybe_parent / suggested_clone_name(source)
            if not fields.get("clone_parent") and not fields.get("clone_parent_folder"):
                if not maybe_parent.exists() or target.exists() or not looks_like_recipe_source(maybe_parent):
                    fields["clone_parent"] = path
                    path = ""
        if not path and source.startswith(("http://", "https://", "git@")):
            clone_parent = str(fields.get("clone_parent", "") or fields.get("clone_parent_folder", "")).strip()
            if not clone_parent:
                return {
                    "needs_input": "clone_parent",
                    "message": "Choose a local parent folder where Row-Bot should clone this Tool Recipe source.",
                    "source_url": source,
                }
            parent = Path(clone_parent).expanduser().resolve()
            if not parent.exists():
                if not bool(fields.get("create_clone_parent")):
                    return {
                        "needs_input": "create_clone_parent",
                        "message": f"Clone parent folder does not exist: {clone_parent}. Ask whether to create it before cloning.",
                        "source_url": source,
                        "clone_parent": str(parent),
                    }
                parent.mkdir(parents=True, exist_ok=True)
            elif not parent.is_dir():
                return {
                    "blocked": True,
                    "message": f"Clone parent exists but is not a folder: {clone_parent}",
                    "source_url": source,
                    "clone_parent": str(parent),
                }
            path = str(clone_recipe_repository(source, clone_parent))
        if not path:
            raise ValueError("source_path is required for action=start, or provide source_url with fields.clone_parent.")
        draft = create_recipe_draft(path, source_url=source_url, use_ai=True)
        return {"draft": _draft_summary(draft)}
    if normalized == "show":
        draft, response = _get_draft_or_response(normalized, draft_id)
        if response:
            return response
        return {"draft": _draft_summary(draft)}
    if normalized == "update":
        draft, response = _get_draft_or_response(normalized, draft_id)
        if response:
            return response
        for key in ("name", "version", "commands", "warnings"):
            if key in fields:
                setattr(draft, key, fields[key])
        save_draft(draft)
        return {"draft": _draft_summary(draft)}
    if normalized == "refine":
        draft, response = _get_draft_or_response(normalized, draft_id)
        if response:
            return response
        if instruction.strip():
            draft.warnings.append("Manual refinement requested; update fields.commands explicitly before creation.")
            save_draft(draft)
        return {"draft": _draft_summary(draft)}
    if normalized == "test":
        draft, response = _get_draft_or_response(normalized, draft_id)
        if response:
            return response
        result = test_recipe_draft_command(
            draft,
            command_name=command_name,
            query=str(fields.get("query", "") or fields.get("test_query", "")),
        )
        return {"draft": _draft_summary(get_draft(draft.id)), "result": asdict(result)}
    if normalized == "create":
        draft, response = _get_draft_or_response(normalized, draft_id)
        if response:
            return response
        recipe = create_recipe_from_draft(draft, overwrite=overwrite)
        return {"draft": _draft_summary(get_draft(draft.id)), "recipe": _recipe_summary(recipe)}
    if normalized == "enable":
        draft, response = _get_draft_or_response(normalized, draft_id)
        if response:
            return response
        recipe = get_recipe(draft.created_recipe_id)
        recipe.enabled = bool(enable)
        save_recipe(recipe)
        return {"draft": _draft_summary(get_draft(draft.id)), "recipe": _recipe_summary(recipe)}
    if normalized == "promote":
        draft, response = _get_draft_or_response(normalized, draft_id)
        if response:
            return response
        recipe = promote_recipe(draft.created_recipe_id, enabled=True)
        return {"draft": _draft_summary(get_draft(draft.id)), "recipe": _recipe_summary(recipe)}
    if normalized == "delete":
        if draft_id:
            draft = get_draft(draft_id)
            if draft.created_recipe_id:
                removed = remove_recipe(draft.created_recipe_id)
                if delete_files:
                    delete_source_folder(removed.source_path)
            delete_draft(draft_id)
            return {"deleted_draft_id": draft_id, "deleted_files": bool(delete_files)}
        recipe_id_value = str(fields.get("recipe_id", "") or fields.get("tool_id", "")).strip()
        if not recipe_id_value:
            raise ValueError("draft_id or fields.recipe_id is required for action=delete.")
        removed = remove_recipe(recipe_id_value)
        if delete_files:
            delete_source_folder(removed.source_path)
        return {"deleted_recipe_id": recipe_id_value, "deleted_files": bool(delete_files)}
    raise ValueError(f"Unknown Tool Recipe builder action: {action}")
