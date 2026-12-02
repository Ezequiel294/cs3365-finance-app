---

description: "Task list for feature 003: Budgets and Limits"
---

# Tasks: Budgets and Limits

**Input**: Design documents from `/specs/003-budgets-and-limits/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Required. Constitution IV makes tests first non-negotiable: in every story phase the
test tasks come first and MUST fail before that story's implementation tasks run.

**Organization**: Tasks are grouped by user story so each story can be built, tested, and
demonstrated on its own. Story labels map to spec.md: US1 = 03-S02, US2 = 03-S11, US3 =
03-S10, US4 = 03-S15. Test tasks name the spec scenarios they cover as "S<story>.<scenario>"
(for example S3.4 = Story 3, scenario 4).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to
- Field rules are cited as `data-model.md Entity.field` (this feature's data model, or
  001's and 002's where the entity is theirs and unchanged); wording comes from class
  diagram 2d and research R10 unless the task says otherwise

## Path Conventions

001's layout (001 plan.md): Next.js app at the root (`app/`), shared Zod schemas, types, and
the period calculator in `shared/`, API in `api/src/` with tests in `api/test/`, CDK in
`infra/` (unchanged by this feature). New folder `api/src/budgets/` (plan.md Project
Structure).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Bring the design documents in line with the plan before any code.

- [X] T001 [P] Update `docs/diagrams/sequences/03-budgets-and-limits.md` per plan.md "Diagram updates required" (intro, 03-S02, 03-S10 with its settings flow, 03-S11, and a new 03-S15 diagram)
- [X] T002 [P] Update `docs/diagrams/sequences/01-accounts-and-ingestion.md` and `docs/diagrams/sequences/02-categorization-and-rules.md` per plan.md: the `SLICE#` `ADD` in the same write as every transaction write that 002 gave rollup deltas (01-S02, 01-S03, 01-S05, 01-S08b, the 01-S04 merge, the 01-S10 delete, the 02-S02 edit, the 02-S05 filing)
- [X] T003 [P] Update `docs/diagrams/sequences/README.md`: the `SLICE#` key, no `BUDGET#…#P#` or `#D#` keys, `PROFILE` with the week start only, `BUDGET#` with `currency`, totals and budgets kept per currency instead of "Totals are kept in **USD**", and a 03-S15 row in the index (research R1, R3, R9)
- [X] T004 [P] Update `docs/diagrams/class-diagram.md` with every class-diagram item of plan.md "Diagram updates required" (§1a, §2a, §2b, §2c, §2d, §3a, §3c, §4, §6, §7), including the wording table of research R10
- [X] T005 [P] Update `docs/diagrams/context.md` "Rollup engine" per plan.md (the spending slices budgets sum, instead of totals per budget)
- [X] T006 Parse every Mermaid block changed by T001–T005 with a scratch validator outside the repository (`mermaid@11` and `jsdom` from `https://registry.npmjs.org/`, running `mermaid.parse` on each block) and fix any syntax error (constitution, Definition of Done)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Features 001 and 002 already hold sign-in, the shell, the API, the three stacks,
the `Aggregates` table, the transaction write path with its rollup planner, and the Settings
page. US1 needs nothing else, so this phase only confirms that baseline (constitution V).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T007 Confirm feature 002 is done: every task in `specs/002-categorization-and-rules/tasks.md` is checked, `npm test` and `npm run typecheck` pass on this branch, and the 002 stacks are deployed; record the baseline commit in `specs/003-budgets-and-limits/demo.md`

**Checkpoint**: Foundation ready; user story work can begin

---

## Phase 3: User Story 1 - 03-S02 Set a separate limit for each spending area (Priority: P1) 🎯 MVP

**Goal**: Monthly budgets in one currency over categories and/or tags, counted from the
spending slices every transaction write keeps, all shown on one Budgets page.

**Independent Test**: With transactions tagged University and Hobby this month, create a
monthly "University" budget of $300 on tag University and a monthly "Hobby" budget of $80 on
tag Hobby, and see each on the Budgets page with only its own spending counted.

### Tests for User Story 1 ⚠️

> Write these first and make sure they fail.

