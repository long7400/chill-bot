---
name: tool_recipe_builder_guide
display_name: Tool Recipe Builder Guide
icon: "extension"
description: Guidance for creating reusable Tool Recipes from local folders or repos.
tools:
  - tool_recipe_builder
tags:
  - tool-recipes
  - extensibility
---

# Tool Recipe Builder Guide

Use `tool_recipe_builder` when the user asks to turn a GitHub repo, local folder, or current project into a reusable Row-Bot Tool Recipe.

Default flow:
1. Start with `action="start"` and pass `source_url` or `source_path`.
2. Show the proposed recipe name, commands, and safety warnings before creating anything.
3. Use `action="refine"` when the user asks to adjust commands or behavior.
4. Use `action="test"` for a smoke test when requested.
5. Use `action="create"` only after the user accepts the draft.
6. Use `action="promote"` only when the user explicitly wants the recipe available through normal chat/plugin tools.
7. Use `action="delete"` or `action="remove_promoted"` to remove Row-Bot metadata without deleting the source folder.

Rules:
- Tool Recipes are core agent extensions, not Studio workspaces.
- Commands run in the recipe source folder.
- Do not use shell operators in manifest commands. Put complex behavior in a script inside the source repo.
- Keep commands reviewable and narrow. Read-only commands are preferred.
- Network, install, destructive, or write-heavy commands should be rejected or require approval through the shared approval policy.
- Do not promise Docker sandboxing, remote execution, marketplace install, or server recipes in this phase.
