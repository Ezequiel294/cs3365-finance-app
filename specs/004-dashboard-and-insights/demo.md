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

## Phase 3: US1 (04-S01a) Open the dashboard

What it shows: every transaction write now keeps a month total per currency
(`MONTH#<yyyy-mm>#TOTAL#<currency>`), and the dashboard opens on the right month and currency
with Spent, Money in, Left over, and To review, the month picker, the currency switch, the
other-currency notice, the footnote, and its empty, loading, and error states. `/` and the
brand lead to `/dashboard`, which is first in the navigation.

Tests (written first and confirmed failing: 14 files, 15 tests; the new modules did not exist
and the five extended `transaction-service.*` tests found no `TOTAL` delta):
`rollup-planner.month-total.test.ts`, the five `transaction-service.*` extensions (the `TOTAL`
delta in the same write, the worst-case merge within 71 items, `fileWaiting` chunks within 100
items, and the SC-003 invariant through `api/test/helpers/month-invariant.ts`),
`aggregate-repository.months.test.ts` (the 4-key `BatchGetItem` with unprocessed keys retried,
`latestMonthBefore` across a page boundary, `firstLocalDate`),
`spending-analytics-service.summary.test.ts`, `analytics-router.spending.test.ts`,
`backfill-month-totals.test.ts`, `spending-query.test.ts`, `dashboard-view.test.ts`, and
`dashboard-labels.test.ts`. Tests of 002 and 003 that counted the items of one write now count
the month total too (`RollupPlanner.plan` returns it), and `process-csv.test.ts`'s fake store
checks every row claim of a write, as DynamoDB does: income rows now share their month's
`TOTAL` item, so the pipeline saves several per write. `npx vitest run`: 94 files, 633 tests,
all pass. `npm run typecheck` clean (after `npx next typegen` for `/dashboard`).

Deploy: `~/tmp/p004/deploy.sh us1` (`cdk synth --quiet`, a check that no template contains
`AWS::SSM::Parameter`, then `cdk deploy --all --require-approval never`). Data unchanged,
`FinanceAppP3Api` and `FinanceAppP3Web` `UPDATE_COMPLETE` (146 s).

Backfill (quickstart.md §2), with `--user` on each synthetic user only, because real users'
data must not be read here: before any write, `read 0 items … put 0 month totals` for
`synthetic-p3-004a` to `e`; after the scenarios, for `synthetic-p3-004a`,
`read 6 items, 5 counted transactions, put 3 month totals`, and the user's spending summary
was identical before and after (the deployed code had already written the same items).
**The full backfill (without `--user`) still needs the owner**, for the transactions 001 to
003 recorded before this deployment.

