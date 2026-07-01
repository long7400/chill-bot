# 0001 Harness-First Development

Date: 2026-05-05

## Status

Historical / imported from the Harness setup baseline.

Current note: Chill-Bot now has implemented frontend and backend source trees.
This record explains why the harness structure exists; it is not a current
claim that the repo has no application code.

## Context

At the time this decision was written, the source project had not yet been
scaffolded and the harness was installed first.

The project will likely involve human direction plus agent implementation over
many evolving stories. A single massive specification is not enough for safe
agent work because it becomes hard to locate current truth, risk, proof, and
change history.

## Decision

Create Harness v0 before scaffolding product code.

Harness v0 defines:

- Agent entrypoint.
- Product doc split.
- Feature intake and risk lanes.
- Story packet templates.
- Decision records.
- Test matrix.
- Harness backlog.

This historical decision created only harness structure; the Chill-Bot app code
was added later.

## Consequences

Positive:

- Agents have a clear operating model before implementation starts.
- Product truth can split away from the massive spec.
- Risky work has a slower lane before code changes.
- Harness growth becomes part of the work.

Tradeoffs:

- Some docs are placeholders until real stories exercise them.
- Validation commands are only contracts until implementation begins.
- The harness must stay small enough to revise from real friction.
