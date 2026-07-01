# Product Docs

Use this folder for accepted Chill-Bot product contracts that should outlive a
single chat or implementation turn.

The current source already has major surfaces:

- Frontend admin console for providers, channels, tools, workflows, knowledge,
  notifications, audit, and system state.
- Backend runtime for providers, tools, channels, skills, task orchestration,
  web views, and API schemas.

Create domain files here only when behavior is intentionally accepted or
changed. Do not copy source files, test output, transcripts, or large course
notes into this folder.

## Update Rule

When product behavior changes:

1. Update the affected source and tests.
2. Add or update the relevant product doc only if the behavior is durable.
3. Update or create a story packet when the work is larger than a tiny patch.
4. Record a decision when the change affects architecture, scope, risk, API
   shape, data ownership, or proof expectations.
