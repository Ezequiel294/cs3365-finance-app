# Part 3 Prompts

Every spec-kit command run in Part 3 is recorded here, in the same commit as its raw output
(see [`../process.md`](../process.md#3-commits-raw-first-then-revisions)), so the commit that
adds an entry is that step's raw commit. Record the prompt exactly as typed. Under
**Context**, list every file or diagram given to the agent and why it was added.

Use this template for each entry. Under **Features**, add a `###` heading per feature
(for example `### 001-accounts-and-transaction-ingestion`) and demote its entries to `####`.

```markdown
### <step> — <date> — <who>, <tool and model>

**Prompt**

    /speckit-<step> <exact text>

**Context**

- `docs/...` — why it was included
```

## Constitution

### constitution — 2026-11-28 — Ezequiel Buck, Claude Code (Claude Opus 5.5)

**Prompt**

    /speckit-constitution @docs/process.md @docs/aws-environment.md @docs/vision.md @docs/personas.md @docs/diagrams/architecture.drawio @docs/diagrams/architecture-aws.jpg @docs/diagrams/architecture.md

**Context**

- `docs/process.md` — the team's spec-kit rules (branches, commits, tests-first, Definition of Done)
- `docs/aws-environment.md` — AWS account limits every plan must respect
- `docs/vision.md` — product invariants (currencies kept distinct, own-account transfers excluded, fee-net valuation)
- `docs/personas.md` — the users the principles must serve, including use with no linked account and no configuration
- `docs/diagrams/architecture.drawio` — the fixed stack and AWS architecture
- `docs/diagrams/architecture-aws.jpg` — the fixed stack and AWS architecture
- `docs/diagrams/architecture.md` — the fixed stack and AWS architecture

## Features