- [X] T008 [P] [US1] Write `shared/schemas/budget.test.ts` for `NewBudget` and `BudgetChanges`: name trimmed 1–40, `limitMinor` an integer ≥ 1 (FR-028), `currency` `CRC` or `USD`, `period` `MONTHLY` (the other periods arrive with US3), repeated category or tag ids refused, `BudgetChanges` needs a change and a `version` and refuses a `currency` key with `fields.currency` "A budget's currency can't be changed." (S1.9, S1.10, FR-006; contracts/api.md "Budgets"; `data-model.md Budget.name`, `Budget.currency`, `Budget.limitMinor`, `Budget.period`, `Budget.categoryIds`, `Budget.tagIds`, `Budget.version`)
- [X] T009 [P] [US1] Write `api/test/unit/rollups/rollup-planner.slices.test.ts`: an `expense` adds `amountMinor` to one slice keyed by date, currency, category (or `-`), and tag set, a `refund` subtracts it, `income` and `excluded` write no slice; the tag set key is the same for the same tags in any order; a tag or category change moves the amount from the old slice to the new one; an edit that leaves the slice unchanged (for example a kind change between two `expense` kinds) writes no slice delta; slice deltas are netted with 002's category and tag deltas; every amount is an integer (research R3; FR-003, FR-004, FR-028; `data-model.md SpendingSlice.tagsetKey`)
- [X] T010 [P] [US1] Extend `api/test/unit/transaction-service.create.test.ts`, `transaction-service.update.test.ts`, `transaction-service.delete.test.ts`, `transaction-service.merge.test.ts`, and `transaction-service.file-waiting.test.ts`: each write carries its slice deltas in the same `transactWrite` (S1.7); a merge of two sides with 20 different tags each, in different months, plans at most 68 items, and `fileWaiting` chunks count slice keys towards their 100 items (research R3); no write reads a budget; a ₡8,000 purchase tagged Hobby still writes 002's `MONTH#<month>#TAG#<Hobby id>#CRC` delta of ₡8,000 alongside its slice (S1.2, FR-009)
- [X] T011 [P] [US1] Write `api/test/unit/budgets/budget-matcher.test.ts`: category in the list or list empty; at least one shared tag or list empty; a slice with two of the budget's tags counts once; only the budget's currency (S1.5, S1.6, S1.13; research R2; FR-002, FR-010)
- [X] T012 [P] [US1] Write `api/test/unit/budget-service.test.ts`: `create` stores a ULID, `nameKey`, `createdAt`, and version 1 with `attribute_not_exists`; a name equal to another budget's ignoring case and surrounding spaces is refused with `ConflictError` naming it (S1.15); a 21st budget is refused with the limit message (S1.16); unknown or another user's categories or tags are refused (S1.9, FR-007); `update` changes name, limit, categories, and tags with the version condition, a stale version is `ConflictError` with no retry, and a missing budget `NotFoundError` (S1.10); the currency never changes (FR-006); a second user's budgets are never listed or changed (FR-027)
- [X] T013 [P] [US1] Write `api/test/unit/budget-analytics-service.test.ts` for monthly budgets: spent is the sum of the matching slices of the current calendar month, uncategorized spending included for a budget with no category (S1.4, S1.6); income, transfers, and card payments never count and refunds subtract (S1.8); the response has `remainingMinor`, `overByMinor`, `onTrack`, and `over`, with budgets over their limit first (S1.3); a tag no budget targets produces no progress entry (S1.2); a budget created after its month's spending already shows it (S1.4); with the clock at 00:30 UTC on 1 December 2026, still 30 November in Costa Rica, November is the current month and a purchase with `localDate` 30 November counts in it (FR-023, spec Edge Cases); slices under another user's partition are never read or counted (FR-027); SC-002 invariant: after each create, save, update, merge, delete, and `fileWaiting` of the service tests' fixtures, and after a budget edit, every budget's spent equals the sum of its matching transactions
- [X] T014 [P] [US1] Write `api/test/unit/budgets-router.test.ts` and `api/test/unit/analytics-router.test.ts` against contracts/api.md "Budgets" (`POST`, `PATCH`) and "Progress" (`GET /api/analytics/budgets`): status codes, every `fields` error including `PATCH` with `currency` → `400 fields.currency` and its message, the exact 409 messages, and the response bodies
- [X] T015 [P] [US1] Write `api/test/unit/backfill-slices.test.ts`: the script groups spending transactions into slices with their totals, skips income and `excluded` flows, puts each slice (not `ADD`), and a second run gives the same items; with `--user` it queries that user's partition only and never scans (research R3)
- [X] T016 [P] [US1] Write `app/lib/budget-labels.test.ts`: the figures "{spent} of {limit} · {remaining} left" and "… · {overBy} over" in the budget's currency, and the header subtitle "{n} on track, {m} over" (S1.3, S1.11); `preselectedCurrency(accounts)` returns the one currency when every account shares it and nothing otherwise, including with no accounts (S1.14, FR-010)
- [X] T016a [P] [US1] Write `shared/periods.test.ts` for `MONTHLY`: `periodStart`, `periodEnd`, and `daysInPeriod` for a date at the start, middle, and end of months of 28, 30, and 31 days, and of a February in a leap year (research R5; data-model.md "Enumerations" `BudgetPeriod`)

