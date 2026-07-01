from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class ToolRecipe:
    id: str
    name: str
    source_url: str
    source_path: str
    version: str = "1.0.0"
    enabled: bool = False
    commands: list[dict[str, Any]] = field(default_factory=list)
    promoted_plugin_id: str = ""
    promoted_at: str = ""


@dataclass(frozen=True)
class ToolRecipeProposal:
    name: str
    version: str
    source_url: str
    source_path: str
    commands: list[dict[str, Any]]
    warnings: list[str] = field(default_factory=list)
    existing_manifest: bool = False

    def to_manifest(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "version": self.version,
            "commands": list(self.commands),
        }


@dataclass
class ToolRecipeDraft:
    id: str
    source_url: str
    source_path: str
    name: str
    version: str = "1.0.0"
    commands: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    test_results: dict[str, dict[str, Any]] = field(default_factory=dict)
    status: str = "draft"
    created_recipe_id: str = ""
    created_at: str = ""
    updated_at: str = ""

    def to_proposal(self) -> ToolRecipeProposal:
        return ToolRecipeProposal(
            name=self.name,
            version=self.version,
            source_url=self.source_url,
            source_path=self.source_path,
            commands=list(self.commands),
            warnings=list(self.warnings),
        )


@dataclass(frozen=True)
class ApprovalDecision:
    decision: str
    reason: str = ""

    @property
    def requires_approval(self) -> bool:
        return self.decision == "ask"


@dataclass(frozen=True)
class RecipeCommandResult:
    command: str
    cwd: str
    returncode: int | None
    stdout: str = ""
    stderr: str = ""
    decision: ApprovalDecision | None = None

    @property
    def ran(self) -> bool:
        return self.returncode is not None

    @property
    def ok(self) -> bool:
        return self.returncode == 0
