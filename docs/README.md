# Harness Docs Map

This directory is the project harness for Chill-Bot. It is intentionally small
at the entry points and more detailed only where decisions or templates need to
be durable.

## Required Entry Points

- `HARNESS.md`: how the project uses the harness day to day.
- `FEATURE_INTAKE.md`: how requests become tiny, normal, or high-risk work.
- `ARCHITECTURE.md`: current frontend/backend source boundaries.
- `TEST_MATRIX.md`: validation commands and proof expectations.
- `CONTEXT_RULES.md`: how much harness context to load without bloating a task.

## Durable Project Memory

- `product/`: product contracts when behavior is accepted.
- `stories/`: selected story packets and backlog notes.
- `decisions/`: architecture and process decisions.
- `templates/`: reusable story, decision, and validation formats.

## Optional Harness Reference

Files such as `HARNESS_COMPONENTS.md`, `HARNESS_MATURITY.md`, `TRACE_SPEC.md`,
`TOOL_REGISTRY.md`, and `IMPROVEMENT_PROTOCOL.md` are reference material for
improving the harness itself. Do not read them for ordinary app changes unless
the request touches harness behavior, trace quality, tool registry behavior, or
process maturity.
