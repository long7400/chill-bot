from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from row_bot.tool_recipes.models import ToolRecipeProposal

MANIFEST_FILENAMES = (
    "row-bot-tool-recipe.json",
    ".row-bot-tool-recipe.json",
    "tool-recipe.json",
    "row-bot-custom-tool.json",
    ".row-bot-custom-tool.json",
    "custom-tool.json",
    "row-bot-capsule.json",
    ".row-bot-capsule.json",
    "capsule.json",
)


def parse_recipe_manifest(source_path: str) -> dict[str, Any]:
    root = Path(source_path).expanduser().resolve()
    for filename in MANIFEST_FILENAMES:
        path = root / filename
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError(f"Tool Recipe manifest must be a JSON object: {path}")
        commands: list[dict[str, Any]] = []
        for item in data.get("commands", []):
            if not isinstance(item, dict):
                raise ValueError("Tool Recipe commands must be objects.")
            name = str(item.get("name", "")).strip()
            command = str(item.get("command", "")).strip()
            if not name or not command:
                raise ValueError("Tool Recipe commands require name and command.")
            commands.append(
                {
                    "name": name,
                    "command": command,
                    "description": str(item.get("description", "")).strip(),
                }
            )
        return {
            "name": str(data.get("name", "")).strip(),
            "version": str(data.get("version", "")).strip(),
            "commands": commands,
        }
    return {}


def write_recipe_manifest(source_path: str, proposal: ToolRecipeProposal) -> Path:
    root = Path(source_path).expanduser().resolve()
    root.mkdir(parents=True, exist_ok=True)
    manifest_path = root / "row-bot-tool-recipe.json"
    manifest_path.write_text(
        json.dumps(proposal.to_manifest(), indent=2, sort_keys=True),
        encoding="utf-8",
    )
    return manifest_path
