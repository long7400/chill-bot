# Test Matrix

This file maps Chill-Bot behavior to proof. Use it as the quick validation
surface when a dedicated story packet does not exist yet.

## Baseline Commands

| Surface | Proof | Command |
| --- | --- | --- |
| Frontend | Lint | `cd frontend && bun run lint` |
| Frontend | Types | `cd frontend && bun run typecheck` |
| Frontend | Production build | `cd frontend && bun run build` |
| Backend | Compile | `cd backend/src && python3 -m compileall -q src/row_bot scripts tests/test_row_bot_runtime_brand_assets.py` |
| Backend | Focused runtime tests | `cd backend/src && python3 -m pytest -q tests/test_row_bot_runtime_brand_assets.py tests/test_startup_hardening.py tests/test_app_port.py tests/test_youtube_packaging.py` |
| Repo | YAML config | `ruby -e 'require "yaml"; ARGV.each { |f| YAML.load_file(f) }' .github/workflows/*.yml .github/*.yml .github/ISSUE_TEMPLATE/*.yml` |

## Proof Columns

| Story / Change | Unit | Integration | E2E | Platform | Evidence |
| --- | --- | --- | --- | --- | --- |
| Repo publish baseline | yes | partial | partial | no | Initial commit plus frontend lint/typecheck/build and backend focused tests. |
| Root GitHub config | no | yes | no | yes | `.github/workflows/ci.yml` covers `frontend/` and `backend/src/`; backend tests read root workflow paths. |
| Harness docs baseline | no | no | no | no | Entry docs describe current monorepo layout and verification commands. |

## Evidence Rules

- Unit proof covers pure logic and typed contracts.
- Integration proof covers API behavior, runtime imports, provider routing,
  persistence, or CI wiring.
- E2E proof covers browser-visible user flows.
- Platform proof covers GitHub Actions, packaging, OS-specific behavior, or
  local tooling that lower layers cannot prove.
- If a command is skipped, record the reason in the final response or story
  packet instead of claiming unsupported completion.
