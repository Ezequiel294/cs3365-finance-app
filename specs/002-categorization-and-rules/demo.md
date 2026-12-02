# Demo: Categorization and Rules

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with a synthetic user
id, because the agent's role cannot create Cognito users (as in
[001's demo](../001-accounts-and-transaction-ingestion/demo.md)).

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T007, committed
before this file existed).

## Phase 2: Foundational

What it shows: feature 001 is done, so 002 starts from a working app.

- **Baseline commit**: `66f2e65` (branch `feature/002-categorization-and-rules`, the merge
  of the finished `feature/001-accounts-and-transaction-ingestion`).
- `specs/001-accounts-and-transaction-ingestion/tasks.md`: every task is checked except
  **T171** (open-to-confirmation and save-confirmation timings on a phone, SC-001 and
  SC-002 of 001). It needs a person with a phone and is recorded as open in 001's
  `demo.md`. It is accepted as an exception: it measures 001's quick-add on a device and
  nothing in 002 depends on it.
- `npx vitest run`: 50 files, 288 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The 001 stacks are deployed in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, and
  `FinanceAppP3Web` are `UPDATE_COMPLETE`. App `https://d1e1bv50ijakn8.cloudfront.net`,
  API `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.
