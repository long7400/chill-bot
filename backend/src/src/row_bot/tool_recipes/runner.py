from __future__ import annotations

import json
import re
import shlex
import subprocess
from pathlib import Path
from typing import Any

from row_bot.approval_policy import DEFAULT_APPROVAL_MODE, decision_for_action, normalize_approval_mode
from row_bot.tool_recipes.models import ApprovalDecision, RecipeCommandResult, ToolRecipe

DEFAULT_RECIPE_TEST_QUERY = "python"

_BLOCKED_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = tuple(
    (re.compile(pattern, re.IGNORECASE), reason)
    for pattern, reason in (
        (r"\brm\s+(-|/)", "delete command"),
        (r"\bdel\s+", "delete command"),
        (r"\brmdir\s+", "directory removal command"),
        (r"\bremove-item\b", "file removal command"),
        (r"\bshutdown\b", "shutdown command"),
        (r"\bmkfs\b", "disk format command"),
        (r"\bgit\s+(push|commit|reset|checkout)\b", "git mutation command"),
        (r"\b(pip|uv|poetry|npm|pnpm|yarn|cargo|go)\s+install\b", "dependency install command"),
        (r"\b(curl|wget)\b", "network command"),
        (r"\binvoke-(webrequest|restmethod)\b", "network command"),
        (r"https?://", "network URL"),
        (r"\|\s*(sh|bash|powershell|pwsh|cmd)\b", "shell pipe command"),
    )
)


def split_command(command: str) -> list[str]:
    return shlex.split(command, posix=True)


def _unquoted_text(command: str) -> str:
    chars: list[str] = []
    in_single = False
    in_double = False
    escaped = False
    for char in command:
        if escaped:
            escaped = False
            if not in_single and not in_double:
                chars.append(char)
            continue
        if char == "\\" and in_double:
            escaped = True
            continue
        if char == "'" and not in_double:
            in_single = not in_single
            continue
        if char == '"' and not in_single:
            in_double = not in_double
            continue
        if not in_single and not in_double:
            chars.append(char)
    return "".join(chars)


def has_shell_control_operator(command: str) -> bool:
    text = _unquoted_text(command)
    return any(operator in text for operator in ("&&", "||", "|", ">", "<", ";", "$(", "`"))


def _first_command_name(command: str) -> str:
    try:
        parts = split_command(command)
    except Exception:
        return ""
    if not parts:
        return ""
    executable = re.split(r"[\\/]", parts[0])[-1].strip().lower()
    for suffix in (".exe", ".com", ".bat", ".cmd"):
        if executable.endswith(suffix):
            executable = executable[: -len(suffix)]
    return executable


def blocked_command_reason(command: str) -> str:
    if _first_command_name(command) == "format":
        return "disk format command"
    if has_shell_control_operator(command):
        return "shell control operator"
    for pattern, reason in _BLOCKED_PATTERNS:
        if pattern.search(command):
            return reason
    return ""


def classify_command_action(command: str) -> str:
    raw = str(command or "")
    text = raw.lower()
    unquoted = _unquoted_text(raw).lower()
    if blocked_command_reason(raw):
        return "blocked"
    if any(token in unquoted for token in (" pip install", "npm install", "pnpm install", "yarn install", "cargo install")):
        return "run_install"
    if any(token in unquoted for token in ("curl ", "wget ", "http://", "https://")):
        return "run_network"
    if any(token in text for token in ("urlopen(", "requests.get", "requests.post", "httpx.", "aiohttp.")):
        return "run_network"
    if any(token in unquoted for token in (" run dev", " start", "serve", "uvicorn", "flask run")):
        return "start_server"
    return "run_safe_command"


def decision_for_command(command: str, approval_mode: object = DEFAULT_APPROVAL_MODE) -> ApprovalDecision:
    blocked_reason = blocked_command_reason(command)
    if blocked_reason:
        return ApprovalDecision("block", f"Blocked Tool Recipe command: {blocked_reason}.")
    action = classify_command_action(command)
    read_only = action == "run_safe_command"
    decision = decision_for_action(normalize_approval_mode(approval_mode), read_only=read_only)
    if decision == "allow":
        return ApprovalDecision("allow", "Allowed by current approval policy." if not read_only else "Read-only command.")
    if decision == "block":
        return ApprovalDecision("block", "Tool Recipe command is blocked by this thread's approval mode.")
    return ApprovalDecision("ask", "Tool Recipe command requires approval before running.")


def classify_recipe_command(command: str, approval_mode: object = DEFAULT_APPROVAL_MODE) -> dict[str, Any]:
    action = classify_command_action(command)
    decision = decision_for_command(command, approval_mode)
    label_by_action = {
        "run_safe_command": "Local",
        "run_network": "Network",
        "run_install": "Install",
        "start_server": "Server",
        "blocked": "Blocked",
    }
    return {
        "action": action,
        "label": label_by_action.get(action, "Review"),
        "requires_approval": decision.requires_approval,
        "blocked": decision.decision == "block",
        "reason": decision.reason,
    }


def substitute_query(command: str, query: str = "", *, default_query: str = "") -> str:
    value = str(query or default_query or "")
    return str(command or "").replace("{query}", value.replace('"', '\\"'))


def run_recipe_command(
    recipe: ToolRecipe,
    command: str,
    approval_mode: object = DEFAULT_APPROVAL_MODE,
    *,
    timeout: int = 120,
) -> RecipeCommandResult:
    root = Path(recipe.source_path).expanduser().resolve()
    if not root.exists() or not root.is_dir():
        raise ValueError(f"Tool Recipe source folder does not exist: {recipe.source_path}")
    decision = decision_for_command(command, approval_mode)
    if decision.decision != "allow":
        return RecipeCommandResult(
            command=command,
            cwd=str(root),
            returncode=None,
            stderr=decision.reason,
            decision=decision,
        )
    completed = subprocess.run(
        split_command(command),
        cwd=str(root),
        shell=False,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    return RecipeCommandResult(
        command=command,
        cwd=str(root),
        returncode=completed.returncode,
        stdout=(completed.stdout or "")[-20_000:],
        stderr=(completed.stderr or "")[-20_000:],
        decision=decision,
    )


def result_to_text(result: RecipeCommandResult) -> str:
    payload: dict[str, Any] = {
        "command": result.command,
        "cwd": result.cwd,
        "ran": result.ran,
        "ok": result.ok,
        "returncode": result.returncode,
        "stdout": result.stdout[-12_000:],
        "stderr": result.stderr[-12_000:],
    }
    if result.decision:
        payload["decision"] = {
            "decision": result.decision.decision,
            "reason": result.decision.reason,
        }
    return json.dumps(payload, indent=2)
