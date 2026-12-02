# Demo: Dashboard and Insights

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-004…`), because the agent's role cannot create Cognito users (as in the
demos of [001](../001-accounts-and-transaction-ingestion/demo.md),
[002](../002-categorization-and-rules/demo.md), and
[003](../003-budgets-and-limits/demo.md)). Real users may exist in the deployed tables;
their data was never read or changed.

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T006). The 04
sequence diagrams read per-currency `MONTH#…#TOTAL#<currency>` and `#UNTAGGED#<currency>`
items through the two shapes of `GET /api/analytics/spending`, the page picks the currency
and month, and the breakdowns are ranked by the page; the 01 and 02 diagrams add the two
month deltas to every write that carries rollup deltas; the README keys, the class diagram
(§1a, §2a to §2d, §3a, §3c, §4, §8, with the wording of research R9), and the context
model's rollup engine follow research R1–R9. All 63 Mermaid blocks of `docs/diagrams/`
parse (`mermaid@11` with `jsdom`, `mermaid.parse` per block, a scratch script outside the
repository).

## Phase 2: Foundational

What it shows: features 001 to 003 are done, so 004 starts from a working app (T007).

- **Baseline commit**: `3afe489` (branch `feature/004-dashboard-and-insights`, the merge of
  the finished `feature/003-budgets-and-limits`, which includes 001 and 002).
- `specs/003-budgets-and-limits/tasks.md` and `specs/002-categorization-and-rules/tasks.md`:
  every task is checked (their LOW convergence tasks are in `docs/backlog.md` as TECH-09).
- `specs/001-accounts-and-transaction-ingestion/tasks.md`: every task is checked except
  **T171** (phone timings of 001's quick-add), which needs a person with a phone. It is the
  accepted exception already recorded in 001's to 003's demos; nothing in 004 depends on it.
- `npx vitest run`: 86 files, 576 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, and
  `FinanceAppP3Web` are `UPDATE_COMPLETE` (Api and Web last updated 2026-12-02 by 003's
  convergence phase). App `https://d1e1bv50ijakn8.cloudfront.net`, API
  `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.
