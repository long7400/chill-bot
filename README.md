# Chill-Bot

Chill-Bot is a two-surface AI assistant workspace:

- `frontend/`: Next.js admin console for providers, channels, tools, workflows,
  knowledge, and system state.
- `backend/src/`: Python runtime, API surface, tools, channels, skills, tests,
  and static console assets.

This repository also carries a small project harness in `docs/` and `scripts/`.
The app is what users touch; the harness is what agents touch before they make
changes.

## Repository Layout

| Path | Purpose |
| --- | --- |
| `.github/` | Repo-level CI, label sync, issue templates, and Dependabot config for both frontend and backend. |
| `frontend/` | Next.js / TypeScript console. |
| `backend/src/` | Python backend runtime and test suite. |
| `docs/` | Harness operating docs, decisions, story templates, and validation expectations. |
| `scripts/schema/` | Versioned Harness durable-layer schema. |

Local runtime state is intentionally ignored: `.env*`, logs, local SQLite DBs,
`frontend/.next`, `frontend/node_modules`, `harness.db`, `.codex/`, and the
downloaded Harness CLI binary.

## Verification

Backend quick check:

```bash
cd backend/src
python3 -m compileall -q src/row_bot scripts tests/test_row_bot_runtime_brand_assets.py
python3 -m pytest -q tests/test_row_bot_runtime_brand_assets.py tests/test_startup_hardening.py tests/test_app_port.py tests/test_youtube_packaging.py
```

Frontend quick check:

```bash
cd frontend
bun run lint
bun run typecheck
bun run build
```

CI runs the same broad shape from `.github/workflows/ci.yml` with backend and
frontend jobs separated.

## Harness Flow

Start with these files before non-trivial changes:

1. `AGENTS.md`
2. `docs/FEATURE_INTAKE.md`
3. `docs/ARCHITECTURE.md`
4. `docs/TEST_MATRIX.md`
5. Relevant files under `docs/stories/`, `docs/product/`, and
   `docs/decisions/`

The local Harness durable layer uses `harness.db`, which is ignored. If the
repo has a local CLI at `scripts/bin/harness-cli`, it may be used to query or
record intake, stories, decisions, traces, and backlog items. If the binary is
absent, use the markdown docs as the source of truth and do not fabricate
durable state.

## Git Hygiene

Only one Git root should exist: the repository root. `backend/src/.gitignore`
and `backend/src/.gitattributes` are ordinary config files, not nested repos.
