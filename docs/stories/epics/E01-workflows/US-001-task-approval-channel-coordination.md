# US-001 Task Approval Channel Coordination

## Status

implemented

## Lane

normal

## Product Contract

Background workflow task approvals continue to work from Telegram, Slack,
Discord, SMS, WhatsApp, and the web console. Durable approval truth stays in
`tasks.py`, while channel-facing in-memory lookup, aliases, and one-shot consume
behavior move behind a shared task approval module.

## Relevant Product Docs

- `docs/product/task-approvals.md`
- `docs/ARCHITECTURE.md`
- `CONTEXT.md`

## Acceptance Criteria

- Task approval lookup and consume behavior is tested through a shared
  channel-facing module interface.
- Slack preserves both message timestamp button lookup and DM channel text reply
  lookup.
- Telegram preserves message id button lookup and does not rely on the token
  prefix as durable truth.
- Discord, SMS, and WhatsApp preserve text reply approval and denial behavior.
- Agent interrupt approvals remain on their existing path and do not share task
  approval state.
- Web approve and deny endpoints continue to call the workflow approval responder
  without depending on channel in-memory state.
- Cross-channel resolution still flows through `approval_channel_refs` and
  `update_approval_message`.

## Design Notes

- Commands: none.
- Queries: no new database queries or schema changes.
- API: no public API contract change.
- Tables: keep `approval_requests` and `approval_channel_refs` as durable truth.
- Domain rules: Task Approval is distinct from Agent Interrupt Approval.
- UI surfaces: channel prompts may be edited or followed up exactly as current
  adapter behavior allows.

## Validation

When updating durable proof status, use numeric booleans:
`scripts/bin/harness-cli story update --id US-001-task-approval-channel-coordination --unit 1 --integration 1 --e2e 0 --platform 0`.

| Layer | Expected proof |
| --- | --- |
| Unit | `cd backend/src && python3 -m pytest -q tests/test_channels_task_approval.py` |
| Integration | `cd backend/src && python3 -m pytest -q tests/test_web_workflows.py tests/api/contracts/test_workflows.py tests/api/contracts/test_workflows_writes.py` |
| E2E | Not required for behavior-preserving channel coordination unless UI behavior changes. |
| Platform | Not required unless provider SDK behavior or local channel runtime startup changes. |
| Release | `cd backend/src && python3 -m compileall -q src/row_bot scripts tests/test_row_bot_runtime_brand_assets.py` |

## Harness Delta

Added a focused product contract for task approvals so future channel approval
cleanup does not blur durable workflow approvals with interactive agent
interrupt approvals.

## Evidence

Durable intake #1 and story `US-001-task-approval-channel-coordination` were
recorded before implementation.

Hostile review follow-up addressed: scoped Telegram cleanup so it cannot remove
other channels' pending task approvals, durable Slack refs that survive registry
loss, and alias reassignment cleanup that preserves the new owner.

- `cd backend/src && python3 -m pytest -q tests/test_channels_task_approval.py`
  passed: 4 tests.
- `cd backend/src && python3 -m compileall -q src/row_bot scripts tests/test_row_bot_runtime_brand_assets.py`
  passed.
- `cd backend/src && .venv/bin/python -m pytest -q tests/test_channels_task_approval.py tests/test_web_workflows.py tests/api/contracts/test_workflows.py tests/api/contracts/test_workflows_writes.py`
  passed: 72 tests.
- `cd backend/src && .venv/bin/python -m compileall -q src/row_bot scripts tests/test_row_bot_runtime_brand_assets.py`
  passed after creating the local Python 3.12 venv.
- `cd backend/src && .venv/bin/python -m pytest -q tests/test_channels_task_approval.py`
  passed after hostile review fixes: 8 tests.
- `cd backend/src && .venv/bin/python -m pytest -q tests/test_channels_task_approval.py tests/test_web_workflows.py tests/api/contracts/test_workflows.py tests/api/contracts/test_workflows_writes.py`
  passed after hostile review fixes: 76 tests.
- `cd backend/src && .venv/bin/python -m compileall -q src/row_bot scripts tests/test_row_bot_runtime_brand_assets.py`
  passed after hostile review fixes.