### Implementation for User Story 1

- [X] T017 [P] [US1] Add `Budget`, `BudgetPeriod` (`MONTHLY` for now), `BudgetProgress` (without `percent`, `expectedMinor`, `pace`, `paceByMinor`, and `state`, which US2 and US3 add), and `SpendingSlice` to `shared/types.ts` (`data-model.md Budget.id`, `Budget.name`, `Budget.nameKey`, `Budget.currency`, `Budget.limitMinor`, `Budget.period`, `Budget.categoryIds`, `Budget.tagIds`, `Budget.createdAt`, `Budget.version`; `SpendingSlice.localDate`, `SpendingSlice.currency`, `SpendingSlice.categoryId`, `SpendingSlice.tagIds`, `SpendingSlice.spentMinor`, `SpendingSlice.count`)
- [X] T018 [P] [US1] Implement `NewBudget` and `BudgetChanges` in `shared/schemas/budget.ts` (strict objects; a `currency` key in `BudgetChanges` gives the `fields.currency` error "A budget's currency can't be changed." of contracts/api.md rather than the generic unknown-key error; `data-model.md Budget.name`, `Budget.currency`, `Budget.limitMinor`, `Budget.period`, `Budget.categoryIds`, `Budget.tagIds`, `Budget.version`)
- [X] T019 [US1] Create `shared/periods.ts` with `PeriodCalculator` for `MONTHLY`: `periodStart`, `periodEnd`, `daysInPeriod` on `yyyy-mm-dd` Costa Rica dates (research R5)
- [X] T020 [US1] Add `slice(localDate, currency, categoryId, tagsetKey)` and `budget(id)` to `api/src/repositories/keys.ts`; add `querySlices(userId, from, to)` (paginated, `SLICE#<from>` to `SLICE#<to>#~`) to `api/src/repositories/aggregate-repository.ts` and let `addItems` write slice deltas (`data-model.md SpendingSlice.localDate`, `SpendingSlice.currency`, `SpendingSlice.categoryId`, `SpendingSlice.tagIds`, `SpendingSlice.spentMinor`, `SpendingSlice.count`); add `listBudgets`, `getBudget`, `putBudget` (condition `attribute_not_exists`), and `updateBudget(userId, budget, expectedVersion)` to `api/src/repositories/reference-repository.ts`
- [X] T021 [US1] Add the slice delta to `RollupPlanner.plan(old, new)` in `api/src/rollups/rollup-planner.ts`, with the tag set key computed in `api/src/rollups/slice-key.ts` (`data-model.md SpendingSlice.tagsetKey`), netted with the category and tag deltas (research R3); confirm `TransactionService.write` and the `fileWaiting` chunk filling in `api/src/services/transaction-service.ts` pass the slice deltas and count them
- [X] T022 [P] [US1] Implement `api/src/budgets/budget-matcher.ts` (`matches(slice, budget)`, research R2)
- [X] T023 [US1] Implement `api/src/services/budget-service.ts` (`create`, `update`; name check on `nameKey` with the `es` locale, cap of 20, ids through `ReferenceRepository.getCategories`/`getTags`, research R1, R4; `data-model.md Budget.nameKey`, `Budget.createdAt`, `Budget.version`) and register it in `api/src/factory.ts`
- [X] T024 [US1] Implement `api/src/services/budget-analytics-service.ts` `progress(userId, today)` for monthly budgets: query the slices of the current month, sum the matches per budget, compute `remainingMinor` and `overByMinor`, order budgets over their limit first, and count `onTrack` and `over` (research R6); register it in `api/src/factory.ts`
- [X] T025 [US1] Implement `api/src/routers/budgets.ts` (`POST /api/budgets`, `PATCH /api/budgets/{id}`) and `api/src/routers/analytics.ts` (`GET /api/analytics/budgets`), and mount both in `api/src/handlers/api.ts`
- [X] T026 [US1] Implement `api/scripts/backfill-slices.ts` (`--transactions-table`, `--aggregates-table`, optional `--user`; scan, or query one user's partition, group with `shared/money.ts` `flow()` and `api/src/rollups/slice-key.ts`, put each slice) per research R3
- [X] T027 [P] [US1] Implement `app/lib/budget-labels.ts` (figures, header subtitle, and `preselectedCurrency(accounts)`; amounts through `shared/money.ts`)
- [X] T028 [US1] Implement `app/actions/budgets.ts` (`createBudget`, `updateBudget`, `getProgress`)
- [X] T029 [US1] Build `app/(app)/budgets/BudgetDialog.tsx` (client): Name; Currency (preselected with `preselectedCurrency` from `app/lib/budget-labels.ts`, read-only with the hint when editing); Limit; Period (Month only until US3); Categories and Tags (`ChipSelect`) with the hint "Leave both empty to count all spending…" and "You have no tags yet." with its link; errors under the fields with what was typed kept; titles "New budget" and "Edit budget" (S1.9, S1.10, S1.14, S1.15, S1.16; `data-model.md Budget.currency`)
- [X] T030 [US1] Build `app/(app)/budgets/page.tsx`, `loading.tsx`, `error.tsx`, and `app/(app)/budgets/BudgetCard.tsx`: `PageHeader` "Budgets" with the subtitle and "New budget"; one card per budget on the 2-column grid in the service's order with name, category and tag `Badge`s, "Monthly", the figures, and "Edit"; the empty state "No budgets yet" with its example and button (S1.1, S1.3, S1.11, FR-008)
- [X] T031 [US1] Add Budgets to the primary navigation after Review in `app/(app)/ReviewNavSlot.tsx`, where 001 builds the primary items that `app/(app)/layout.tsx` renders (FR-008, class diagram 2b)
- [X] T032 [US1] Build, run all tests, deploy, run `api/scripts/backfill-slices.ts` as quickstart.md §2 says right after the deploy and before any scenario that records a transaction (research R3), run the 03-S02 scenarios of quickstart.md including the SC-004 and SC-005 timings and SC-006 (a user with one account and nothing configured creates an all-spending budget), check that recording a transaction is unchanged by any budget (S1.12, FR-011), and record the demo steps and the times in `specs/003-budgets-and-limits/demo.md`

**Checkpoint**: Monthly budgets work on the deployed app, and every transaction write keeps the slices

---

## Phase 4: User Story 2 - 03-S11 See what proportion of each budget I have used (Priority: P2)

**Goal**: The percentage used, past 100% when over, with the amount over, days left, the
even-pace mark and sentence, and a day-by-day details chart.

**Independent Test**: With a monthly "Eating out" budget of ₡45,000 and ₡68,000 of eating out
this month, open Budgets and read "₡68,000 of ₡45,000 · 151% · ₡23,000 over" on its card, with
the bar marked as over.

### Tests for User Story 2 ⚠️

- [X] T033 [P] [US2] Extend `shared/periods.test.ts`: `daysLeft` and `elapsedDays` on the first, a middle, and the last day of a month (research R5)
- [X] T034 [P] [US2] Extend `api/test/unit/budget-analytics-service.test.ts`: `percent` 151 for ₡68,000 of ₡45,000 and `overByMinor` ₡23,000 (S2.2); rounding half away from zero; below zero when refunds exceed purchases; 0% with nothing spent and 100% at the limit with nothing left (S2.6); `expectedMinor` = round(limit × elapsed ÷ days); `pace` `on` within 5% of the limit and `ahead` or `under` otherwise, with US2 scenario 4's $300 budget on day 15 reading `on` at $160 and `ahead` by $20 at $170 (S2.4, FR-015); order by `percent` descending (research R6); after `update` with a new `limitMinor` partway through a period, `percent`, `remainingMinor`, `overByMinor`, and `expectedMinor` use the new limit at the next read (spec Edge Cases)
- [X] T035 [P] [US2] Write `api/test/unit/budget-analytics-service.burndown.test.ts`: every date of the period, cumulative spent per date up to today, the even-pace value per date, and the limit; the last cumulative value equals the progress `spentMinor` when nothing is dated after today (S2.5, FR-016; research R7)
- [X] T036 [P] [US2] Extend `api/test/unit/analytics-router.test.ts` with `GET /api/analytics/budgets/{id}?view=burndown` (200 and 404) per contracts/api.md "Progress"
- [X] T037 [P] [US2] Extend `app/lib/budget-labels.test.ts`: the figures with the percentage ("$286 of $300 · 95% · $14 left", "₡68,000 of ₡45,000 · 151% · ₡23,000 over"), the pace sentences "On pace", "{amount} ahead of an even pace", "{amount} under an even pace", the period line "Monthly · {n} days left", and the burn-down title (S2.1–S2.4)

### Implementation for User Story 2

- [X] T038 [P] [US2] Add `daysLeft`, `elapsedDays` to `shared/periods.ts`, and `percent`, `expectedMinor`, `pace`, `paceByMinor`, `daysLeft`, `periodStart`, `periodEnd` to `BudgetProgress` and the `BurndownSeries` type in `shared/types.ts` (data-model.md "Enumerations" `Pace`, "Derived records")
- [X] T039 [US2] Compute `percent`, `expectedMinor`, `pace`, `paceByMinor`, and `daysLeft` in `BudgetAnalyticsService.progress` and order by `percent` descending; implement `burndown(userId, budgetId, today)` from the period's slices, in `api/src/services/budget-analytics-service.ts` (research R6, R7)
- [X] T040 [US2] Add `GET /api/analytics/budgets/{id}?view=burndown` to `api/src/routers/analytics.ts` and `getBurndown(id)` to `app/actions/budgets.ts`
- [X] T041 [P] [US2] Add `Meter` to `app/ui/` per class diagram 2c (fill to `min(value ÷ limit, 1)`, critical fill and ▲ at or over the limit, the even-pace tick, the figures always printed beside it)
- [X] T042 [P] [US2] Add `app/ui/charts/scale.ts`, `app/ui/charts/ChartFrame.tsx` (title, summary sentence, "Show as table" `Disclosure` with a `DataTable`), and `app/ui/charts/LineChart.tsx` per class diagram 2c, server-rendered SVG with amounts in the budget's currency
- [X] T043 [US2] Extend `app/lib/budget-labels.ts` with the percentage figures, the pace sentence, the period line, and the burn-down title
- [X] T044 [US2] Update `app/(app)/budgets/BudgetCard.tsx`: the period line with days left, the `Meter` with the even-pace tick, the figures with the percentage and amount left or over, the pace sentence, and "Details" (`?open=<id>`) (S2.1–S2.4, FR-012 to FR-015)
- [X] T045 [US2] Build `app/(app)/budgets/BurndownSection.tsx` (spent line ending today, even-pace line, limit line, each labelled), with the budget's figures and percentage from `app/lib/budget-labels.ts` in its `ChartFrame` summary, and render it in `app/(app)/budgets/page.tsx` for `?open=<id>` (S2.1, S2.5, FR-012, FR-016)
- [X] T046 [US2] Build, run all tests, deploy, run the 03-S11 scenarios of quickstart.md, and record the demo steps in `specs/003-budgets-and-limits/demo.md`

**Checkpoint**: Every budget states its percentage, past 100% when over, and opens to its daily chart

---

## Phase 5: User Story 3 - 03-S10 Set a budget over a week, a month, or a year (Priority: P2)

**Goal**: Weekly, quarterly, yearly, and custom-range budgets running together, weeks that
start on the user's "Week starts on" day, and ended ranges listed last.

**Independent Test**: Create a weekly "Groceries", a monthly "Rent", and a yearly "Clothing"
budget, record purchases matching each, and see each count against its own period; then
change "Groceries" to monthly and see it recounted.

### Tests for User Story 3 ⚠️

- [X] T047 [P] [US3] Extend `shared/periods.test.ts`: weekly periods with a Monday start put Monday 30 November and Wednesday 2 December 2026 in the week of 30 November to 6 December (S3.4); a Sunday start gives 29 November to 5 December; a week across a year end is one week; calendar quarters and years (S3.6); a custom range is `upcoming` before its start, `running` inside it, `ended` after it, with `elapsedDays` 0 and `daysInPeriod` respectively (S3.7, S3.8; data-model.md "Enumerations" `BudgetState`)
- [X] T048 [P] [US3] Extend `shared/schemas/budget.test.ts`: every `BudgetPeriod`; `startDate` and `endDate` required exactly for `CUSTOM` and refused otherwise; an end date before the start date refused with the dates message (S3.1, S3.7; `data-model.md Budget.period`, `Budget.startDate`, `Budget.endDate`)
- [X] T049 [P] [US3] Extend `api/test/unit/budget-analytics-service.test.ts`: weekly, monthly, quarterly, yearly, and custom budgets counted together over the same slices, a Groceries purchase counting in "Groceries" and in an all-spending monthly budget but not in "Clothing" (S3.3, FR-018); changing a budget from monthly to weekly gives the current week's spending at the next read (S3.2, FR-021); a new week start changes every weekly budget's period at the next read and no other budget's (S3.5); an ended range comes after every running budget even when over its limit and is in neither header count; an upcoming range counts as on track (Clarification 2; S3.8; research R6)
- [X] T050 [P] [US3] Write `api/test/unit/settings-service.test.ts` and `api/test/unit/settings-router.test.ts`: `get` returns `{weekStart: "MONDAY"}` when there is no `PROFILE`; `update` puts `PROFILE` and nothing else; `PUT /api/settings` refuses a value that is not a day name and any `timeZone` key; a second user's settings are separate (S3.5, FR-020, FR-027; contracts/api.md "Settings")
- [X] T051 [P] [US3] Extend `app/lib/budget-labels.test.ts`: "Weekly · ends {day} · {n} days left", "Quarterly · {n} days left", "Yearly · {n} days left", "Aug 1 – Dec 15 · {n} days left", "Starts {date}", "Ended {date} · final figures" (S3.7, S3.8)

### Implementation for User Story 3

- [X] T052 [US3] Extend `shared/periods.ts` with `WEEKLY` (from `weekStart`), `QUARTERLY`, `YEARLY`, and `CUSTOM`, and the derived state (research R5; data-model.md "Enumerations" `BudgetState`, `WeekStart`)
- [X] T053 [P] [US3] Extend `BudgetPeriod` and add `UserSettings` and `WeekStart` to `shared/types.ts`, and allow every period with the custom dates in `shared/schemas/budget.ts`; add `SettingsChanges {weekStart}` in `shared/schemas/settings.ts` (strict, so `timeZone` is refused) (`data-model.md Budget.period`, `Budget.startDate`, `Budget.endDate`, `UserSettings.weekStart`)
- [X] T054 [US3] Add `profile()` to `api/src/repositories/keys.ts` and `getSettings`, `putSettings` to `api/src/repositories/reference-repository.ts`; implement `api/src/services/settings-service.ts` (default `MONDAY`, no rebuild, research R9) and register it in `api/src/factory.ts`
- [X] T055 [US3] Implement `api/src/routers/settings.ts` (`GET`, `PUT /api/settings`) and mount it in `api/src/handlers/api.ts`
- [X] T056 [US3] In `BudgetAnalyticsService.progress` in `api/src/services/budget-analytics-service.ts`, read `weekStart` with `getSettings`, compute every budget's period with `PeriodCalculator`, query the merged date ranges of the current periods, add `state`, order ended ranges last, and leave them out of the header counts (research R5, R6); `burndown` uses the same periods
- [X] T057 [US3] Implement `app/actions/settings.ts` (`getSettings`, `updateSettings`) and build `app/(app)/settings/PreferencesForm.tsx` (client) with "Week starts on" (Monday to Sunday), "Save", the hint "Weekly budgets are recalculated when you change this.", and the "Settings saved" toast, above Categories and Tags in `app/(app)/settings/page.tsx` (S3.5)
- [X] T058 [US3] Add the period choices (week, month, quarter, year, custom range with "Start date" and "End date") to `app/(app)/budgets/BudgetDialog.tsx`, with the dates error under the fields (S3.1, S3.7)
- [X] T059 [US3] Extend `app/lib/budget-labels.ts` with the weekly, quarterly, yearly, custom, upcoming, and ended period lines, and use them in `app/(app)/budgets/BudgetCard.tsx`
- [X] T060 [US3] Build, run all tests, deploy, run the 03-S10 scenarios of quickstart.md, and record the demo steps in `specs/003-budgets-and-limits/demo.md`

**Checkpoint**: Budgets of every period run side by side, and weekly ones follow the chosen week start

---

## Phase 6: User Story 4 - 03-S15 Delete a budget (Priority: P3)

**Goal**: A budget can be deleted after a confirmation, and nothing else changes.

**Independent Test**: Delete a budget after confirming, and see it gone from the Budgets page
while every transaction, category, tag, and other budget stays as it was.

### Tests for User Story 4 ⚠️

- [X] T061 [P] [US4] Extend `api/test/unit/budget-service.test.ts`: `delete(userId, id, version)` deletes only the `BUDGET#` item with the version condition; a stale version is `ConflictError` and a missing budget `NotFoundError` (S4.3, FR-026); no transaction, category, tag, slice, or other budget is written (S4.2, FR-025, SC-007)
- [X] T062 [P] [US4] Extend `api/test/unit/budgets-router.test.ts` with `DELETE /api/budgets/{id}?version=n` per contracts/api.md "Budgets" (204, 404, 409 and its message)

### Implementation for User Story 4

- [X] T063 [US4] Add `deleteBudget(userId, id, expectedVersion)` to `api/src/repositories/reference-repository.ts`, `BudgetService.delete` to `api/src/services/budget-service.ts` (research R8; `data-model.md Budget.version`), and `DELETE /api/budgets/{id}` to `api/src/routers/budgets.ts`
- [X] T064 [US4] Add `deleteBudget(id, version)` to `app/actions/budgets.ts`
- [X] T065 [US4] Build `app/(app)/budgets/DeleteBudgetDialog.tsx` (client) on 001's `ConfirmDialog` (001 T094) with the confirmation of research R10 ("Delete {name}?", the explanation, "Delete budget", "Cancel"), opened from Delete in `app/(app)/budgets/BudgetDialog.tsx` when editing; on success the card disappears without a reload and the toast says "Budget deleted"; a 409 shows the reload message (S4.1, S4.3, FR-024)
- [X] T066 [US4] Build, run all tests, deploy, run the 03-S15 scenario of quickstart.md, and record the demo steps in `specs/003-budgets-and-limits/demo.md`

**Checkpoint**: All user stories work on the deployed app

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Checks that span every story

- [X] T067 [P] Extend `api/test/unit/logging.test.ts`: a budget create, edit, and delete, a progress and burn-down read, a settings save, and a transaction write with its slice never log an amount, a limit, a budget name, or merchant text (constitution VII)
- [X] T068 Implement `api/scripts/generate-budget-load.ts` (`--user`, `--transactions`, `--budgets`; records the transactions through `TransactionService` so their slices are written, and the budgets through `BudgetService`), run it for a test user as quickstart.md §3 says, measure SC-001 on the deployed app, and record the time in `specs/003-budgets-and-limits/demo.md`; if it is over 1 s, record it and revise research R6 in a `revise(implement)` commit before changing the code
- [X] T069 Check `/budgets` (cards, dialog, details, delete confirmation) and `/settings` at 360 px wide, their loading, empty, and error states, and class diagram 2b rule 8 (contrast, nothing told by colour alone, including the over-limit `Meter`, visible labels and focus, keyboard reachability); fix what fails in the page's own files
- [X] T070 Run every scenario of `specs/003-budgets-and-limits/quickstart.md` on the deployed app and record the results in `specs/003-budgets-and-limits/demo.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Depends on features 001 and 002's diagram updates (001 T001–T006,
  002 T001–T006). T001–T006 come before any code, so the code never goes beyond the design
  (`process.md` §7)
- **Foundational (Phase 2)**: Depends on Setup and on feature 002 being done; blocks every
  story
- **User stories (Phases 3–6)**: In priority order; each depends on the phases noted below
- **Polish (Phase 7)**: Depends on every story

### User Story Dependencies

- **US1 (03-S02)**: After Foundational. No story dependencies
- **US2 (03-S11)**: Needs US1 (budgets, progress, the card)
- **US3 (03-S10)**: Needs US1; uses US2's `daysLeft` and period line when present, so it is
  done after US2
- **US4 (03-S15)**: Needs US1 only (the budget record and the dialog)

### Within Each User Story

- Tests first, and they fail before implementation
- Shared types, schemas, and periods → repositories → services → routers → Server Actions →
  pages
- The phase ends with build, all tests, deploy, and the demo record

### Parallel Opportunities

- T001–T005 (one diagram each)
- US1: tests T008–T016a; then T017–T018, T022, T027, and T019 after T017
- US2: tests T033–T037; then T038, T041–T042
- US3: tests T047–T051; then T053, and T052 after it
- US4: tests T061–T062
- US4 can be built alongside US2 or US3 once US1 is done, by the other team member
- The two team members can split US1's back end (T020–T026) from its front end (T027–T031)
  once T017–T019 are done (T019 after T017)

---

## Parallel Example: User Story 1

```bash
# All US1 tests together:
Task: "shared/schemas/budget.test.ts"               Task: "rollups/rollup-planner.slices.test.ts"
Task: "transaction-service.*.test.ts extensions"    Task: "budgets/budget-matcher.test.ts"
Task: "budget-service.test.ts"                      Task: "budget-analytics-service.test.ts"
Task: "budgets-router / analytics-router tests"     Task: "backfill-slices.test.ts"
Task: "app/lib/budget-labels.test.ts"              Task: "shared/periods.test.ts"

# Then the independent building blocks:
Task: "shared/types.ts additions"   Task: "shared/schemas/budget.ts"
Task: "api/src/budgets/budget-matcher.ts"   Task: "app/lib/budget-labels.ts"
# Then: "shared/periods.ts" (uses the Budget type)
```

---

## Implementation Strategy

### MVP First

1. Setup (diagrams first) and the Foundational check
2. US1: monthly budgets on the slices, the Budgets page. **Stop and validate**: a user can
   already keep a limit per area and see every budget's spending on one page

### Incremental Delivery

1. US2: percentage, pace, and the details chart → deploy and demo
2. US3: every period and the week-start setting → deploy and demo
3. US4: delete → deploy and demo
4. Polish

### Two-Person Strategy

- Person A: back end of each story (schemas, periods, planner, repositories, services,
  routers, scripts)
- Person B: front end of each story (Server Actions, pages, dialogs, `Meter`, charts) and the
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

---

## Phase 8: Convergence

- [X] T071 MEDIUM: State the days left on a weekly budget's card: `periodLine` in `app/lib/budget-labels.ts` returns "Weekly · ends {day}" with no days left, so a weekly card never says how many days remain; show "Weekly · {n} days left" (keep the end day if wanted), update the `budget-labels.test.ts` expectation (T051), and the wording row in research R10 / class diagram 2d per FR-015 and US2/AC4 (partial)
- [ ] T072 LOW: Remove the unused `TransactionService.save` in `api/src/services/transaction-service.ts`, or route it through `write()`: it puts a transaction with `store.transactWrite` and no rollup or spending-slice delta, so any future caller would break the FR-004 invariant that a budget equals the sum of its transactions; `saveParsed` and `saveBatch` are the live paths and nothing calls `save` per FR-004 (unrequested)
