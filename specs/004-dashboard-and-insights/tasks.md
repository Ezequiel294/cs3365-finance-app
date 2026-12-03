---

description: "Task list for feature 004: Dashboard and Insights"
---

# Tasks: Dashboard and Insights

**Input**: Design documents from `/specs/004-dashboard-and-insights/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Required. Constitution IV makes tests first non-negotiable: in every story phase the
test tasks come first and MUST fail before that story's implementation tasks run.

**Organization**: Tasks are grouped by user story so each story can be built, tested, and
demonstrated on its own. Story labels map to spec.md: US1 = 04-S01a, US2 = 04-S01, US3 =
04-S03, US4 = 04-S06. Test tasks name the spec scenarios they cover as "S<story>.<scenario>"
(for example S3.4 = Story 3, scenario 4).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to
- Field rules are cited as `data-model.md <heading> Entity.field` (this feature's data model,
  or 001's to 003's where the entity is theirs and unchanged); wording comes from class
  diagram 2d and research R9 unless the task says otherwise

## Path Conventions

001's layout (001 plan.md): Next.js app at the root (`app/`), shared Zod schemas and types in
`shared/`, API in `api/src/` with tests in `api/test/`, CDK in `infra/` (unchanged by this
feature). App tests run in 001's `app/lib` Vitest project (plan.md Structure Decision).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Bring the design documents in line with the plan before any code.

- [X] T001 [P] Update `docs/diagrams/sequences/04-dashboard-and-insights.md` per plan.md "Diagram updates required" (intro, 04-S01a, 04-S01, 04-S03, 04-S06): per-currency amounts, the two shapes of `GET /api/analytics/spending`, the reads of research R1, R2, R5, R6, unordered rows ranked by the page, the tag limit rule, and `/cashflow?currency=`
- [X] T002 [P] Update `docs/diagrams/sequences/01-accounts-and-ingestion.md` and `docs/diagrams/sequences/02-categorization-and-rules.md` per plan.md: the `TOTAL` and `UNTAGGED` month deltas in every write that carries rollup deltas (01-S02, 01-S03, 01-S05, 01-S08b, the 01-S04 merge, the 01-S10 delete, the 02-S02 edit, the 02-S05 filing)
- [X] T003 [P] Update `docs/diagrams/sequences/README.md`: the `MONTH#<yyyy-mm>#TOTAL#<currency>` and `MONTH#<yyyy-mm>#UNTAGGED#<currency>` keys with their fields, and no `DAY#<date>#TOTAL` (research R1, R2)
- [X] T004 [P] Update `docs/diagrams/class-diagram.md` with every class-diagram item of plan.md "Diagram updates required" (§1a, §2a, §2b, §2c, §2d, §3a, §3c, §4, §8), including the wording table of research R9
- [X] T005 [P] Update `docs/diagrams/context.md` "Rollup engine" per plan.md (month totals per currency, including untagged spending)
- [X] T006 Parse every Mermaid block changed by T001–T005 with a scratch validator outside the repository (`mermaid@11` and `jsdom` from `https://registry.npmjs.org/`, running `mermaid.parse` on each block) and fix any syntax error (constitution, Definition of Done)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Features 001 to 003 already hold sign-in, the shell, the API, the three stacks,
the `Aggregates` table, the rollup planner with its category, tag, and slice deltas, the
review count, budget progress, and the UI kit with `ChartFrame`, `Meter`, `Disclosure`,
`StatTile`, `Tabs`, `MonthPicker`, and `DataTable`. US1 needs nothing else, so this phase
only confirms that baseline (constitution V).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T007 Confirm feature 003 is done: every task in `specs/003-budgets-and-limits/tasks.md` is checked, `npm test` and `npm run typecheck` pass on this branch, and the 003 stacks are deployed; record the baseline commit in `specs/004-dashboard-and-insights/demo.md`

**Checkpoint**: Foundation ready; user story work can begin

---

## Phase 3: User Story 1 - 04-S01a Open the dashboard (Priority: P1) 🎯 MVP

**Goal**: A dashboard that opens on the right month and currency and shows Spent, Money in,
Left over, and To review, with the month picker, the currency switch, the other-currency
notice, the footnote, and the empty, loading, and error states. Every transaction write
keeps the month totals it reads.

**Independent Test**: With transactions recorded this month, open the dashboard and read
this month's Spent, Money in, Left over, and To review figures without scrolling or operating
any control; step back one month with the month picker and see last month's figures; sign
in as a user with no transactions and see "Nothing to show yet" with its two actions.

### Tests for User Story 1 ⚠️

> Write these first and make sure they fail.

