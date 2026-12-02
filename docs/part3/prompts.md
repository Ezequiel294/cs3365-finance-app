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


### 001-accounts-and-transaction-ingestion

#### specify — 2026-11-30 — Ezequiel Buck, Claude Code (Claude Opus 5.5)

**Prompt**

    /speckit-specify SPECIFY_FEATURE_DIRECTORY=specs/001-accounts-and-transaction-ingestion Accounts and transaction ingestion (1-pager 01) @docs/one-pagers/01-accounts-and-transaction-ingestion.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/01-accounts-and-ingestion.md @docs/diagrams/bank-formats.md @docs/personas.md

**Context**

- `docs/one-pagers/01-accounts-and-transaction-ingestion.md` — the stories and acceptance criteria
- `docs/requirements-changes.md` — overrides the 1-pager (Gmail alerts instead of bank connections, automatic merging of exact duplicates, removed stories)
- `docs/backlog.md` — adds 01-S10 (delete a transaction), part of 01 but missing from the design
- `docs/diagrams/sequences/01-accounts-and-ingestion.md` — defines the supporting stories 01-S02a, 01-S08a–c, and 01-S09 (Gmail staleness)
- `docs/diagrams/bank-formats.md` — the two supported banks and the expected results for each sample
- `docs/personas.md` — the people the stories name

#### clarify — 2026-12-01 — Ezequiel Buck, Claude Code (Claude Opus 5.5)

**Prompt**

    /speckit-clarify

**Context**

- None. No files were referenced; the command read the active feature's `spec.md` and the constitution

#### plan — 2026-12-01 — Ezequiel Buck, Claude Code (Claude Opus 5.5)

**Prompt**

    /speckit-plan @docs/diagrams/architecture.md @docs/diagrams/class-diagram.md @docs/diagrams/context.md @docs/diagrams/sequences/README.md @docs/aws-environment.md @docs/samples/

**Context**

- `docs/diagrams/architecture.md` — the fixed stack and AWS architecture
- `docs/diagrams/class-diagram.md` — the classes, routes, and pages the plan builds
- `docs/diagrams/context.md` — module boundaries and shared services
- `docs/diagrams/sequences/README.md` — conventions, keys, and the stories in scope
- `docs/aws-environment.md` — the AWS account's limits
- `docs/samples/` — the bank samples for the golden tests

#### tasks — 2026-12-01 — Ezequiel Buck, Claude Code (Claude Opus 5.5)

**Prompt**

    /speckit-tasks

**Context**

- None. No files were referenced; the command read the active feature's `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`, and the constitution

#### implement — 2026-12-01 — Keisy Núñez, Kiro CLI sub-agent (Claude Opus 5.5)

**Prompt**

    speckit.implement Implement every phase of specs/001-accounts-and-transaction-ingestion/tasks.md in order, tests first, committing each phase as speckit(implement) and each artifact fix as revise(implement), and deploying with the FinanceAppP3 prefix as the tasks require

**Context**

- `specs/001-accounts-and-transaction-ingestion/` — the feature's spec, plan, research, data model, contracts, quickstart, and tasks
- `docs/process.md`, `.specify/memory/constitution.md` — the commit, test-first, and Definition of Done rules
- `docs/aws-environment.md` — the AWS account's limits and the cdk-nextjs workaround
- `docs/diagrams/`, `docs/samples/` — the design the code follows, and the bank samples for the golden tests
- Run by an autonomous sub-agent after `speckit.analyze` reported no CRITICAL findings

#### converge — 2026-12-02 — Keisy Núñez, Kiro CLI sub-agent (Claude Opus 5.5)

**Prompt**

    speckit.converge

**Context**

- None. The command read the active feature's artifacts, the code, and the constitution
