from __future__ import annotations

import json
import logging
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

from row_bot.tool_recipes.manifest import parse_recipe_manifest, write_recipe_manifest
from row_bot.tool_recipes.models import ToolRecipe, ToolRecipeDraft, ToolRecipeProposal
from row_bot.tool_recipes.runner import blocked_command_reason
from row_bot.tool_recipes.storage import draft_id, now_iso, recipe_id, save_draft, save_recipe

logger = logging.getLogger(__name__)


def is_public_source(source_url: str) -> bool:
    return source_url.strip().startswith(("http://", "https://", "git@"))


def suggested_clone_name(source_url: str) -> str:
    text = source_url.rstrip("/").rsplit("/", 1)[-1]
    if text.endswith(".git"):
        text = text[:-4]
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", text).strip("-._")
    return slug or "tool-recipe-source"


def looks_like_recipe_source(path: Path) -> bool:
    indicators = (
        ".git",
        "row-bot-tool-recipe.json",
        ".row-bot-tool-recipe.json",
        "tool-recipe.json",
        "row-bot-custom-tool.json",
        ".row-bot-custom-tool.json",
        "custom-tool.json",
        "README.md",
        "README.rst",
        "README.txt",
        "readme.md",
        "package.json",
        "pyproject.toml",
        "setup.py",
        "requirements.txt",
        "Cargo.toml",
        "go.mod",
        "Makefile",
    )
    return path.exists() and path.is_dir() and any((path / name).exists() for name in indicators)


def clone_recipe_repository(repo_url: str, destination_parent: str) -> Path:
    source = str(repo_url or "").strip()
    if not source:
        raise ValueError("Repository URL is required.")
    parent = Path(destination_parent).expanduser().resolve()
    if not parent.exists() or not parent.is_dir():
        raise ValueError(f"Clone destination folder does not exist: {destination_parent}")
    target = parent / suggested_clone_name(source)
    if target.exists():
        if target.is_dir():
            return target
        raise FileExistsError(f"Clone target already exists and is not a folder: {target}")
    subprocess.run(
        ["git", "clone", source, str(target)],
        cwd=str(parent),
        check=True,
        capture_output=True,
        text=True,
        timeout=600,
    )
    return target


def friendly_recipe_name(root: Path, source_url: str = "") -> str:
    base = suggested_clone_name(source_url) if source_url else root.name
    words = re.split(r"[-_.\s]+", base)
    title = " ".join(word.capitalize() for word in words if word)
    return f"{title or 'Tool'} Tool Recipe"


def _first_existing(root: Path, names: list[str]) -> Path | None:
    for name in names:
        path = root / name
        if path.exists() and path.is_file():
            return path
    return None


def _add_command(commands: list[dict[str, Any]], name: str, command: str, description: str) -> None:
    if blocked_command_reason(command):
        return
    if any(item.get("name") == name or item.get("command") == command for item in commands):
        return
    commands.append({"name": name, "command": command, "description": description})


def deterministic_recipe_proposal(root: Path, *, source_url: str = "") -> ToolRecipeProposal:
    commands: list[dict[str, Any]] = []
    warnings: list[str] = []
    _add_command(
        commands,
        "List files",
        "python -c \"from pathlib import Path; print('\\n'.join(str(p) for p in sorted(Path('.').iterdir())[:80]))\"",
        "List top-level files in this recipe source.",
    )
    readme = _first_existing(root, ["README.md", "README.rst", "README.txt", "readme.md"])
    if readme:
        _add_command(
            commands,
            "Show README",
            f"python -c \"from pathlib import Path; print(Path({readme.name!r}).read_text(encoding='utf-8', errors='replace')[:6000])\"",
            "Print the first part of the repository README.",
        )
    else:
        warnings.append("No README file found; generated commands may need extra review.")

    if (root / "package.json").exists():
        _add_command(
            commands,
            "Show package scripts",
            "python -c \"import json; from pathlib import Path; data=json.loads(Path('package.json').read_text(encoding='utf-8')); print('\\n'.join(f'{k}: {v}' for k,v in sorted(data.get('scripts', {}).items())) or 'No package scripts')\"",
            "List package.json scripts without installing dependencies.",
        )
    if (root / "pyproject.toml").exists():
        _add_command(
            commands,
            "Show Python project metadata",
            "python -c \"from pathlib import Path; print(Path('pyproject.toml').read_text(encoding='utf-8', errors='replace')[:5000])\"",
            "Print pyproject.toml metadata.",
        )
    if (root / "Cargo.toml").exists():
        _add_command(
            commands,
            "Show Rust project metadata",
            "python -c \"from pathlib import Path; print(Path('Cargo.toml').read_text(encoding='utf-8', errors='replace')[:5000])\"",
            "Print Cargo.toml metadata.",
        )
    if len(commands) <= 2:
        warnings.append("Only generic read-only commands were inferred. Review and add domain-specific commands before promotion.")
    return ToolRecipeProposal(
        name=friendly_recipe_name(root, source_url),
        version="1.0.0",
        source_url=str(source_url or "").strip() or root.as_uri(),
        source_path=str(root),
        commands=commands[:8],
        warnings=warnings,
    )


