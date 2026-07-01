# Harness Components

This taxonomy maps the Chill-Bot harness to the parts of the repo that support
agent work.

| Component | Status | Local surface | Notes |
| --- | --- | --- | --- |
| Project memory | Covered | `README.md`, `docs/`, `docs/decisions/` | Durable context lives in concise markdown and selected decisions. |
| Context selection | Covered | `AGENTS.md`, `docs/CONTEXT_RULES.md` | Agents should load context by task type, not by reading all docs. |
| Task state | Partial | `docs/stories/`, `docs/TEST_MATRIX.md`, optional `harness.db` | Markdown is committed; local database is ignored. |
| Tool access | Partial | `scripts/schema/`, optional `scripts/bin/harness-cli` | CLI may exist locally but is not committed. |
| Verification | Covered | `README.md`, `.github/workflows/ci.yml`, `docs/TEST_MATRIX.md` | Frontend and backend have separate proof commands. |
| Observability | Partial | `docs/TRACE_SPEC.md`, optional CLI traces | Trace recording is advisory unless the local CLI exists. |
| Intervention recording | Partial | `docs/decisions/`, `docs/stories/`, optional CLI interventions | Keep human/CI corrections durable when they change future behavior. |
| Entropy control | Covered | `docs/HARNESS_BACKLOG.md`, `docs/IMPROVEMENT_PROTOCOL.md` | Record repeated friction without bloating entry docs. |

## Source Ownership

| Repo area | Harness role |
| --- | --- |
| `frontend/` | User-facing console source and frontend proof. |
| `backend/src/` | Python runtime source and backend proof. |
| `.github/` | Repo-level automation for both source trees. |
| `docs/` | Agent-facing operating model and durable decisions. |
| `scripts/schema/` | Durable-layer schema reference. |

## Gaps

- No committed Harness CLI source or binary exists in this repo.
- No committed `harness.db` state exists; local state is intentionally ignored.
- No dashboard exists for traces or backlog items.
- Story packets should be created only for selected work, not generated in bulk.
