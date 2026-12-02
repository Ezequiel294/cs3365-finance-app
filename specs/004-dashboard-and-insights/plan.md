# Implementation Plan: Dashboard and Insights

**Branch**: `feature/004-dashboard-and-insights` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/004-dashboard-and-insights/spec.md`

## Summary

Feature 004 adds the dashboard, which opens on the current month (or the latest with data)
and shows Spent, Money in, Left over, and To review, where the month's money went by
category or by tag, the four fullest budgets, and the last six months; and the "Money in
and out" page, which shows income and spending side by side for up to twelve months. Both
pages show one currency at a time, with a switch only for users who have both, and say
what is missing when there is too little data.

The approach completes the design's rollup engine for months: every transaction write adds
to a **month total** per currency (`MONTH#<yyyy-mm>#TOTAL#<currency>`, income and spending)
and, for spending without tags, to a **month untagged** item, in the same
`TransactWriteItems` as the transaction (research R1, R2). With 002's category and tag
items, every figure on both pages is read from stored totals: twelve months in two
currencies are one `BatchGetItem`, a breakdown is one query, and uncategorized spending is
the month total minus its categories. The one route, `GET /api/analytics/spending`, follows
the design with a `currency` parameter and returns both currencies for a range, so the page
can pick the opening month and currency and tell the user about the other currency
(research R5). The Budgets section reuses 003's progress route (R7). The departures from the
design: per-currency totals and one currency at a time (`requirements-changes.md`,
"Dashboard currency"), tag limits only where one monthly budget targets the tag alone
("Tag limits on the dashboard"), the untagged item, no `DAY#…#TOTAL` item, and the wording
of the new states. A one-time script writes the month items of transactions recorded
before this feature (R3).

## Technical Context

**Language/Version**: TypeScript 5 on Node.js 24, as features 001 to 003.

**Primary Dependencies**: 001's to 003's (Next.js 16.4, React 19.3, Tailwind CSS 4, Zod,
Powertools event handler and logger, AWS SDK v3 `lib-dynamodb`, `ulid`, `aws-cdk-lib`,
`cdk-nextjs`, `tsx` for scripts). No new library; the charts are hand-written SVG and HTML
(constitution III).

**Storage**: DynamoDB, existing tables only: `Aggregates` gains
`MONTH#<yyyy-mm>#TOTAL#<currency>` and `MONTH#<yyyy-mm>#UNTAGGED#<currency>` items; the
pages read 002's `CAT` and `TAG` items, `Transactions` (earliest key), and `Reference`
(accounts, catalog, budgets). No new table or index. See [data-model.md](data-model.md).

**Testing**: Vitest with `aws-sdk-client-mock` (001-R16). Unit tests for the rollup
planner's new deltas and write size, `SpendingAnalyticsService`, the analytics router, the
pure page functions (`breakdown.ts`, `dashboard-view.ts`, `cashflow.ts`), the chart
arithmetic in `scale.ts`, and the backfill; the SC-003 invariant after every write. SC-001,
SC-002, SC-004, and SC-005 are checked on the deployed app ([quickstart.md](quickstart.md)).

**Target Platform**: AWS `us-east-2` (CloudFront global), phone and desktop browsers down to
360 px.

