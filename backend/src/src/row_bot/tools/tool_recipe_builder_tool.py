"""Global Tool Recipe builder utility."""

from __future__ import annotations

import json

from langchain_core.tools import StructuredTool
from pydantic import BaseModel, Field

from row_bot.tool_recipes.builder import tool_recipe_builder
from row_bot.tools import registry
from row_bot.tools.base import BaseTool


class _ToolRecipeBuilderInput(BaseModel):
    action: str = Field(
        description="One of: start, show, list, refine, update, test, create, enable, promote, delete."
    )
    source_path: str = Field(default="", description="Local repo/folder path for action=start.")
    source_url: str = Field(default="", description="Repo URL or label for action=start.")
    draft_id: str = Field(default="", description="Tool Recipe draft id for draft actions.")
    instruction: str = Field(default="", description="Natural-language refinement instruction for action=refine.")
    command_name: str = Field(default="", description="Optional draft command name for action=test; defaults to first command.")
    fields: dict = Field(
        default_factory=dict,
        description=(
            "Extra fields. For action=start with a repo URL, pass clone_parent; if the user approves creating a "
            "missing parent, pass create_clone_parent=true. For delete, pass recipe_id."
        ),
    )
    enable: bool = Field(default=True, description="Whether action=enable should enable or disable the created recipe.")
    overwrite: bool = Field(default=False, description="Overwrite existing Tool Recipe config during action=create.")
    delete_files: bool = Field(default=False, description="Also delete managed Tool Recipe files when deleting. Usually false.")


def _run_builder(
    action: str,
    source_path: str = "",
    source_url: str = "",
    draft_id: str = "",
    instruction: str = "",
    command_name: str = "",
    fields: dict | None = None,
    enable: bool = True,
    overwrite: bool = False,
    delete_files: bool = False,
) -> str:
    result = tool_recipe_builder(
        action,
        source_path=source_path,
        source_url=source_url,
        draft_id=draft_id,
        instruction=instruction,
        command_name=command_name,
        fields=fields or {},
        enable=enable,
        overwrite=overwrite,
        delete_files=delete_files,
    )
    return json.dumps(result, indent=2, default=str)


class ToolRecipeBuilderTool(BaseTool):
    @property
    def name(self) -> str:
        return "tool_recipe_builder"

    @property
    def display_name(self) -> str:
        return "Tool Recipe Builder"

    @property
    def description(self) -> str:
        return (
            "Create reusable Tool Recipes from GitHub repos or local folders. "
            "Use this when the user asks to turn a repo/folder into a reusable tool."
        )

    @property
    def enabled_by_default(self) -> bool:
        return True

    @property
    def inference_keywords(self) -> list[str]:
        return [
            "tool recipe",
            "turn repo into a tool",
            "add github repo as tool",
            "create tool from repo",
            "repo as a tool",
        ]

    def execute(self, query: str) -> str:
        return _run_builder("list")

    def as_langchain_tools(self) -> list:
        return [
            StructuredTool.from_function(
                func=_run_builder,
                name="tool_recipe_builder",
                description=(
                    "Use when the user asks to create, add, generate, or turn a GitHub repo/local folder into a "
                    "Row-Bot Tool Recipe. Start with action='start'. If the user gives a repo URL, pass it as "
                    "source_url and pass fields.clone_parent when provided; if clone_parent is missing or must be "
                    "created, ask for it. Show proposed commands before action='create'. Use action='promote' only "
                    "after explicit user request to make the recipe available in normal chat. Use this tool for Tool "
                    "Recipe lifecycle state; shell is only for extra inspection or approved testing, not manual "
                    "registration."
                ),
                args_schema=_ToolRecipeBuilderInput,
            )
        ]


registry.register(ToolRecipeBuilderTool())
