# Demo: Budgets and Limits

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-003…`), because the agent's role cannot create Cognito users (as in
[001's](../001-accounts-and-transaction-ingestion/demo.md) and
[002's](../002-categorization-and-rules/demo.md) demos). Real users may exist in the
deployed tables; their data was never read or changed.

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T006). The 03
sequence diagrams read spending from `SLICE#` items, the 01 and 02 diagrams add the slice to
every transaction write, the README, class diagram, and context model follow research
R1–R10, and a new 03-S15 diagram covers the delete. All 61 Mermaid blocks of
`docs/diagrams/` parse (`mermaid@11` with `jsdom`, `mermaid.parse` per block, a scratch
script outside the repository).

## Phase 2: Foundational

What it shows: feature 002 is done, so 003 starts from a working app (T007).

- **Baseline commit**: `6ddbfb9` (branch `feature/003-budgets-and-limits`, the merge of the
  finished `feature/002-categorization-and-rules`, which includes 001).
- `specs/002-categorization-and-rules/tasks.md`: every task is checked (its seven LOW
  convergence tasks moved to `docs/backlog.md` as TECH-09 in `842bc54`).
- `specs/001-accounts-and-transaction-ingestion/tasks.md`: every task is checked except
  **T171** (phone timings of 001's quick-add), which needs a person with a phone. It is the
  accepted exception already recorded in 001's and 002's demos; nothing in 003 depends on it.
- `npx vitest run`: 70 files, 439 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, and
  `FinanceAppP3Web` are `UPDATE_COMPLETE` (last updated 2026-12-02 by 002's polish phase).
