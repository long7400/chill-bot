# Architecture

Chill-Bot is a small monorepo with a TypeScript frontend and a Python backend.
The root repo owns Git, CI, and harness docs; source code stays in the two app
trees below.

## Source Map

| Area | Path | Role |
| --- | --- | --- |
| Frontend console | `frontend/` | Next.js app, admin UI, API route facades, React Query hooks, mock/external adapter layer, Prisma schema. |
| Backend runtime | `backend/src/` | Python runtime, tools, channels, provider routing, FastAPI/console surfaces, static assets, bundled skills, tests. |
| Repo automation | `.github/` | Workflows, labels, issue templates, Dependabot across both app trees. |
| Harness docs | `docs/` | Agent-facing operating model, decisions, story templates, validation expectations. |
| Harness schema | `scripts/schema/` | Versioned durable-layer schema for local `harness.db`. |

## Current Boundaries

Frontend code should keep UI state, client validation, mock/external API
adapters, and user-facing workflows in `frontend/`. Backend runtime behavior,
tool execution, provider credentials, channels, skills, and Python tests belong
in `backend/src/`.

Do not create nested Git repositories inside either app tree. `backend/src` has
its own `.gitignore` and `.gitattributes`, but the only Git root is the project
root.

## Frontend Shape

- `frontend/src/app/`: Next.js app routes and API route facades.
- `frontend/src/components/`: admin console components and UI primitives.
- `frontend/src/lib/api/`: contracts, validation, mock data, external adapter,
  and React Query hooks.
- `frontend/prisma/`: frontend-local Prisma schema; runtime DB files are
  ignored.

Frontend proof normally starts with:

```bash
cd frontend
bun run lint
bun run typecheck
bun run build
```

## Backend Shape

- `backend/src/src/row_bot/`: Python package for runtime, providers, tools,
  channels, web views, skills, and task orchestration.
- `backend/src/tests/`: backend test suite.
- `backend/src/bundled_skills/` and `backend/src/tool_guides/`: runtime skill
  data loaded by the app. Do not delete these `SKILL.md` files as generic docs.
- `backend/src/static/` and `backend/src/templates/`: console assets and views.

Backend proof normally starts with:

```bash
cd backend/src
python3 -m compileall -q src/row_bot scripts tests/test_row_bot_runtime_brand_assets.py
python3 -m pytest -q tests/test_row_bot_runtime_brand_assets.py tests/test_startup_hardening.py tests/test_app_port.py tests/test_youtube_packaging.py
```

## Boundary Rules

- Parse unknown input at the API or adapter boundary before it reaches inner
  runtime logic.
- Keep credentials, tokens, local DBs, and generated artifacts out of Git.
- When behavior changes across frontend and backend, update contracts in both
  source trees and record the proof in `docs/TEST_MATRIX.md` or a story packet.
- When source layout, CI behavior, or harness process changes, update the
  relevant docs and record a decision if the rule should outlive the task.
