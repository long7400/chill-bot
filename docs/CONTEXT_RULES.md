# Context Rules

Use enough context to make the change safely, then stop. The goal is not to
load every harness file; the goal is to load the right files for the task.

## Default Reads

| Task type | Read first |
| --- | --- |
| Tiny docs or config fix | `AGENTS.md`, `README.md`, exact file being changed. |
| Frontend change | `README.md`, `docs/ARCHITECTURE.md`, touched files under `frontend/`, relevant API contracts/hooks. |
| Backend change | `README.md`, `docs/ARCHITECTURE.md`, touched files under `backend/src/src/row_bot/`, relevant tests. |
| CI or repo layout change | `README.md`, `docs/ARCHITECTURE.md`, `.github/workflows/*`, related tests that inspect paths. |
| Harness process change | `AGENTS.md`, `docs/HARNESS.md`, `docs/FEATURE_INTAKE.md`, `docs/TEST_MATRIX.md`, relevant decisions/templates. |

## Lane Guidance

| Lane | Harness context budget | Shape |
| --- | --- | --- |
| Tiny | Very small | Read the entry docs and the exact file. Patch directly. |
| Normal | Focused | Add relevant architecture, contracts, tests, and proof commands. Create/update a story only when useful. |
| High-risk | Broader | Read relevant decisions, product docs, story templates, validation expectations, and security/API boundaries before editing. |

## Retrieval Triggers

| Trigger | Add this context |
| --- | --- |
| Auth, secrets, tokens, credentials, or provider access | Relevant backend provider/auth modules, tests, and decisions. Treat as high-risk. |
| Public API shape or frontend/backend contract changes | `frontend/src/lib/api/*`, relevant backend API/schema files, and tests. |
| Runtime skill behavior | `backend/src/src/row_bot/skills*.py`, `backend/src/bundled_skills/*/SKILL.md`, `backend/src/tool_guides/*/SKILL.md`. |
| GitHub Actions or repo structure | Root `.github/`, `README.md`, path-sensitive backend tests. |
| Validation claim | `docs/TEST_MATRIX.md` and the command output for the touched surface. |
| Harness durable-layer work | `docs/HARNESS.md`, `scripts/schema/`, and local CLI output if `scripts/bin/harness-cli` exists. |

## CLI Context

If `scripts/bin/harness-cli` exists locally, `scripts/bin/harness-cli query
matrix` is useful. If it is absent, do not spend time trying to reconstruct it;
read `docs/TEST_MATRIX.md` instead.

## Anti-Bloat Rules

- Prefer `rg` and targeted file reads over opening whole directories.
- Do not paste long docs, transcripts, or generated reports into new docs.
- Keep final evidence tied to commands actually run.
- Leave unrelated historical harness reference files alone unless the request is
  explicitly about harness process or maturity.
