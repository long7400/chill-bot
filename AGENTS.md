# Agent Instructions

This repo has one Git root at the project root. Do not treat `backend/src` or
`frontend` as separate repositories.

## First Read

For non-trivial work, read only the context needed for the request:

- `README.md` for repo layout and verification commands.
- `docs/FEATURE_INTAKE.md` for tiny, normal, and high-risk lanes.
- `docs/ARCHITECTURE.md` for frontend/backend boundaries.
- `docs/TEST_MATRIX.md` for expected proof.
- Relevant `docs/product/`, `docs/stories/`, or `docs/decisions/` files when
  behavior, architecture, or validation expectations change.

## Source Boundaries

- Frontend code lives in `frontend/`.
- Backend code lives in `backend/src/`.
- GitHub metadata lives in root `.github/` and must cover both source trees.
- Harness policy docs live in `docs/`; durable schema lives in `scripts/schema/`.

## Harness Durable Layer

`harness.db` and `scripts/bin/harness-cli` are local runtime artifacts and are
ignored by Git. If the CLI exists locally, you may use it for query/recording.
If it is absent, rely on the markdown harness docs and do not claim durable
state was updated.

## Change Rules

- Keep docs concise; do not add large generated context dumps.
- Do not commit secrets, local databases, logs, caches, build outputs, or IDE
  state.
- Update harness docs only when they help the next agent or human make a safer
  decision.
- Before finalizing code changes, run the smallest relevant backend/frontend
  checks from `README.md` and report any skipped checks.