Verified on the deployed API (`~/tmp/p004/verify-us1.mts`, `ApiFn` invoked with
`synthetic-p3-004a` to `e`; the page's choices computed with `app/lib/dashboard-view.ts` and
`dashboard-labels.ts` on the API's answers), 19 of 19 checks pass:

| Scenario | Request | Result |
|---|---|---|
| Range shape | `GET /api/analytics/spending?from=2026-01&to=2026-12` | `200`, 24 `MonthTotal` rows, zero-filled, oldest first; `ApiFn` 118 ms ✅ |
| FR-005 | ₡100,000 + ₡50,000 + ₡30,000 purchases, ₡250,000 in, a ₡77,000 transfer, a $40 purchase | Dec CRC `expenseMinor` ₡180,000, `incomeMinor` ₡250,000, `count` 4 (no transfer); Dec USD $40 apart ✅ |
| R5 | Same user | `firstMonth` 2026-11, `accountCurrencies` CRC and USD, `latestEarlierMonth` null ✅ |
| S1.1, S1.13 | No month or currency in the URL | Dec 2026 in colones, switch shown ✅ |
| S1.5, S1.6 | Tiles | "₡180,000", "₡250,000", "+₡70,000"; To review "0" with "All caught up" ✅ |
| S1.14, S1.11 | Notice and footnote | "You also have dollar transactions in Dec 2026."; "All amounts in colones. Transfers between your own accounts and card payments are not counted." ✅ |
| S1.13, S1.15 | `currency=USD` | Spent "$40.00" only; the colones notice ✅ |
| S1.3 | `month=2026-11`, and `month=2020-01` | Nov ₡50,000 with no notice; 2020-01 clamped to Nov 2026, the first month ✅ |
| SC-003 | Category edit, then delete of the ₡100,000 purchase | Total unchanged by the edit; ₡80,000 and `count` 3 after the delete ✅ |
| S1.8 | New user | Zeros, `firstMonth` null → "Nothing to show yet" ✅ |
| Edge case | Only a transfer | `firstMonth` set, still "Nothing to show yet" ✅ |
| S1.12 | Colones account, dollar purchases only | Dollars, no switch ✅ |
| FR-002 | Only a purchase in Jun 2025 | `latestEarlierMonth` 2025-06; the second call for that month; opens there with ₡12,000 ✅ |
| Contract | `from > to`, 24 months, both shapes mixed | `400` each; `fields.from` "Choose at most 12 months." ✅ |

`https://d1e1bv50ijakn8.cloudfront.net/` and `/dashboard` without a session answer `307` to
`/sign-in`, as every signed-in page.

Needs a person (Cognito sign-in): the dashboard in a browser (the tiles, the month picker
stopping at the first month, "Colones | Dollars", the notice, the empty state's buttons, the
skeleton while loading, and "Your figures couldn't be loaded." with "Try again"), and the
first-screen check of S1.7 at 360 × 640 px.

## Phase 4: US2 (04-S01) See where the month's money went

What it shows: "Where the money went" beside the tiles: each category's amount and whole
percentage, ranked by share, a headline naming the largest ("Eating out took 34% of Oct
2026"), six rows and a "{n} smaller categories · {amount}" tail, rows below zero after them,
then "Other" and "Uncategorized" muted and last, the "not filed yet" line linking to Review,
"Show as table", and "Nothing spent in {month}." for an empty month.

Tests (written first and confirmed failing: 6 files, 13 tests; `byCategory`, the month shape,
`breakdown.ts`, and the bar arithmetic did not exist): `spending-analytics-service.by-category.test.ts`
(names, the uncategorized row as total minus categories, half-away-from-zero basis points,
no share at or below zero, refunds, another user's items never read, and SC-003 after
create, refile, kind change, merge, and delete), `analytics-router.spending.test.ts` and
`spending-query.test.ts` (the month shape), `breakdown.test.ts` (October's sample, the
headline cases, ties by name in `es` collation, nine categories folded, rows adding up to
Spent), and `chart-scale.test.ts`. `npx vitest run`: 97 files, 656 tests, all pass.
`npm run typecheck` clean.

Deploy: `~/tmp/p004/deploy.sh us2`; Data unchanged, `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE` (155 s).

Verified on the deployed API (`~/tmp/p004/verify-us2.mts`, user `synthetic-p3-004f`, rows
ordered with the page's own `categoryView`), 10 of 10:

| Scenario | Request | Result |
|---|---|---|
| Independent test | Eating out ₡61,200, Groceries ₡40,000, Transport ₡18,000, Other ₡10,800, ₡50,000 uncategorized, a $9 purchase, ₡300,000 income; `GET …?month=2026-12&currency=CRC&groupBy=category` | `200`, Spent ₡180,000; `ApiFn` 98 ms ✅ |
| S2.1, S2.3 | Same | "Eating out took 34% of Dec 2026"; Eating out 34%, Groceries 22%, Transport 10% ✅ |
| S2.2, S2.4 | Same | Other 6% and Uncategorized 28%, muted and last; "28% of Dec 2026 is not filed yet. Review 1 transactions" ✅ |
| S2.6 | Same | The rows add up to Spent ✅ |
| S2.7 | A ₡10,000 refund filed in Groceries | Groceries ₡30,000, Spent ₡170,000; income in no row ✅ |
| SC-003 | The uncategorized purchase filed in Health | No uncategorized row and no not-filed line; Health ₡50,000 ✅ |
| FR-028 | `currency=USD` | $9.00 Groceries only ✅ |
| S1.9 | `month=2026-01` | `spentMinor` 0 → "Nothing spent in Jan 2026." ✅ |
| Contract | `month=2026-1&currency=EUR&groupBy=x` | `400` with `fields.month`, `fields.currency`, `fields.groupBy` ✅ |
| FR-030 | Another synthetic user, same month | Spent 0 ✅ |

Needs a person (Cognito sign-in): the section in a browser (bars, the tail opening, "Show as
table", the not-filed link) and S1.7 / SC-002, the four tiles and the headline sentence on
the first screen at 360 × 640 px with the stale banner shown.

## Phase 5: US3 (04-S03) See spending by tag as well as by category

What it shows: the "Category | Tag" switch on "Where the money went" (`groupBy` in the
address, month and currency kept), the tag view with six rows and "{n} more tags", the
overlap note, the untagged line, "Limit {amount}" and a marker on a tag with exactly one
monthly budget on it alone, and the Budgets section beside it. Every spending write without
tags now also keeps `MONTH#<yyyy-mm>#UNTAGGED#<currency>`.

Tests (written first and confirmed failing: 8 files, 19 tests; the `UNTAGGED` delta,
`byTag`, `groupBy=tag`, the tag view, and `budget-strip.ts` did not exist):
`rollup-planner.untagged.test.ts`, `transaction-service.merge.test.ts` (at most 74 items, and
the `UNTAGGED` invariant after a merge), the `UNTAGGED` invariant in the update and
`fileWaiting` tests, `backfill-month-totals.test.ts` (`UNTAGGED` items),
`spending-analytics-service.by-tag.test.ts` (two-tag purchases in both rows, the limit rule
with one, two, a weekly, a multi-tag, a category-and-tag, and an other-currency budget, and
another user's items and budgets), `analytics-router.spending.test.ts` and
`spending-query.test.ts` (`groupBy=tag`), `breakdown.test.ts` (tag view), and
`budget-strip.test.ts`. Three earlier tests that counted the items of one write now count the
`UNTAGGED` item too. `npx vitest run`: 100 files, 680 tests, all pass. `npm run typecheck`
clean.

Deploy: `~/tmp/p004/deploy.sh us3`; Data unchanged, `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE` (124 s).

Backfill again (research R3), `--user` on each synthetic user before recording anything:
`synthetic-p3-004a` "put 3 month totals and 3 untagged items", `d` and `e` 1 and 1, `f` 2
and 2 (its ₡170,000 of untagged spending, recorded in Phase 4 before the item existed, now
reads `untaggedMinor` ₡170,000), `b`, `c`, and `g` none. **The full run is still the
owner's.**

Verified on the deployed API (`~/tmp/p004/verify-us3.mts`, user `synthetic-p3-004g` with
dollar spending and the tags University and Hobby), 11 of 11:

| Scenario | Request | Result |
|---|---|---|
| S3.2 | $200 tagged University, $86 tagged University and Hobby, $40 with no tag; `groupBy=tag` | University $286, Hobby $86; `untaggedMinor` $40; `ApiFn` 58 ms ✅ |
| S3.4 | A monthly $300 budget on University alone, a weekly budget on Hobby | University carries `limitMinor` $300 and `budgetName`; Hobby none ✅ |
| S3.1–S3.4 | The page's `tagView` | Ranked University, Hobby, no share; "Limit $300" with the marker; the overlap note; "$40.00 of Dec 2026's spending has no tag." ✅ |
| Independent test | Budgets section | University at 95% ✅ |
| R2 | The $40 purchase tagged Hobby | `untaggedMinor` 0, no untagged line; Hobby $126 ✅ |
| R2 | Both tags removed from the $86 purchase | `untaggedMinor` $86; University $200, Hobby $40 ✅ |
| Edge case | A second monthly budget on University alone | No single limit ✅ |
| S3.5, S3.7 | `GET /api/analytics/budgets` through `budgetStrip` | Hobby weekly 80%, University 67%, Uni again 40%, with 003's figures; "Each budget shows its current period." ✅ |
| S3.6 | The colones view of the same user; a user with no budgets | "No budgets in colones"; "No budgets yet" · "Set a limit for a category or a tag to see it here." ✅ |
| FR-030 | Another synthetic user's tag view | No rows ✅ |

Needs a person (Cognito sign-in): the switch and the tag view in a browser (the marker on the
bar, "{n} more tags" opening the rest), and the Budgets section's meters and links.

## Phase 6: US4 (04-S06) See money in alongside spending over time

What it shows: the "Spending | Money in and out" tabs; `/cashflow` with the dashboard's
currency rule and switch, three tiles with the range caption, "Money in and spending by
month" as a two-series `ColumnChart` (money in in slot 1, spending in slot 2, a legend of
swatch and label, a zero printed on the baseline, the latest month labelled), the month
table newest first, the footnote, and "Nothing to show yet"; the dashboard's "Last 6 months"
with "See 12 months"; "Money in and out" marks Dashboard as current in the navigation. A
dashboard month older than the twelve now loads the six months ending with it.

Tests (written first and confirmed failing: 2 files, 5 tests, then 2 more when T058 widened
the second call): `cashflow.test.ts` (the independent test's August to October, zeros after
the first month, the totals and "Aug 2026 – Oct 2026", the table newest first, "You have 2 so
far.", empty) and `chart-scale.test.ts` (column positions for one to twelve months at 360 and
1200 px with a 2 px gap, `niceTicks` in whole units, "₡100,000", "$1,000", "₡0", "$0", no
column for zero); `dashboard-view.test.ts` now expects the six-month second call.
`npx vitest run`: 101 files, 693 tests, all pass. `npm run typecheck` clean. A server render of
`MonthsChart`, both `SpendingBreakdown` views, and `BudgetStrip` with sample data
(`react-dom/server`, a scratch bundle outside the repository) produced the legend, the
columns, "$0" on the baseline, "Limit $300" with its marker, and the untagged line.

Deploy: `~/tmp/p004/deploy.sh us4`; Data and Api unchanged, `FinanceAppP3Web`
`UPDATE_COMPLETE` (77 s).

Verified on the deployed API (`~/tmp/p004/verify-us4.mts`, user `synthetic-p3-004h` with
dollar income of $2,400 in August, nothing in September, $1,900 in October, and spending each
month), the page's `cashflowView` and `lastSix` on the totals route's answer, 8 of 8:

| Scenario | Result |
|---|---|
| S4.1 | Dollars, no switch (the dashboard's rule); `ApiFn` 45 ms ✅ |
| S4.1, S4.5 | Aug 2026 to Dec 2026, nothing before August; November and December zeros ✅ |
| S4.3 | September's income 0, printed "$0" on the baseline ✅ |
| S4.4 | Money in $4,300.00, Spent $5,000.00, Left over −$700.00, "Aug 2026 – Dec 2026"; table Dec first ✅ |
| S4.2 | Chart drawn (5 months) ✅ |
| S4.7 | "Last 6 months" at Oct 2026: Aug, Sep, Oct only ✅ |
| S4.6 | A user with one month of data: no chart, "Trends appear after three months of data. You have 1 so far.", the totals still shown ✅ |
| S4.8 | A user with no data: "Nothing to show yet" ✅ |

`https://d1e1bv50ijakn8.cloudfront.net/cashflow` without a session answers `307` to
`/sign-in`.

Needs a person (Cognito sign-in): both pages in a browser (the columns and legend, the tabs,
Dashboard marked current on `/cashflow`, "See 12 months").

## Phase 7: Polish

### T060: logs

`logging.test.ts` gains a 004 case: a transaction write with its month deltas, the spending
summary, and the category and tag breakdowns, each run once saved and once failing with an
error whose message holds a category name, a tag name, an amount, and the merchant, plus a
budget named in the tag-limit read; and the backfill's printed line. No log line holds any of
them (the central handler logs the error's name and the route only; the backfill prints
counts). Passed at once: 004 adds no log call.

### T061: SC-001 timing data (left unchecked: the browser timing needs a person)

`api/scripts/generate-budget-load.ts` gains `--month <yyyy-mm>` (tested first in
`generate-budget-load.test.ts`; research R10 and quickstart §3 were revised first, in
`877754f`, because every write now adds to its month's shared `TOTAL` item, so the script runs
one worker per currency). Run for the test user `synthetic-p3-004load` with `--transactions
5000 --budgets 20 --month 2026-12`: it created the 20 budgets and recorded purchases at about
2.7 per second at first, then slowed to about 0.2 per second as this machine's calls to AWS
slowed (one `aws lambda invoke` took 21.7 s end to end against 310 ms inside `ApiFn`). **It was
stopped after 3,465 purchases** (965 in colones and 2,500 in dollars, all in December 2026),
not the 5,000 of SC-001. The run also showed that each worker used only half its categories
and tags (its own purchases have one parity); `loadMonthPurchase` now indexes by the worker's
own count, with a test that each worker covers all its categories and its three tags.

Measured on the deployed `ApiFn` (`~/tmp/p004/sc001.mts`, the durations from the invoke log):

| Read | `ApiFn` duration |
|---|---|
| `GET /api/analytics/spending?from=2026-01&to=2026-12` (24 keys, the first date, the accounts) | 315 ms |
| `GET /api/review` (the To review count) | 31 ms |
| `GET /api/analytics/spending?month=2026-12&currency=CRC&groupBy=category` | 81 ms |
| `GET /api/analytics/spending?month=2026-12&currency=CRC&groupBy=tag` | 27 ms |
| `GET /api/analytics/budgets` (20 budgets) | 146 ms |

The dashboard makes the first two in parallel and then the breakdown and the budgets in
parallel, so its API time is about 315 + 146 = 461 ms; "Money in and out" makes the first
only (315 ms). None of these reads grows with the number of transactions: the summary is one
`BatchGetItem` of 24 keys plus two single-page queries, and a breakdown is one query of the
month's `CAT` or `TAG` items. **Still needs a person**: SC-001 itself, the time until each page
shows its figures in a browser on a mid-range phone or Chrome's "Mid-tier mobile" profile,
signed in, with 5,000 transactions (run the script to 5,000 on a faster connection first).
No page was over 1.5 s in what could be measured, so research R5 and R9 stand.

### T062: 360 px, states, and accessibility (static check)

Checked in the code. `/dashboard` at 360 × 640 px with the stale banner (40 px), the tabs, the
month picker and currency switch on one row (they wrap only if the switch does not fit), and
the notice: the tiles are `dense` (72 px, two rows of two with an 8 px gap) with values at the
small size on phones and `truncate` as the last resort, then the "Where the money went"
heading and its headline sentence; the 001 shell's 24 px top padding and 44 px tab rows make
this about 600 px plus the 56 px bottom tab bar, so on a 640 px screen the headline sentence
sits at the fold. **Still needs a person** to confirm S1.7 and SC-002 on a phone. Nothing has
a fixed width over 360 px: `BarList` rows put the bar under the label below 640 px, the
`ColumnChart` and bars are SVGs that scale to their width, and every table is `DataTable`,
whose rows stack below 640 px. Both routes have `loading.tsx` (placeholders in the page's
shape, no figure), `error.tsx` ("Your figures couldn't be loaded." and "Try again", which
re-fetches with Next 16's `retry`), "Nothing to show yet", and the under-three-months state.
Class diagram 2b rule 8: a sign and an arrow on every `Delta`, the share and amount printed on
every bar, a legend of swatch and label and fixed slots for the two series, the limit written
as "Limit {amount}" as well as marked, the meters' figures as text; tick and zero labels use
`--color-text-secondary` (001's 4.5:1 token); every control is a link or a button, with a
visible focus outline on the To review tile and the budget links. Nothing needed fixing beyond
the denser tiles. **Still needs a person**: both pages at 360 px in a signed-in browser, with a
browser accessibility audit.

### T063: quickstart scenarios

Every 04-S01a, 04-S01, 04-S03, and 04-S06 row of quickstart.md §4 was run against the deployed
API in Phases 3 to 6 (`verify-us1.mts` to `verify-us4.mts`, 48 of 48 checks), with the page's
own pure functions deciding what each page shows. Quickstart §1: 101 files, 696 tests, all
pass, including the synth test (no `AWS::SSM::Parameter`). Quickstart §2 was run with `--user`
on the synthetic users only. The rows that need a browser (the first screen at 360 × 640 px,
"Show as table", the switch and tabs, the loading and error states) are listed under each phase.

Deploy: `~/tmp/p004/deploy.sh polish` (the denser tiles); Data and Api unchanged,
`FinanceAppP3Web` `UPDATE_COMPLETE` (81 s).

## Phase 8: Convergence

`speckit.converge` (an independent read-only pass over spec, plan, tasks, constitution, and
code) found no CRITICAL or HIGH gap, one MEDIUM, and two LOW, appended as T064 to T066
(`f76fff1`). It checked 34 functional requirements, 7 success criteria, 38 acceptance
scenarios, 13 edge cases, research R1–R10, and constitution principles I–VII; T061's browser
timing is a person's step, not a code gap.

- **T064 (MEDIUM, spec Edge Cases, FR-008)**, done: a category whose refunds exceed its
  purchases no longer prints a negative share ("−65%") in its row, its bar title, or "Show as
  table". The `breakdown.test.ts` expectation was added first and failed ("expected '-65%' to
  be undefined"), then `categoryView` left the share out of rows below zero.
  `npx vitest run`: 101 files, 696 tests, all pass; `npm run typecheck` clean. Deploy
  `~/tmp/p004/deploy.sh conv`: `FinanceAppP3Web` `UPDATE_COMPLETE` (87 s), Data and Api
  unchanged.
- **T065 and T066 (LOW)**, not built here: moved to `docs/backlog.md` as `TECH-10`.

## Final state

- Stacks in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, `FinanceAppP3Web` all
  `UPDATE_COMPLETE`. App `https://d1e1bv50ijakn8.cloudfront.net`, API
  `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.
- **Synthetic data deleted** (`~/tmp/p004/cleanup.mjs`, a query on each exact partition
  `USER#synthetic-p3-004{a,b,c,d,e,f,g,h,load}`, no scan; nothing else touched): Reference 41
  items, Transactions 3,490, Aggregates 633, Ingestion 0. A second, dry run found 0 items. This
  run uploaded no statement and sent no email, so the raw-ingest bucket holds no object of
  these users (0 deleted). No table, bucket, `GLOBAL` item, or other user's item was changed.
- The final `speckit.analyze` found no CRITICAL issue (0 CRITICAL, 3 HIGH, 6 MEDIUM, 7 LOW);
  its report is kept outside the repository (`.part3-notes/`).

## G2: 5,000-row import after 004

The final analyze (finding G2, HIGH) asked whether 004 slowed 001's statement import: since 004
every counted row also adds to its month's `TOTAL` item, and the import never runs two writes
that share a rollup item at once. 001's SC-004 is 15 s from the end of the upload to `DONE`.

**Method**, as 001's T151: `node api/scripts/generate-statement.ts <out.csv> 5000` (5,000 rows,
423,145 bytes, all in October 2026) and the same with 1,000 rows (85,344 bytes). Each run used
a new synthetic user, called through `ApiFn` with a synthetic Cognito `sub` as in 001 (no user
was created in the pool), with one account "BAC dólares" and no rules. Each run then called
`POST /api/imports`, uploaded the file through the presigned POST, and polled
`GET /api/imports/{id}` (`~/tmp/p004-perf/run.mjs`). Worker time is the `Duration` of the
`ImportWorkerFn` `REPORT` log line. "Upload to `DONE`" is the job's `updatedAt` at `DONE` minus
the S3 object's `LastModified`, which has whole seconds only. `ImportWorkerFn` has 3,008 MB and
a 60 s timeout, and its bundle holds the `TOTAL` and `UNTAGGED` deltas.

| Run | Rows | Start | Worker `Duration` | Init | Max memory used | Upload to `DONE` | Result |
|---|---|---|---|---|---|---|---|
| `synthetic-p3-004perf1` | 5,000 | cold | 10,509 ms | 609 ms | 196 MB | 12.9 s | `DONE`, 5,000 imported, 0 row errors, 0 skipped, totals and counts match |
| `synthetic-p3-004perf2` | 5,000 | warm | 9,337 ms | — | 201 MB | 11.1 s | same |
| `synthetic-p3-004perf3` | 1,000 | warm | 2,103 ms | — | 201 MB | 3.0 s | `DONE`, 1,000 imported, 0 row errors, totals and counts match |
| `synthetic-p3-004perf4` | 5,000 | warm | 10,019 ms | — | 201 MB | 10.9 s | same as perf1 |

No run timed out, and each upload started exactly one worker run. After perf2's import, its
`MONTH#2026-10#TOTAL#USD` item counted 5,000 transactions and `MONTH#2026-10#UNTAGGED#USD`
counted 3,349 (the rows of money out).

**Mechanism.** In `api/src/ingest/ingest-pipeline.ts`, `rollupKeys` gives each row the rollup
items its write adds to (from `RollupPlanner.plan`). `planWrites` puts new rows with the same
key set into one `TransactWriteItems` of up to 100 items (002 research R8). The writer loop in
`importRows` then starts only a write whose keys are not in its `busy` set. Since 004,
`contribution` in `api/src/rollups/rollup-planner.ts` gives every counted row its month's
`TOTAL` key and every untagged expense row its month's `UNTAGGED` key. So every write of a
month holds the same `TOTAL` key, and the 16 writers run that month's writes one at a time. A
replay of `planWrites` and the writer loop on this file (`~/tmp/p004-perf/plan.mts`, outside
the repo) gives these numbers:

| Keys | Writes | Of which batches | Writes in flight |
|---|---|---|---|
| Without `TOTAL` and `UNTAGGED` (before 004) | 1,744 (1,651 rows of money in alone, with no rollup key; 93 batches by day's slice) | 93 | 16 |
| With them (deployed) | 127 (about 39 rows each) | 127 | 1 |

The time stayed about the same because the same change also packs every row into a batch:
127 writes one after another, at about 70 to 85 ms each, take about as long as 001's 5,000
single-row writes 16 at a time. The time grows with the rows: 2.1 s for 1,000 rows (38 writes)
and 9.3 to 10.5 s for 5,000 (127 writes). A statement that spans two months gets one queue per
month.

**Verdict: SC-004 is still met.** 10.9 to 12.9 s from upload to `DONE` (9.3 to 10.5 s of worker
time) is under 15 s and in the range 001 measured before 004 (10.3 to 11.9 s, T151) and 002
measured (T093). The margin is 2 to 4 s. Not measured: a file whose rows are filed by rules
makes more, smaller batches. The replay of T093's file with its three rules gives 161 writes in
a row. At the speed measured here, that is about 12 to 13 s of worker time, close to 15 s from
upload. Research R3 and 002 R8 stay as they are.

**Synthetic data deleted** (`~/tmp/p004-perf/cleanup.mjs`, a query on each exact partition
`USER#synthetic-p3-004perf{1,2,3,4}`, no scan; nothing else read or touched):

| Store | perf1 | perf2 | perf3 | perf4 | Total |
|---|---|---|---|---|---|
| `Reference` items | 1 | 1 | 1 | 1 | 4 |
| `Transactions` items | 5,000 | 5,000 | 1,000 | 5,000 | 16,000 |
| `Ingestion` items | 5,002 | 5,002 | 1,002 | 5,002 | 16,008 |
| `Aggregates` items | 33 | 33 | 33 | 33 | 132 |
| Raw-ingest objects (`imports/<user>/`) | 1 | 1 | 1 | 1 | 4 |

A second, dry run found 0 items in the four partitions of each table and no object under
`imports/` or `raw/` for these users. No Cognito user was created or deleted.

## Still needs a person

- Sign in to the deployed app and walk both pages: the dashboard's tiles, month picker
  (stopping at the first month), "Colones | Dollars" and the notice, "Where the money went"
  with Category and Tag, "Show as table", the Budgets section, "Last 6 months", the tabs to
  "Money in and out" and its chart and table, and the loading, empty, and error states.
- S1.7 and SC-002: the four tiles and the headline sentence on the first screen at
  360 × 640 px with the stale banner, both currencies, and nothing to review. The code check of
  T062 puts the headline sentence at the fold; if it is below it, research R9 and the layout
  need revising (for example the currency switch on the tabs row).
- SC-001 (T061, left unchecked): load 5,000 purchases with `generate-budget-load.ts --month`
  on a faster connection and time both pages in a browser on a mid-range phone or Chrome's
  "Mid-tier mobile" profile (the API part is about 461 ms for the dashboard and 315 ms for
  "Money in and out", Phase 7).
- 001's SC-004 (import within 15 s): re-time a 5,000-row statement import. Every counted row of
  a month now adds to that month's `TOTAL` item, and the import never runs two writes that
  share a rollup item at the same time (002 research R8), so a month's writes may now run one
  after another. If it is over 15 s, revise research R3 and 002 R8 before changing the code.
- The full backfills (quickstart.md §2 without `--user`, and 003's `backfill-slices.ts`) for
  the transactions 001 to 003 recorded before these deployments, which this run did not read.
  Until they run, an existing user's dashboard misses those months.
- 001's T171 (phone timings of quick-add), the exception carried from 001.