- [X] T008 [P] [US1] Write `api/test/unit/rollups/rollup-planner.month-total.test.ts`: an `expense` adds `amountMinor` to `MONTH#<month>#TOTAL#<currency>` `expenseMinor` and 1 to `count`, a `refund` subtracts it, an `income` adds to `incomeMinor`, an `excluded` writes none; the item is written for an uncategorized transaction too; a change of `localDate` month or of kind between flows moves the amounts between items; an edit that changes only the category or tags writes no `TOTAL` delta (netting); every amount is an integer (research R1; FR-005, FR-029, FR-031; `data-model.md` Month total `SpendingRollup.month`, `SpendingRollup.currency`, `SpendingRollup.incomeMinor`, `SpendingRollup.expenseMinor`, `SpendingRollup.count`)
- [X] T009 [P] [US1] Extend `api/test/unit/transaction-service.create.test.ts`, `transaction-service.update.test.ts`, `transaction-service.delete.test.ts`, `transaction-service.merge.test.ts`, and `transaction-service.file-waiting.test.ts`: each write carries its `TOTAL` deltas in the same `transactWrite`; the worst-case merge (20 tags on each side, the sides in different months) still plans at most 71 items with the `TOTAL` keys (68 before this feature, research R3; T040 raises the bound to 74 with the `UNTAGGED` keys); `fileWaiting` chunks count them towards their 100 items; SC-003 invariant: after every write of the fixtures, each `TOTAL` item equals the sum of its month's counted transactions in that currency
- [X] T010 [P] [US1] Write `api/test/unit/spending-analytics-service.summary.test.ts`: `summary(userId, from, to)` returns one `MonthTotal` per month and currency, zero-filled and oldest first (contracts/api.md "Types"); `firstMonth` is the month of the earliest `TXN#` key, including a month with only a transfer, and `null` with no transaction (research R5, Clarification 2); `accountCurrencies` lists the currencies of the user's accounts; `latestEarlierMonth` is `null` when a month of the range has data, and otherwise the latest earlier month whose `TOTAL` item has `count > 0`, across a page boundary of the query, or `null` when there is none (research R5); another user's items are never read (FR-030; `data-model.md` "Derived records" `MonthTotal`, `SpendingSummary`)
- [X] T011 [P] [US1] Write `api/test/unit/analytics-router.spending.test.ts` against contracts/api.md "Spending" for the range shape: `200 SpendingSummary`; `400 fields.from` and `fields.to` for a bad format, `from > to`, or more than 12 months; `400` for a query that mixes the two shapes or has neither
- [X] T012 [P] [US1] Write `api/test/unit/backfill-month-totals.test.ts`: the script groups counted transactions by month and currency into `TOTAL` items with `incomeMinor`, `expenseMinor`, and `count`, skips `excluded` flows, puts each item (not `ADD`), and a second run gives the same items (research R3)
- [X] T013 [P] [US1] Write `shared/schemas/spending-query.test.ts` for `SpendingQuery`: the range shape (`from`, `to` as `yyyy-mm`, at most 12 months, `from ≤ to`) and refusal of anything else for now (contracts/api.md "Spending")
- [X] T014 [P] [US1] Write `app/lib/dashboard-view.test.ts` for `dashboardView(summary, params, today)`: the URL's valid `currency` wins; otherwise the only currency with `count > 0` in the twelve months ending with the current month (S1.12, including accounts in colones and transactions only in dollars, research R5); otherwise the accounts' shared currency; otherwise `CRC` (S1.13, Clarification 1); `showSwitch` only when both currencies have data in those twelve months (FR-028a); the month opens on the current month when its row has `count > 0` (S1.1), otherwise the latest of the twelve that has (S1.2); a URL month before `firstMonth` or after the current month is clamped (S1.3, Clarification 2); an invalid `month` or `currency` is ignored; `otherCurrencyHasData` for the month shown (S1.14, FR-028b); every figure in the one currency shown (FR-028, SC-007); the month opens on `latestEarlierMonth` when none of the twelve has data (FR-002, spec Edge Cases); `empty` when none of the twelve has data and `latestEarlierMonth` is null, including a user whose only transactions are transfers, so `firstMonth` is set (S1.8, FR-007, spec Edge Cases); a chosen month older than the twelve asks for that month's totals alone (research R5; US4 widens it to six, T058); Costa Rica's date decides the current month at 00:30 UTC on 1 December 2026 (FR-031)
- [X] T015 [P] [US1] Write `app/lib/dashboard-labels.test.ts`: the tiles' values for ₡250,000 in and ₡180,000 spent ("₡180,000", "₡250,000", "+₡70,000"), a negative Left over with a minus sign (S1.5); "0" and "All caught up" at zero to review (S1.6); the footnote "All amounts in colones. Transfers between your own accounts and card payments are not counted." and its dollar version (S1.11); the notice "You also have dollar transactions in Oct 2026." and its colones version (S1.14); months written "Oct 2026" (FR-027a); a $40 purchase is in no colones figure (S1.15, SC-007)

