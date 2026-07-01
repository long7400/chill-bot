# Harness

The Chill-Bot harness is the small set of repo-local instructions, templates,
and proof records that help coding agents change the app safely without loading
the whole repository into context.

The app is what users touch. The harness is what agents touch before and after
work.

## Operating Loop

```text
Human request
  -> intake lane
  -> relevant source/docs
  -> smallest safe change
  -> frontend/backend proof
  -> docs, story, or decision update when useful
```

Every task may produce two kinds of output:

1. Product delta: code, tests, API shape, UI behavior, runtime assets, or CI.
2. Harness delta: better docs, validation expectations, story packets, or
   decision records that reduce future ambiguity.

Do not create harness delta by default. Add it only when the change affects
behavior, architecture, proof expectations, source layout, or repeated friction.

## Current Scope

This harness covers an existing monorepo:

- Frontend: `frontend/` Next.js console.
- Backend: `backend/src/` Python runtime.
- Repo automation: root `.github/`.
- Harness docs: `docs/`.
- Durable schema: `scripts/schema/`.

The harness does not own generated build output, local env files, logs, local
databases, `.codex/`, `.idea/`, `frontend/node_modules`, or downloaded binaries.

## Durable Layer

The durable layer is optional in this checkout. Its local state is `harness.db`,
which is ignored. Its schema is versioned under `scripts/schema/`.

If `scripts/bin/harness-cli` exists locally, agents may use it to query or
record intake, stories, decisions, traces, and backlog items. The binary is a
local artifact and is not committed. If the binary is absent, use the markdown
docs as the source of truth and do not claim durable state was changed.

Useful local commands when the CLI exists:

```bash
scripts/bin/harness-cli query matrix
scripts/bin/harness-cli query backlog --open
scripts/bin/harness-cli intake --type <type> --summary <text> --lane <lane>
scripts/bin/harness-cli story add --id <id> --title <text> --lane <lane>
scripts/bin/harness-cli decision add --id <id> --title <text> --doc docs/decisions/<file>.md
scripts/bin/harness-cli trace --summary <text> --outcome <outcome>
```

## When To Update Harness Docs

Update harness docs when one of these changes:

- Source layout or ownership boundaries.
- GitHub workflow behavior.
- Validation commands or proof expectations.
- Risk classification rules.
- Accepted product behavior that needs durable context.
- Architecture or process decisions future agents should inherit.

Avoid adding transcript dumps, course notes, or broad summaries. Prefer small
rules, exact commands, and links to the relevant source files.

## Done Criteria

Before finalizing work, collect evidence appropriate to the touched surface:

- Frontend: lint, typecheck, and build when UI/API contract code changes.
- Backend: compile and focused pytest when Python runtime or tests change.
- Repo automation: YAML parse plus targeted workflow path checks.
- Harness-only docs: markdown review, stale-reference scan, and Git status.

If a check cannot run because local dependencies are missing, say so directly
and explain whether CI will install those dependencies.
