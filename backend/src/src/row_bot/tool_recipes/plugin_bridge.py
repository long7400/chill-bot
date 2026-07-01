from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from langchain_core.tools import StructuredTool
from pydantic import BaseModel, Field

from row_bot.tool_recipes.models import ToolRecipe
from row_bot.tool_recipes.runner import result_to_text, run_recipe_command, substitute_query
from row_bot.tool_recipes.storage import command_tool_name, list_recipes, promoted_plugin_id


class _RecipeCommandInput(BaseModel):
    query: str = Field(default="", description="Optional user input for the recipe command.")


class RecipePluginTool:
    def __init__(self, recipe: ToolRecipe):
        self.recipe = recipe

    @property
    def name(self) -> str:
        return self.recipe.promoted_plugin_id or promoted_plugin_id(self.recipe.id)

    @property
    def display_name(self) -> str:
        return self.recipe.name

    @property
    def description(self) -> str:
        return f"Promoted Tool Recipe from {self.recipe.source_url}"

    @property
    def destructive_tool_names(self) -> set[str]:
        # The recipe runner performs the detailed safety decision per command.
        return {command_tool_name(self.recipe, command) for command in self.recipe.commands}

    @property
    def background_allowed_tool_names(self) -> set[str]:
        return set()

    def execute(self, query: str) -> str:
        if not self.recipe.commands:
            return "Tool Recipe has no commands."
        return _run_promoted_recipe_command(self.recipe, self.recipe.commands[0], query)

    def as_langchain_tools(self) -> list:
        tools = []
        for command in self.recipe.commands:
            tool_name = command_tool_name(self.recipe, command)
            command_label = str(command.get("name", tool_name))
            command_text = str(command.get("command", ""))
            description = str(command.get("description", "")).strip()

            def _run(query: str = "", *, _command=command) -> str:
                return _run_promoted_recipe_command(self.recipe, _command, query)

            tools.append(
                StructuredTool.from_function(
                    func=_run,
                    name=tool_name,
                    description=(
                        f"{self.recipe.name} / {command_label}: "
                        f"{description or command_text}. Runs in the Tool Recipe source folder."
                    ),
                    args_schema=_RecipeCommandInput,
                )
            )
        return tools


def _current_approval_mode() -> str:
    try:
        from row_bot.agent import get_approval_mode

        return get_approval_mode()
    except Exception:
        from row_bot.approval_policy import DEFAULT_APPROVAL_MODE

        return DEFAULT_APPROVAL_MODE


def _run_promoted_recipe_command(recipe: ToolRecipe, command: dict[str, Any], query: str = "") -> str:
    command_text = str(command.get("command", "")).strip()
    if not command_text:
        return "Tool Recipe command is empty."
    command_text = substitute_query(command_text, query)
    result = run_recipe_command(recipe, command_text, _current_approval_mode())
    return result_to_text(result)


def build_manifest(recipe: ToolRecipe):
    from row_bot.plugins.manifest import PluginAuthor, PluginManifest, PluginProvides

    provides = PluginProvides(
        tools=[
            {
                "name": command_tool_name(recipe, command),
                "description": str(command.get("description") or command.get("command") or ""),
            }
            for command in recipe.commands
        ],
        skills=[],
    )
    return PluginManifest(
        id=recipe.promoted_plugin_id or promoted_plugin_id(recipe.id),
        name=recipe.name,
        version="1.0.0",
        min_row_bot_version="0.1.0",
        author=PluginAuthor(name="Tool Recipe"),
        description=f"Promoted Tool Recipe from {recipe.source_url}",
        icon="extension",
        tags=["tool-recipe"],
        repository=recipe.source_url,
        provides=provides,
        path=Path(recipe.source_path),
    )


def register_promoted_recipes_with_plugins() -> list[str]:
    from row_bot.plugins import registry as plugin_registry
    from row_bot.plugins import state as plugin_state

    warnings: list[str] = []
    for recipe in list_recipes():
        plugin_id = recipe.promoted_plugin_id
        if not plugin_id:
            continue
        manifest = build_manifest(recipe)
        plugin_registry.unregister_plugin(plugin_id)
        tools = [RecipePluginTool(recipe)] if plugin_state.is_plugin_enabled(plugin_id) else []
        warnings.extend(plugin_registry.register_plugin(manifest, tools=tools, skills=[]))
    return warnings