def propose_recipe(source_path: str, *, source_url: str = "", use_ai: bool = False) -> ToolRecipeProposal:
    root = Path(source_path).expanduser().resolve()
    if not root.exists() or not root.is_dir():
        raise ValueError(f"Tool Recipe source folder does not exist: {source_path}")
    existing = parse_recipe_manifest(str(root))
    if existing.get("commands"):
        return ToolRecipeProposal(
            name=existing.get("name") or friendly_recipe_name(root, source_url),
            version=existing.get("version") or "1.0.0",
            source_url=str(source_url or "").strip() or root.as_uri(),
            source_path=str(root),
            commands=existing.get("commands", []),
            warnings=["Existing Tool Recipe manifest found; review before replacing."],
            existing_manifest=True,
        )
    return deterministic_recipe_proposal(root, source_url=source_url)


def create_recipe_draft(source_path: str, *, source_url: str = "", use_ai: bool = True) -> ToolRecipeDraft:
    proposal = propose_recipe(source_path, source_url=source_url, use_ai=use_ai)
    now = now_iso()
    draft = ToolRecipeDraft(
        id=draft_id(proposal.source_url, proposal.source_path),
        source_url=proposal.source_url,
        source_path=proposal.source_path,
        name=proposal.name,
        version=proposal.version,
        commands=list(proposal.commands),
        warnings=list(proposal.warnings),
        created_at=now,
        updated_at=now,
    )
    return save_draft(draft)


def register_recipe(
    source_url: str,
    *,
    name: str = "",
    version: str = "",
    source_path: str,
    commands: list[dict[str, Any]] | None = None,
    enabled: bool = False,
) -> ToolRecipe:
    root = Path(source_path).expanduser().resolve()
    manifest = parse_recipe_manifest(str(root))
    recipe_name = name or manifest.get("name") or friendly_recipe_name(root, source_url)
    recipe = ToolRecipe(
        id=recipe_id(source_url or recipe_name),
        name=recipe_name,
        source_url=str(source_url or "").strip() or root.as_uri(),
        source_path=str(root),
        version=version or manifest.get("version") or "1.0.0",
        enabled=enabled,
        commands=list(commands or manifest.get("commands") or []),
    )
    return save_recipe(recipe)


def create_recipe_from_draft(draft: ToolRecipeDraft, *, overwrite: bool = False) -> ToolRecipe:
    root = Path(draft.source_path).expanduser().resolve()
    if not root.exists() or not root.is_dir():
        raise ValueError(f"Tool Recipe source folder does not exist: {draft.source_path}")
    manifest_path = root / "row-bot-tool-recipe.json"
    if manifest_path.exists() and not overwrite:
        pass
    else:
        write_recipe_manifest(str(root), draft.to_proposal())
    recipe = register_recipe(
        draft.source_url,
        name=draft.name,
        version=draft.version,
        source_path=str(root),
        commands=draft.commands,
        enabled=False,
    )
    draft.created_recipe_id = recipe.id
    draft.status = "created"
    save_draft(draft)
    return recipe


def delete_source_folder(path: str) -> None:
    root = Path(path).expanduser().resolve()
    if root.exists() and root.is_dir():
        shutil.rmtree(root)