**Project Type**: Web application: Next.js front end, serverless API, CDK infrastructure
(001's layout).

**Performance Goals**: Each page shows its figures within 1.5 s for a user with 5,000
transactions (SC-001): the dashboard makes three reads (four for a month older than the last twelve), one `BatchGetItem` of 24 keys plus
two single-page queries, then a breakdown query (≤ 50 items) and 003's progress read in
parallel; none scans transactions.

**Constraints**: 001's to 003's (AWS services and naming of `docs/aws-environment.md`, no
Docker, no physical names, no `AWS::SSM::Parameter`, integer minor units, no logging of
amounts or merchants). At most 100 items per `TransactWriteItems`: the new items add at most
6 to the worst-case merge (74 items, research R3). Every page works at 360 px with no
horizontal scrolling and no figure cut off (§2b rule 7).

**Scale/Scope**: The team and test accounts; up to 20 budgets, hundreds of transactions a
month. 4 user stories; 2 new pages (`/dashboard`, `/cashflow`), the shell's navigation and
`/` redirect; 1 route with two shapes (`GET /api/analytics/spending`); every transaction
write path changed to carry the month deltas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-research | Post-design |
|---|---|---|
| I. Every requirement traces to a 1-pager story | Pass. 4 stories with their IDs (04-S01a supporting, as 01-S02a and 02-S02a); departures recorded in `requirements-changes.md` (Dashboard month, Dashboard currency, Tag limits on the dashboard, Presentation, Classifying spending) | Pass, with one spec gap found and fixed (research R5): FR-028a's currency rule disagreed with US1 scenario 12 for a user whose accounts are in one currency and whose transactions are all in the other. The plan follows scenario 12, and FR-028a was revised to match |
| II. Behavior in the spec, structure in the plan | Pass. Items, routes, and components appear only in plan artifacts | Pass |
| III. The stack and the diagrams are fixed | Pass. No new AWS service, table, or index | Pass, provided the diagram updates below land in this pull request. No client component added: the month picker, tabs, currency switch, and tails are links and `<details>`; pages and charts are server-rendered |
| IV. Test-first; each story phase leaves the app working | Pass by plan: each story phase starts with failing tests | Pass |
| V. Nothing built ahead of need | Pass. No `DAY#…#TOTAL` item, no period comparison (04-S02), no drill-through (04-S04), no net worth | Pass. The month totals, the totals route, the dashboard shell, tiles, and month picker arrive with 04-S01a; the category breakdown with 04-S01; the tag view, `UNTAGGED` item, tag limits, and Budgets section with 04-S03; "Last 6 months", `/cashflow`, and `ColumnChart` with 04-S06 |
| VI. Money is described honestly | Pass. One currency per page view, nothing converted or combined, minor units; `excluded` flows never count | Pass |
| VII. Secrets and user data stay protected | Pass. Every item under `USER#<sub>`; every read scoped to the token's user; no amounts or merchants logged | Pass |

No violations, so Complexity Tracking is empty.

## Diagram updates required in this pull request

Constitution III: these structural decisions differ from, or add to, `docs/diagrams/`, and
every changed Mermaid block must render. They apply on top of features 001 to 003's pending
updates.

| Diagram | Change | Source |
|---|---|---|
| `sequences/04-dashboard-and-insights.md` | Intro: amounts per currency, one currency at a time (replace "All amounts are in USD"). 04-S01a: `GET /api/analytics/spending?from&to` returns both currencies, `firstMonth`, and `accountCurrencies`; `BatchGet MONTH#…#TOTAL#<cur>` (24 keys), `Query TXN# Limit 1`, `Query ACCOUNT#`; the page picks currency and month (R5); breakdown and budgets calls carry `currency`; the other-currency notice; footnote names the currency. 04-S01: `Query MONTH#<m>#CAT#`, filter currency, `Get TOTAL`, uncategorized = total − categories, shares in basis points; `SA` returns the rows unordered (replace "sort by share" in `SA`), and the page ranks them, folds the tail, and writes the headline with `breakdown.ts`; empty and no-headline cases. 04-S03: `Query MONTH#<m>#TAG#`, `Get UNTAGGED`, `Query BUDGET#` for the tag limit rule (one monthly, same currency, that tag alone); rows unordered from `SA`, ranked and folded by the page (six rows and "{n} more tags"); the untagged line. 04-S06: `/cashflow?currency=`; per-currency `TOTAL` items; zero shown as "₡0" or "$0" | R1–R8 |
| `sequences/01-accounts-and-ingestion.md`, `sequences/02-categorization-and-rules.md` | The `TOTAL` and `UNTAGGED` month deltas in every write that carries rollup deltas (01-S02, 01-S03, 01-S05, 01-S08b, 01-S04 merge, 01-S10 delete, 02-S02 edit, 02-S05 filing) | R1, R2 |
| `sequences/README.md` | Keys: `Aggregates` `MONTH#<yyyy-mm>#TOTAL#<currency>` (`incomeMinor`, `expenseMinor`, `count`) and `MONTH#<yyyy-mm>#UNTAGGED#<currency>` (`expenseMinor`, `count`); drop `DAY#<date>#TOTAL` | R1, R2 |
| `class-diagram.md` | §1a: `SpendingRollup` dimension gains `TOTAL` and `UNTAGGED` with per-currency `expenseMinor` and `incomeMinor`; the kind table's "Adds to `expenseCents`" becomes `expenseMinor` per currency. §2a: `AnalyticsLoader.spendingByCategory(month, currency)`, `spendingByTag(month, currency)`, `monthlyTotals(from, to)` returning `SpendingSummary`. §2b: `MonthPicker` gains `earliestMonth`; `Delta {amountMinor, currency, bps, upIsGood}` and `Money {amountMinor, currency, signed}` replace their USD `amountCents` and `cents`; rule 6 shows amounts in their own currency (no USD amount beside them). The navigation table already has Dashboard first and the brand linking to `/dashboard`; only 001's shell code and `/` redirect change. §2c: `BarList` row `markerMinor` and the "{n} more tags" tail with no amount for tags; `ColumnChart` tick labels in whole units of the currency shown. §2d Dashboard: data paragraph per research R5; `SpendingBreakdown` takes its order, tail, and headline from `breakdown.ts` (its `headline()` and the "sorted largest first" of the sections table move there); currency switch in the header; Budgets row "four running budgets in the currency shown"; the wording table of research R9 (footnote replaced). §2d Money in and out: currency switch and footnote. §3a: routes table, `GET /api/analytics/spending` with the two query shapes. §3c: `Keys.month(month, dimension, id?, currency)` (002's signature) with `id` optional for `TOTAL` and `UNTAGGED`; `AggregateRepository.getMonth(userId, month, dimension)` returns both currencies and `getMonths(userId, months)` reads the `TOTAL` items of both currencies; `AggregateRepository.latestMonthBefore(userId, month)`; `TransactionRepository.firstLocalDate(userId)`. §4: `RollupPlanner.plan(old, new)` adds the `TOTAL` and `UNTAGGED` deltas. §8: `SpendingAnalyticsService.byCategory(userId, month, currency)`, `byTag(userId, month, currency)`, `summary(userId, from, to)`; `CategoryShare {categoryId?, name, expenseMinor, shareBps?}`, `TagTotal {tagId, name, expenseMinor, limitMinor?, budgetName?}`, `MonthTotal {month, currency, incomeMinor, expenseMinor, count}`; the paragraph under the diagram says the service returns rows unordered and the page ranks them; `SpendingAnalyticsService --> ReferenceRepository : budgets`, `--> TransactionRepository : first date` | R1–R9 |
| `context.md` | "Rollup engine": month totals per currency, including untagged spending, alongside the category, tag, and slice items | R1, R2 |
| `architecture.md` | No change to the drawing: `Aggregates` holds the month items, as drawn | — |

## Project Structure

### Documentation (this feature)

```text
specs/004-dashboard-and-insights/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── api.md           # /api/* changes and the two pages
├── checklists/
│   └── requirements.md  # from /speckit-specify
├── demo.md              # demo steps recorded at the end of each phase
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

Paths are 001's layout ([001 plan](../001-accounts-and-transaction-ingestion/plan.md#source-code-repository-root));
only new and changed files are listed.

```text
shared/
├── schemas/             # + SpendingQuery (range, or month + currency + groupBy)
└── types.ts             # + MonthTotal, SpendingSummary, CategoryShare, CategoryBreakdown, TagTotal, TagBreakdown
app/
├── (app)/page.tsx       # `/`: redirects to /dashboard (was /transactions)
├── (app)/ReviewNavSlot.tsx, (app)/PrimaryNav.tsx  # primary nav (003 moved it out of the layout): Dashboard first, current on /cashflow too
├── (app)/dashboard/     # page, loading, error, SpendingBreakdown, BudgetStrip, CurrencySwitch  (new)
├── (app)/cashflow/      # page, loading, error                                                  (new)
├── ui/                  # + Delta; MonthPicker gains earliestMonth; charts/BarList, charts/ColumnChart;
│                        #   charts/scale.ts gains the bar maximum with markers and column positions
└── lib/                 # + analytics-loader.ts (AnalyticsLoader, server-only: monthlyTotals,
                         #   spendingByCategory, spendingByTag), breakdown.ts (rank, fold, headline),
                         #   dashboard-view.ts (currency, month, notice), dashboard-labels.ts (tile values,
                         #   footnote, notice text), budget-strip.ts (the four budgets, their empty states),
                         #   cashflow.ts (months shown, totals), chart-scale.test.ts (tests of ui/charts/scale.ts)
api/
├── src/
│   ├── routers/         # analytics: + GET /api/analytics/spending
│   ├── services/        # + SpendingAnalyticsService
│   ├── rollups/         # RollupPlanner: + TOTAL and UNTAGGED deltas, netted with the others
│   └── repositories/    # keys.ts: Keys.month(month, dimension, id?, currency) takes TOTAL and UNTAGGED
│                        #   with no id; AggregateRepository.getMonths (BatchGet of TOTAL keys) and
│                        #   getMonth (query of CAT or TAG), latestMonthBefore; TransactionRepository.firstLocalDate
├── scripts/
│   ├── backfill-month-totals.ts   # one-time, after the first 004 deploy (research R3)
│   └── generate-budget-load.ts    # 003's; + --month, all purchases in one month (research R10)
└── test/
    └── unit/            # planner (deltas, write size), analytics service and router, backfill
```

`infra/` does not change: `ApiFn` and `ImportWorkerFn` already read and write `Aggregates`,
`Transactions`, and `Reference` (002, 003).

**Structure Decision**: 001's layout (`app/`, `shared/`, `api/src/`, `infra/`). The ranking,
folding, headline, and currency and month choices are pure functions in `app/lib/`, because
they decide presentation and are tested without the API; the API returns unordered rows
with exact minor units. `AnalyticsLoader` is a server-only module in `app/lib/` next to
`api-client.ts`, since the pages read and write nothing through Server Actions. The app's
tests stay in 001's `app/lib` Vitest project: the pure functions above and the chart
arithmetic in `scale.ts`, which §2c makes the only place charts compute.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R10, every unknown resolved.
- [data-model.md](data-model.md): the month total and untagged items; derived records;
  page states.
- [contracts/api.md](contracts/api.md): the spending route's two shapes and the two pages.
- [quickstart.md](quickstart.md): tests, the one-time backfill, the timing data, and the
  story scenarios on the deployed app.

## Complexity Tracking

No constitution violations to justify.
