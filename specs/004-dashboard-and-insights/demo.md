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