### Implementation for User Story 1

- [X] T016 [P] [US1] Add `MonthTotal` and `SpendingSummary` to `shared/types.ts` (`data-model.md` "Derived records" `MonthTotal.month`, `MonthTotal.currency`, `MonthTotal.incomeMinor`, `MonthTotal.expenseMinor`, `MonthTotal.count`, `SpendingSummary.months`, `SpendingSummary.firstMonth`, `SpendingSummary.accountCurrencies`, `SpendingSummary.latestEarlierMonth`) and the range shape of `SpendingQuery` to `shared/schemas/spending-query.ts`
- [X] T017 [US1] Let `Keys.month(month, dimension, id?, currency)` in `api/src/repositories/keys.ts` build `MONTH#<month>#TOTAL#<currency>` with no id; add `getMonths(userId, months)` (one `BatchGetItem` of the `TOTAL` keys of both currencies, unprocessed keys retried) to `api/src/repositories/aggregate-repository.ts`; add `latestMonthBefore(userId, month)` (descending query of `MONTH#` keys below `MONTH#<month>`, paginated until the first `TOTAL` item with `count > 0`) to the same file; add `firstLocalDate(userId)` (`begins_with TXN#`, ascending, `Limit 1`) to `api/src/repositories/transaction-repository.ts` (`data-model.md` Month total `SpendingRollup.month`, `SpendingRollup.currency`; "Other tables")
- [X] T018 [US1] Add the `TOTAL` delta to `RollupPlanner.plan(old, new)` in `api/src/rollups/rollup-planner.ts`, netted with the category, tag, and slice deltas (research R1; `data-model.md` Month total `SpendingRollup.incomeMinor`, `SpendingRollup.expenseMinor`, `SpendingRollup.count`); confirm `TransactionService` and the `fileWaiting` chunk filling in `api/src/services/transaction-service.ts` pass and count the new keys
- [X] T019 [US1] Implement `api/src/services/spending-analytics-service.ts` `summary(userId, from, to)` (zero-filled months, `firstMonth`, `accountCurrencies` from `ReferenceRepository` accounts, and `latestEarlierMonth` only when no month of the range has data; research R5; `data-model.md` "Derived records" `MonthTotal.count` (zero-filled), `SpendingSummary.firstMonth`, `SpendingSummary.accountCurrencies`, `SpendingSummary.latestEarlierMonth`) and register it in `api/src/factory.ts`
- [X] T020 [US1] Add `GET /api/analytics/spending` (range shape) to `api/src/routers/analytics.ts`, validated with `SpendingQuery`
- [X] T021 [US1] Implement `api/scripts/backfill-month-totals.ts` (`--transactions-table`, `--aggregates-table`, and, as 003's `backfill-slices.ts`, `--user <sub>` to query one partition instead of scanning; group with `shared/money.ts` `flow()`, put each `TOTAL` item) per research R3
- [X] T022 [P] [US1] Implement `app/lib/dashboard-view.ts` (`dashboardView`, research R5; reads `data-model.md` "Derived records" `SpendingSummary.firstMonth`, `SpendingSummary.latestEarlierMonth`, `MonthTotal.count`) and `app/lib/dashboard-labels.ts` (tiles, footnote, notice; amounts through `shared/money.ts`)
- [X] T023 [P] [US1] Implement `app/lib/analytics-loader.ts` (server-only `AnalyticsLoader.monthlyTotals(from, to)` through 001's `api()` in `app/lib/server-api.ts` (the `ApiClient` of `app/lib/api-client.ts` with the user's token; its requests are already `cache: "no-store"`) and `loaded()` of `app/lib/load.ts`, so a failed call renders `error.tsx`, research R9)
- [X] T024 [P] [US1] Add `Delta` to `app/ui/` (`amountMinor`, `currency`, signed with + or −, never colour alone; class diagram 2b as updated by T004), and `earliestMonth` to `app/ui/MonthPicker.tsx` so stepping back stops at it (S1.3), with an optional `params` the arrows keep in their links (the dashboard's `currency` and `groupBy`, FR-003); give 001's `Tabs` an optional `href` per item so its links can keep the page's other parameters (T025b, T050, T057, T058; without it a tab links to `?tab=` as before)
- [X] T025 [US1] Build `app/(app)/dashboard/page.tsx`: `PageHeader` "Dashboard" with the `MonthPicker`; four `StatTile`s (Spent, Money in, Left over with `Delta`, To review linking to `/review` with 002's count); the footnote; zero tiles for a chosen month without data; for a chosen month older than the twelve, a second totals call for that month alone; the phone layout of research R9 (S1.1–S1.3, S1.5, S1.6, S1.9, S1.11, S1.15, FR-001 to FR-006)
- [X] T025a [US1] Add `app/(app)/dashboard/loading.tsx` (`Skeleton` in the page's shape) and `error.tsx` ("Your figures couldn't be loaded." and "Try again"), and the whole-page "Nothing to show yet" with "Import a statement" and "Connect Gmail" when `empty` in `app/(app)/dashboard/page.tsx` (S1.8, S1.10, FR-007, FR-026, FR-027)
- [X] T025b [US1] Build `app/(app)/dashboard/CurrencySwitch.tsx` (server-rendered links "Colones", "Dollars" on 001's `Tabs` with an `href` per item, keeping `month` and `groupBy` in the address, shown only when `showSwitch`) and render it on the `MonthPicker`'s row in `app/(app)/dashboard/page.tsx`, with the other-currency notice under that row (S1.12–S1.14, FR-028 to FR-028b)
- [X] T026 [US1] Put Dashboard first in the primary navigation, which 003 moved to `app/(app)/ReviewNavSlot.tsx` (it builds the items for `app/(app)/PrimaryNav.tsx`), and make `app/(app)/page.tsx` (the `/` route of 001's route group; there is no `app/page.tsx`) redirect to `/dashboard` instead of `/transactions` (FR-001, class diagram 2b)
- [X] T027 [US1] Build, run all tests, deploy, run `api/scripts/backfill-month-totals.ts` as quickstart.md §2 says right after the deploy and before any scenario that records a transaction (an agent runs it with `--user` on its synthetic users only; the full run is the owner's), run the 04-S01a scenarios of quickstart.md that need no breakdown (the headline sentence of S1.7 is checked with US2), and record the demo steps in `specs/004-dashboard-and-insights/demo.md`

**Checkpoint**: The dashboard opens with its headline figures on the deployed app, and every transaction write keeps the month totals

---

## Phase 4: User Story 2 - 04-S01 See where the month's money went (Priority: P1)

**Goal**: The category breakdown with its headline sentence, the uncategorized row and its
"not filed yet" line, six rows and the tail, and Other and Uncategorized last.

**Independent Test**: With October's spending filed as Eating out ₡61,200, Groceries ₡40,000,
Transport ₡18,000, Other ₡10,800, and ₡50,000 uncategorized, open the dashboard on October
2026 and read "Eating out took 34% of Oct 2026", the categories ranked by share, and "Other"
and "Uncategorized" as the last two rows.

### Tests for User Story 2 ⚠️

- [X] T028 [P] [US2] Write `api/test/unit/spending-analytics-service.by-category.test.ts`: `byCategory(userId, month, currency)` returns one row per category with non-zero `expenseMinor` in that currency, named from the built-in and the user's categories; the uncategorized row (`categoryId: null`) is `TOTAL.expenseMinor − Σ CAT.expenseMinor` (S2.2, research R2); `shareBps` rounded half away from zero and absent when `spentMinor ≤ 0`; a refund reduces its category (S2.7); rows unordered; another user's `CAT` and `TOTAL` items, under their own partition, are never read or counted (FR-030); SC-003: after every write of the T009 fixtures, the rows add up to `spentMinor` (S2.6, FR-012; `data-model.md` "Derived records" `CategoryShare.shareBps`, `CategoryBreakdown.spentMinor`)
- [X] T029 [P] [US2] Extend `api/test/unit/analytics-router.spending.test.ts` and `shared/schemas/spending-query.test.ts` with the `groupBy=category` shape: `month`, `currency`, `groupBy` required, `200 CategoryBreakdown`, `400 fields.month`, `fields.currency`, `fields.groupBy` (contracts/api.md "Spending")
- [X] T030 [P] [US2] Write `app/lib/breakdown.test.ts` for the category view: October's sample ranks Eating out, Groceries, Transport, then Other and Uncategorized muted last, headline "Eating out took 34% of Oct 2026" (S2.1, S2.3); Other or Uncategorized never the headline even when largest (S2.4); nine ranked categories give six rows and "3 smaller categories · {amount}" (S2.5); ties by name; a row below zero after the ranked rows with no bar; the headline "No category stands out in {month}: everything is in Other or not filed yet." and "Nothing spent in {month}." (spec Edge Cases, S1.9); the line "{share}% of {month} is not filed yet. Review {n} transactions" (S2.2); rows, tail, and below-zero rows add up to Spent (S2.6) (research R4)
- [X] T031 [P] [US2] Write `app/lib/chart-scale.test.ts`, in the `app/lib` Vitest project, importing `app/ui/charts/scale.ts`: the bar maximum is the largest value, at least the largest marker, and a bar length is `value ÷ maximum` (class diagram 2c `BarList`)

### Implementation for User Story 2

- [X] T032 [P] [US2] Add `CategoryShare` and `CategoryBreakdown` to `shared/types.ts` (`data-model.md` "Derived records" `CategoryShare.categoryId`, `CategoryShare.shareBps`, `CategoryBreakdown.spentMinor`) and the month shape to `shared/schemas/spending-query.ts`
- [X] T033 [US2] Add `getMonth(userId, month, dimension)` (query `begins_with MONTH#<month>#<dimension>#`, both currencies) to `api/src/repositories/aggregate-repository.ts`, and `byCategory(userId, month, currency)` to `api/src/services/spending-analytics-service.ts` (research R2, R4)
- [X] T034 [US2] Add the `groupBy=category` shape to `GET /api/analytics/spending` in `api/src/routers/analytics.ts`, and `spendingByCategory(month, currency)` to `app/lib/analytics-loader.ts`
- [X] T035 [P] [US2] Implement `app/lib/breakdown.ts` (rank, fold, below-zero rows, muted rows, headline, not-filed line; research R4)
- [X] T036 [P] [US2] Add the bar maximum to `app/ui/charts/scale.ts` and build `app/ui/charts/BarList.tsx` with `BarRow` per class diagram 2c (HTML rows, the share and amount printed at the right, `muted` rows, a `<title>` per bar, the tail in a `Disclosure`)
- [X] T037 [US2] Build `app/(app)/dashboard/SpendingBreakdown.tsx` ("Where the money went" in a `ChartFrame` with the headline as its summary, the not-filed line linking to `/review`, the `BarList`, and "Show as table") and render it in the first column of the page's 2-column grid in `app/(app)/dashboard/page.tsx` (S2.1–S2.7, S1.4, S1.9, FR-008 to FR-012, FR-024)
- [X] T038 [US2] Build, run all tests, deploy, run the 04-S01 scenarios of quickstart.md and the first-screen check of S1.7 (SC-002), and record the demo steps in `specs/004-dashboard-and-insights/demo.md`

**Checkpoint**: The dashboard answers "which categories took the largest share" without any control

---

## Phase 5: User Story 3 - 04-S03 See spending by tag as well as by category (Priority: P2)

**Goal**: The Category | Tag switch, the tag view with six rows, "{n} more tags", the overlap
note, the untagged line, and each tag's limit where the rule allows; and the dashboard's
Budgets section.

**Independent Test**: With $286 tagged University this month and a monthly $300 budget on tag
University, switch the breakdown from Category to Tag and read "University $286" with its
$300 limit stated and marked on its bar, and the note that tags can add up to more than the
total; see the University budget in the Budgets section at 95%.

### Tests for User Story 3 ⚠️

- [X] T039 [P] [US3] Write `api/test/unit/rollups/rollup-planner.untagged.test.ts`: an `expense` or `refund` with no tags writes `MONTH#<month>#UNTAGGED#<currency>`; income and `excluded` write none; adding a first tag moves the amount out of it and removing the last moves it back; netting with the other deltas (research R2; `data-model.md` Month untagged spending `SpendingRollup.expenseMinor`, `SpendingRollup.count`)
- [X] T040 [P] [US3] Extend `api/test/unit/transaction-service.merge.test.ts` and `api/test/unit/backfill-month-totals.test.ts`: the worst-case merge plans at most 74 items with the `UNTAGGED` keys (research R3); the backfill also puts `UNTAGGED` items; SC-003 invariant for `UNTAGGED` after every write of the fixtures
- [X] T041 [P] [US3] Write `api/test/unit/spending-analytics-service.by-tag.test.ts`: `byTag(userId, month, currency)` returns one row per tag in that currency, a purchase with two tags in both (S3.2), and `untaggedMinor` from the `UNTAGGED` item; `limitMinor` and `budgetName` only for exactly one `MONTHLY` budget in the same currency with no categories and that tag alone (S3.4), and not for a weekly, a multi-tag, a category-and-tag, an other-currency budget, or two qualifying budgets; another user's `TAG` and `UNTAGGED` items and budgets are never read, counted, or used for a limit (FR-030) (spec Edge Cases; research R6; `data-model.md` "Derived records" `TagTotal.limitMinor`, `TagBreakdown.untaggedMinor`; 003 `data-model.md Budget.period`, `Budget.currency`, `Budget.categoryIds`, `Budget.tagIds`)
- [X] T042 [P] [US3] Extend `api/test/unit/analytics-router.spending.test.ts` and `shared/schemas/spending-query.test.ts` with `groupBy=tag` (`200 TagBreakdown`)
- [X] T043 [P] [US3] Extend `app/lib/breakdown.test.ts` for the tag view: ranked by amount with no share, ties by name; nine tags give six rows and "3 more tags" with no amount (S3.3, Clarification 4); the overlap note; "₡30,000 of Oct 2026's spending has no tag." only when untagged spending is not zero (S3.2, Clarification 3); "Limit {amount}" for a row with a limit (S3.4)
- [X] T044 [P] [US3] Write `app/lib/budget-strip.test.ts` for `budgetStrip(progress, currency)`: running budgets in the currency shown, highest `percent` first, ties by name, at most four (S3.5); ended and upcoming ranges left out (spec Assumptions); "No budgets yet" with no budgets and "No budgets in dollars" with budgets only in colones (S3.6); the caption "Each budget shows its current period." (S3.7, FR-017) (research R7)

### Implementation for User Story 3

- [X] T045 [US3] Let `Keys.month` build `MONTH#<month>#UNTAGGED#<currency>` in `api/src/repositories/keys.ts`; add the `UNTAGGED` delta to `RollupPlanner.plan` in `api/src/rollups/rollup-planner.ts` (research R2; `data-model.md` Month untagged spending `SpendingRollup.month`, `SpendingRollup.currency`, `SpendingRollup.expenseMinor`, `SpendingRollup.count`); extend `api/scripts/backfill-month-totals.ts` to put `UNTAGGED` items
- [X] T046 [P] [US3] Add `TagTotal` and `TagBreakdown` to `shared/types.ts` (`data-model.md` "Derived records" `TagTotal.limitMinor`, `TagTotal.budgetName`, `TagBreakdown.untaggedMinor`) and `groupBy=tag` to `shared/schemas/spending-query.ts`
- [X] T047 [US3] Add `byTag(userId, month, currency)` to `api/src/services/spending-analytics-service.ts` (tags through `getMonth(…, "TAG")`, the `UNTAGGED` item, budgets through `ReferenceRepository.listBudgets`; research R6); add the `groupBy=tag` shape to `api/src/routers/analytics.ts` and `spendingByTag(month, currency)` to `app/lib/analytics-loader.ts`
- [X] T048 [P] [US3] Extend `app/lib/breakdown.ts` with the tag view (research R6) and implement `app/lib/budget-strip.ts` (research R7)
- [X] T049 [US3] Add the marker (`markerMinor`, a 2 px tick, "Limit {amount}" under the label) and the "{n} more tags" tail with no amount to `app/ui/charts/BarList.tsx` (class diagram 2c as updated by T004)
- [X] T050 [US3] Add the `Tabs` "Category | Tag" (links keeping `month` and `currency`, `groupBy` in the address) and the tag view with its note and untagged line to `app/(app)/dashboard/SpendingBreakdown.tsx`, and load the breakdown of `groupBy` in `app/(app)/dashboard/page.tsx` (S3.1–S3.4, FR-013 to FR-015)
- [X] T051 [US3] Build `app/(app)/dashboard/BudgetStrip.tsx` (003's `Meter` and figures per budget linking to `/budgets?open=<id>`, the caption, "All budgets", the empty states with "Create a budget") with 003's `getProgress` from `app/actions/budgets.ts`, and render it beside "Where the money went" in `app/(app)/dashboard/page.tsx` (S3.5–S3.7, S1.4, FR-016, FR-017)
- [X] T052 [US3] Build, run all tests, deploy, run `api/scripts/backfill-month-totals.ts` again (it now writes the `UNTAGGED` items; research R3; `--user` as in T027) before recording transactions, run the 04-S03 scenarios of quickstart.md, and record the demo steps in `specs/004-dashboard-and-insights/demo.md`

**Checkpoint**: The breakdown answers by tag as well, with each tag's limit where one compares, and the dashboard shows the budgets

---

## Phase 6: User Story 4 - 04-S06 See money in alongside spending over time (Priority: P2)

**Goal**: "Money in and out" with its tiles, its two-series chart, and its month table; the
dashboard's "Last 6 months"; and the tabs between the two pages.

**Independent Test**: With income of $2,400 in August, nothing in September, and $1,900 in
October, and spending each month, open "Money in and out" and see a column for each month in
both series, September's income printed as "$0" on the baseline, the three totals with the
range "Aug 2026 – Oct 2026", and the month table.

### Tests for User Story 4 ⚠️

- [X] T053 [P] [US4] Write `app/lib/cashflow.test.ts`: the months shown run from the first month of the twelve with `count > 0` in the currency to the current month, with zeros after it (S4.1, S4.3, S4.5); the totals and the caption "Aug 2026 – Oct 2026" (S4.4); the table newest first (S4.4); fewer than three months → no chart and "Trends appear after three months of data. You have {n} so far." (S4.6, FR-023); the six months ending with the dashboard's month, without months before the first data (S4.7); `empty` with no data (S4.8) (research R8)
- [X] T054 [P] [US4] Extend `app/lib/chart-scale.test.ts`: column positions for one to twelve months at 360 px and 1200 px widths, `niceTicks` in whole units of the currency, a zero value giving no column and a "₡0" or "$0" label on the baseline (S4.3; class diagram 2c `ColumnChart`)

### Implementation for User Story 4

- [X] T055 [P] [US4] Implement `app/lib/cashflow.ts` (research R8)
- [X] T056 [P] [US4] Add the column positions to `app/ui/charts/scale.ts` and build `app/ui/charts/ColumnChart.tsx` with `ColumnSeries` per class diagram 2c (money in in slot 1 and spending in slot 2, legend of swatch and label, zero printed on the baseline, the latest month labelled, `<title>` per column, `minPoints` 3; FR-019, FR-020)
- [X] T057 [US4] Build `app/(app)/cashflow/page.tsx`, `loading.tsx`, and `error.tsx`: `PageHeader` with `Tabs` "Spending" and "Money in and out" (current), the currency switch of `app/(app)/dashboard/CurrencySwitch.tsx`, three `StatTile`s with the range caption, the `ChartFrame` "Money in and spending by month" with the `ColumnChart`, the `DataTable` by month, the footnote, and "Nothing to show yet" (S4.1–S4.6, S4.8, S4.9, FR-018 to FR-021, FR-023, FR-027); "Money in and out" marks Dashboard as current in `app/(app)/PrimaryNav.tsx` (an item's `also` paths count as current)
- [X] T058 [US4] Add the `Tabs` "Spending | Money in and out" to the header and the "Last 6 months" section (`ChartFrame` + `ColumnChart` from the twelve rows, "See 12 months" linking to `/cashflow` with the currency) to `app/(app)/dashboard/page.tsx`, and widen the second totals call for a month older than the twelve to the six months ending with it (research R5) (S4.7, S1.4, FR-022, FR-023)
- [X] T059 [US4] Build, run all tests, deploy, run the 04-S06 scenarios of quickstart.md, and record the demo steps in `specs/004-dashboard-and-insights/demo.md`

**Checkpoint**: All user stories work on the deployed app

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Checks that span every story

- [X] T060 [P] Extend `api/test/unit/logging.test.ts`: a spending summary, category and tag breakdown read, the backfill, and a transaction write with its month deltas never log an amount, a category or tag name, a budget name, or merchant text (constitution VII)
- [ ] T061 Add `--month <yyyy-mm>` to `api/scripts/generate-budget-load.ts` (all purchases dated across that month, in both currencies and across categories and tags; without it the script records the same data as in 003; one worker per currency, because every write now adds to its month's shared `TOTAL` item; research R10), run it for a test user as quickstart.md §3 says, time SC-001 on both pages on a mid-range Android phone, or, without one, in Chrome with the DevTools "Mid-tier mobile" profile (4× CPU slowdown and Fast 4G), and record the times in `specs/004-dashboard-and-insights/demo.md`; if a page is over 1.5 s, record it and revise research R5 or R9 in a `revise(implement)` commit before changing the code
- [X] T062 Check `/dashboard` and `/cashflow` at 360 × 640 px with the stale banner, the switch, and the notice shown (FR-006, research R9), in every state (loading, empty, error, under three months), and class diagram 2b rule 8 (contrast 4.5:1, nothing told by colour alone, visible focus, keyboard reachability) (FR-025, FR-026, SC-004, SC-005, SC-006); fix what fails in the page's own files
- [X] T063 Run every scenario of `specs/004-dashboard-and-insights/quickstart.md` on the deployed app and record the results in `specs/004-dashboard-and-insights/demo.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Depends on features 001 to 003's diagram updates. T001–T006 come
  before any code, so the code never goes beyond the design (`process.md` §7)
- **Foundational (Phase 2)**: Depends on Setup and on feature 003 being done; blocks every
  story
- **User stories (Phases 3–6)**: In priority order; each depends on the phases noted below
- **Polish (Phase 7)**: Depends on every story

### User Story Dependencies

- **US1 (04-S01a)**: After Foundational. No story dependencies
- **US2 (04-S01)**: Needs US1 (the `TOTAL` items, the service, the route, the page)
- **US3 (04-S03)**: Needs US2 (the breakdown section, `breakdown.ts`, and `BarList`)
- **US4 (04-S06)**: Needs US1 only (the totals, the page, the currency switch); it can be
  built alongside US2 or US3

### Within Each User Story

- Tests first, and they fail before implementation
- Shared types and schemas → repositories and the planner → services → routers → loader →
  pure page functions and components → pages
- The phase ends with build, all tests, deploy, and the demo record

### Parallel Opportunities

- T001–T005 (one diagram each)
- US1: tests T008–T015; then T016, T022–T024
- US2: tests T028–T031; then T032, T035–T036
- US3: tests T039–T044; then T046, T048
- US4: tests T053–T054; then T055–T056
- US4 can be built by the other team member once US1 is done, while US2 and US3 proceed
- The two team members can split US1's back end (T017–T021) from its front end (T022–T026)
  once T016 is done

---

## Parallel Example: User Story 1

```bash
# All US1 tests together:
Task: "rollups/rollup-planner.month-total.test.ts"   Task: "transaction-service.*.test.ts extensions"
Task: "spending-analytics-service.summary.test.ts"   Task: "analytics-router.spending.test.ts"
Task: "backfill-month-totals.test.ts"                Task: "shared/schemas/spending-query.test.ts"
Task: "app/lib/dashboard-view.test.ts"               Task: "app/lib/dashboard-labels.test.ts"

# Then the independent building blocks:
Task: "shared/types.ts and spending-query.ts"   Task: "app/lib/dashboard-view.ts and dashboard-labels.ts"
Task: "app/lib/analytics-loader.ts"             Task: "Delta and MonthPicker earliestMonth"
```

---

## Implementation Strategy

### MVP First

1. Setup (diagrams first) and the Foundational check
2. US1: month totals and the dashboard's headline figures, month, and currency. **Stop and
   validate**: a user opens one page and reads what they spent and received this month
3. US2: the category breakdown, which completes 04-S01's answer

### Incremental Delivery

1. US1 + US2 → deploy and demo (the dashboard answers its main question)
2. US3: tags, limits, and the Budgets section → deploy and demo
3. US4: Money in and out and "Last 6 months" → deploy and demo
4. Polish

### Two-Person Strategy

- Person A: back end of each story (schemas, planner, repositories, services, router,
  backfill)
- Person B: front end of each story (loader, pure page functions, charts, pages) and the
  diagram updates of Setup
- Both meet at each phase's demo task

---

## Notes

- [P] tasks touch different files and do not depend on incomplete tasks
- Every story phase leaves the app building, every test passing, and the demo recorded
- If a task shows that spec.md, plan.md, or this file is wrong, fix the artifact in a
  `revise(implement)` commit before the code goes beyond it (`process.md` §7)
- Commit after each task or logical group; the raw output of `/speckit-implement` is
  committed per phase as `speckit(implement): …` (`process.md` §3)

## Phase 8: Convergence

- [ ] T064 MEDIUM: Leave the share out of a category row below zero: `categoryView` in `app/lib/breakdown.ts` builds below-zero rows with the same `toRow`, so a category whose refunds exceed its purchases prints a negative share ("-1%") in its row, its bar title, and "Show as table", although the spec says a negative share is not a share of what was spent; drop `share` for those rows and add a `breakdown.test.ts` case asserting it per spec Edge Cases, spec Assumptions, and FR-008 (contradicts)
- [ ] T065 LOW: Print a negative month's real amount in `app/ui/charts/ColumnChart.tsx` instead of "₡0" or "$0" on the baseline (a month whose refunds exceed its spending reads ₡0 in the chart while the tiles and table show the negative amount), with a test, per FR-024 and FR-029 (contradicts)
- [ ] T066 LOW: Decide whether the under-three-months rule counts months with data or months shown (`app/lib/cashflow.ts` counts every month from the first with data to the current one, as research R8 says, while FR-023, US4/AC6, and class diagram §2c `minPoints` say months of data), then align `cashflow.ts` and its tests or revise research R8 and §2c per FR-023 and US4/AC6 (partial)
