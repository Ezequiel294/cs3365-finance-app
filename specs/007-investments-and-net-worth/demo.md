# Demo: Investments and Net Worth

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-007…`), because the agent's role cannot create Cognito users (as in the
demos of [001](../001-accounts-and-transaction-ingestion/demo.md) to
[006](../006-security-and-data-control/demo.md)); the one real user's data was never read or
changed. Lambda times are the `Duration` of the function's own `REPORT` log line: this
machine's calls to AWS are slow. Live prices were asked of Yahoo for a handful of symbols
only, and the 15-minute cache was respected.

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T005). The class
diagram uses `quantityE8`, gives `InvestmentTransaction` its `createdAt` and the investment
month no realized gain, keys prices as `PRICE#<ticker>` / `LATEST` (§1b), adds
`removeInvestment` (§2a), the holding breakdown and the client components
`RecordInvestmentButton`, `BrokerButton`, and `InvestmentRowActions` (§2c), the Portfolio
page's reads, breakdown, Remove confirmation, fixed asset class, date limit, error state,
and toasts (§2d), the `DELETE` route, `SaleTooLargeError`, and `InvestmentChanges` (§3a), no
Twelve Data key (§3b), `listTrades`, `listAll`, `deleteItem`, the consistent query, and the
new `AggregateRepository` methods (§3c), `InvestmentService.remove` and the replay of
`HoldingCalculator` (§10a), and the value formula, the refresh claim, budget, and pause, the
30-day rule, `HoldingValue.trades`, and `PriceClient.cached`, with Twelve Data and the
fallback removed (§10b). The 07 sequences use `quantityE8`, replay on every trade write from a
consistent query of `INV#`, refuse a back-dated sale, read the valuation before the selling
estimate, and gain a 07-S07 diagram (Remove). The sequences README, `architecture.md`,
`architecture.drawio`, and `context.md` no longer name Twelve Data; the Data stack note
names `InvestmentTransactions` (no index) and the TTL on `Aggregates`. All Mermaid blocks of
`docs/diagrams/` parse (`mermaid@11` with `jsdom`, `mermaid.parse` per block, a scratch
script outside the repository): 64 blocks, 0 failures.

## Phase 2: Foundational

What it shows: feature 006 is done, so 007 starts from a working app (T006).

- **Baseline commit**: `b940d68` (branch `feature/007-investments-and-net-worth`), the merge
  of `feature/006-security-and-data-control` at `0a067ac` (006 implemented, converged, and
  deployed, not yet merged into `main`) into the 007 artifacts.
- `specs/006-security-and-data-control/tasks.md`: every task is checked (its LOW
  convergence tasks moved to the backlog as `TECH-12`). The older open tasks (001 T171,
  004 T061, 005 T045a and T046) are phone timings or reading for a person, unrelated to
  investments.
- `npx vitest run`: 115 files, 891 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- `api/test/unit/outbound-calls.test.ts` exists (006 research R9), so the Yahoo provider is
  added to its allowed list in US1 (research R17).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data` (`UPDATE_COMPLETE`, last
  updated 2026-12-02 17:05 UTC), `FinanceAppP3Api` and `FinanceAppP3Web`
  (`UPDATE_COMPLETE`, 2026-12-04 01:40 UTC, by 006's convergence deploy).
