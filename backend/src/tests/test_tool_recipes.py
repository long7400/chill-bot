from __future__ import annotations

import importlib
import json
import shlex
import sys
from pathlib import Path

def _fresh_tool_recipe_modules(tmp_path, monkeypatch):
    monkeypatch.setenv("ROW_BOT_DATA_DIR", str(tmp_path / ".row-bot"))
    for name in list(sys.modules):
        if name.startswith("row_bot.tool_recipes") or name in {
            "row_bot.plugins.registry",
            "row_bot.plugins.state",
        }:
            sys.modules.pop(name, None)
    storage = importlib.import_module("row_bot.tool_recipes.storage")
    manifest = importlib.import_module("row_bot.tool_recipes.manifest")
    proposal = importlib.import_module("row_bot.tool_recipes.proposal")
    runner = importlib.import_module("row_bot.tool_recipes.runner")
    builder = importlib.import_module("row_bot.tool_recipes.builder")
    plugin_bridge = importlib.import_module("row_bot.tool_recipes.plugin_bridge")
    return storage, manifest, proposal, runner, builder, plugin_bridge

def test_tool_recipe_manifest_prefers_core_filename_and_reads_legacy_names(tmp_path, monkeypatch):
    _storage, manifest, proposal, _runner, _builder, _plugin_bridge = _fresh_tool_recipe_modules(tmp_path, monkeypatch)
    source = tmp_path / "helper"
    source.mkdir()
    (source / "custom-tool.json").write_text(
        json.dumps({"name": "Legacy Helper", "commands": [{"name": "Read", "command": "python3 -V"}]}),
        encoding="utf-8",
    )

    parsed = manifest.parse_recipe_manifest(str(source))
    assert parsed["name"] == "Legacy Helper"
    assert parsed["commands"][0]["name"] == "Read"

    recipe_proposal = proposal.propose_recipe(str(source))
    written = manifest.write_recipe_manifest(str(source), recipe_proposal)
    assert written.name == "row-bot-tool-recipe.json"

def test_tool_recipe_storage_migrates_straightforward_legacy_capsules(tmp_path, monkeypatch):
    data_dir = tmp_path / ".row-bot"
    legacy_dir = data_dir / "developer"
    legacy_dir.mkdir(parents=True)
    source = tmp_path / "source"
    source.mkdir()
    (legacy_dir / "tool_capsules.json").write_text(
        json.dumps({
            "capsules": [{
                "id": "legacy-helper",
                "name": "Legacy Helper",
                "source_url": "local://legacy-helper",
                "installed_path": str(source),
                "enabled": True,
                "commands": [{"name": "Read", "command": "python3 -V"}],
            }]
        }),
        encoding="utf-8",
    )

    storage, _manifest, _proposal, _runner, _builder, _plugin_bridge = _fresh_tool_recipe_modules(tmp_path, monkeypatch)

    recipes = storage.list_recipes()
    assert [recipe.id for recipe in recipes] == ["legacy-helper"]
    assert (data_dir / "tool_recipes" / "recipes.json").exists()

def test_tool_recipe_runner_runs_safe_commands_and_blocks_shell_operators(tmp_path, monkeypatch):
    storage, _manifest, _proposal, runner, _builder, _plugin_bridge = _fresh_tool_recipe_modules(tmp_path, monkeypatch)
    source = tmp_path / "runner"
    source.mkdir()
    recipe = storage.ToolRecipe(
        id="runner",
        name="Runner",
        source_url="local://runner",
        source_path=str(source),
        enabled=True,
    )
    command = f"{shlex.quote(sys.executable)} -c \"print('ok')\""

    result = runner.run_recipe_command(recipe, command)
    blocked = runner.run_recipe_command(recipe, "python3 -V && echo bad")

    assert result.ok
    assert result.stdout.strip() == "ok"
    assert blocked.returncode is None
    assert blocked.decision is not None
    assert blocked.decision.decision == "block"
    assert "shell control operator" in blocked.stderr

def test_tool_recipe_builder_lifecycle_and_plugin_bridge(tmp_path, monkeypatch):
    storage, _manifest, _proposal, _runner, builder, plugin_bridge = _fresh_tool_recipe_modules(tmp_path, monkeypatch)
    source = tmp_path / "helper"
    source.mkdir()
    (source / "README.md").write_text("hello recipe", encoding="utf-8")

    started = builder.tool_recipe_builder("start", source_path=str(source), source_url="local://helper")
    draft_id = started["draft"]["id"]
    created = builder.tool_recipe_builder("create", draft_id=draft_id)
    promoted = builder.tool_recipe_builder("promote", draft_id=draft_id)

    recipe = storage.get_recipe(created["recipe"]["id"])
    assert recipe.promoted_plugin_id == promoted["recipe"]["promoted_plugin_id"]

    warnings = plugin_bridge.register_promoted_recipes_with_plugins()
    assert warnings == []

    from row_bot.plugins import registry as plugin_registry

    manifest = plugin_registry.get_manifest(recipe.promoted_plugin_id)
    assert manifest is not None
    assert "tool-recipe" in manifest.tags
    assert plugin_registry.get_plugin_tools(recipe.promoted_plugin_id)

def test_studio_tools_are_absent_and_tool_recipe_builder_is_registered():
    import row_bot.tools as tools

    names = {tool.name for tool in tools.registry.get_all_tools()}
    assert "tool_recipe_builder" in names
    assert "custom_tool_builder" not in names
    assert "developer" not in names
