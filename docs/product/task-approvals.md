# Task Approvals

Task approvals are background workflow approval requests. They are separate from
agent interrupt approvals that happen inside an interactive conversation.

## Contract

- `tasks.py` owns durable approval truth in `approval_requests` and
  `approval_channel_refs`.
- Channel adapters may keep in-memory lookup state only to map platform replies
  or button actions back to the full workflow `resume_token`.
- A task approval decision is one-shot. After one surface approves or denies the
  request, later channel replies should report that the approval is no longer
  pending.
- Web approvals continue to call the workflow approval responder directly and do
  not depend on channel in-memory state.
- Cross-channel resolution remains durable: once a request is resolved, the
  stored channel message refs are used to update the other channel prompts.
- Channel message refs stored in `approval_channel_refs` are opaque to
  `tasks.py`, but must contain enough adapter-owned address data to update the
  original prompt after in-memory channel lookup state is lost.

## Channel Notes

- Telegram resolves button callbacks by message id, even though callback data
  carries a token prefix. Telegram-scoped cleanup must not remove pending task
  approvals for other channels.
- Slack resolves button callbacks by message timestamp and text replies by DM
  channel alias. Durable Slack refs include both DM channel and message
  timestamp; the timestamp remains the in-memory registry primary key.
- Discord, SMS, and WhatsApp resolve text replies by their channel or sender key.

## Non-Goals

- Do not move durable approval state out of `tasks.py`.
- Do not combine task approvals with agent interrupt approvals.
- Do not change workflow approval API behavior as part of channel coordination
  cleanup.
