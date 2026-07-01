# Scripts

This folder currently stores the versioned Harness durable-layer schema.

## Harness Schema

| Path | Purpose |
| --- | --- |
| `schema/001-init.sql` | Initial durable-layer tables. |
| `schema/002-story-verify.sql` | Story verification fields. |
| `schema/003-tool-registry.sql` | Tool registry tables. |
| `schema/004-intervention.sql` | Human/CI/agent intervention records. |
| `schema/005-tool-extensions.sql` | Tool metadata extensions. |

The local database is `harness.db` and is ignored by Git. The local CLI binary,
when present, lives at `scripts/bin/harness-cli` and is also ignored. Do not
commit downloaded binaries or local database files.

If the CLI exists locally, useful commands include:

```bash
scripts/bin/harness-cli init
scripts/bin/harness-cli migrate
scripts/bin/harness-cli query matrix
scripts/bin/harness-cli query backlog --open
```

If the CLI is absent, use the markdown docs in `docs/` and the SQL schema here
as the durable-layer reference.
