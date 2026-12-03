# Demo: Multi-Currency and FX

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-005…`), because the agent's role cannot create Cognito users (as in the
demos of [001](../001-accounts-and-transaction-ingestion/demo.md) to
[004](../004-dashboard-and-insights/demo.md)). Real users may exist in the deployed tables;
their data was never read or changed. Lambda times are the `Duration` of the function's own
`REPORT` log line: this machine's calls to AWS are slow (an `aws lambda invoke` can take 20 s
end to end against a few hundred milliseconds inside the function).

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T006). The 05
sequence diagrams have no base currency and no USD amount or rate on a transaction; 05-S01
shows the per-currency summary and then the estimate line; 05-S02 is `GET /api/fx/rate` →
`FxService.latest(today)` with the `FX#USD-CRC` / `LATEST` item, the daily check, the
10-minute pause after a failure, the one 1.5 s BCCR request for `today − 7` to `today`, and
the page's 2 s limit and `combine`; 05-S06 has no `Fx.toUsd` and covers the account holding
both currencies. The sequences README has the new 05-S02 row, the `LATEST` key, the
per-user `CURRENCY#<currency>` count, and `PROFILE` with the combined currency. The class
diagram (§1a `UserSettings.combinedCurrency`, `FxRate`, `CurrencyCount`; §2b rule 6's one
exception; §2d Transactions and Settings with the wording of research R9; §3a `FxRouter`,
`SettingsView`, `SettingsChanges`, no `FxUnavailableError`; §3c the new keys and repository
methods; §4 the `CURRENCY` delta; §9 rewritten), the context model (module 05, the rate arrow
to the transaction list, the BCCR row), and the architecture (the `ApiFn → BCCR` label and
the note on the parameter read and the 1.5 s limit) follow research R1–R10. All 63 Mermaid
blocks of `docs/diagrams/` parse (`mermaid@11` with `jsdom`, `mermaid.parse` per block, a
scratch script outside the repository): 63 blocks, 0 failures.

## Phase 2: Foundational

What it shows: features 001 to 004 are done, so 005 starts from a working app (T007).

- **Baseline commit**: `ab1e00c` (branch `feature/005-multi-currency-and-fx`, on the tip of
  `feature/004-dashboard-and-insights`, which is merged into `main` as `29815a1`).
- `specs/004-dashboard-and-insights/tasks.md`: every task is checked or moved to the backlog
  (T065 and T066 are `TECH-10`) except **T061**, SC-001's browser timing on a phone, which
  needs a person and is listed under "Still needs a person" in 004's demo.
  `specs/002-…` and `specs/003-…`: every task checked. `specs/001-…`: every task checked
  except **T171** (phone timings of quick-add), the exception carried since 001. Nothing in
  005 depends on either.
- `npx vitest run`: 101 files, 696 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, and
  `FinanceAppP3Web` are `UPDATE_COMPLETE` (Data last updated 2026-12-02 17:05 UTC, Api
  23:15 UTC, Web 2026-12-03 02:23 UTC, by 004). App `https://d1e1bv50ijakn8.cloudfront.net`,
  API `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.
