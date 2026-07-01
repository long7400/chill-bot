# Harness Maturity

This ladder describes the current Chill-Bot harness, not the upstream harness
template.

| Level | Status | Evidence |
| --- | --- | --- |
| H0: Scattered context | Retired | Repo now has `AGENTS.md`, `README.md`, and `docs/`. |
| H1: Stable entry docs | Achieved | `AGENTS.md`, `docs/README.md`, `docs/FEATURE_INTAKE.md`, `docs/ARCHITECTURE.md`. |
| H2: Validation surface | Achieved | `docs/TEST_MATRIX.md`, `.github/workflows/ci.yml`, frontend/backend commands in `README.md`. |
| H3: Durable decisions | Partial | `docs/decisions/` exists, but decisions should be pruned or rewritten when they no longer describe this repo. |
| H4: Durable operational state | Local-only | `scripts/schema/` exists; `harness.db` and the CLI binary are ignored. |
| H5: Observability loop | Planned | `docs/TRACE_SPEC.md` exists, but trace capture is not enforced. |

## Next Improvements

- Decide whether to keep the Harness CLI local-only or provide an install path.
- Replace generic historical decisions with Chill-Bot-specific decisions as real
  product and architecture choices settle.
- Add story packets only when selected work needs durable acceptance criteria.
- Keep entry docs compact; move specialized process detail into reference docs.
