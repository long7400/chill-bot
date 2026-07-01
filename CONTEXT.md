# Chill-Bot

Chill-Bot is an AI assistant workspace with background workflows, channel adapters,
tools, memory, and an admin console. This glossary names product concepts that
need to stay distinct during architecture work.

## Language

**Task Approval**:
An approval request created by a background workflow when a paused workflow run
needs an operator decision before it can continue.
_Avoid_: Agent interrupt approval, tool approval, generic approval

**Agent Interrupt Approval**:
An approval request created by the agent/tool execution path when a tool action
needs permission during an interactive conversation.
_Avoid_: Task approval, workflow approval
