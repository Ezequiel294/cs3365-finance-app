# Research: Budgets and Limits

**Feature**: `specs/003-budgets-and-limits/spec.md` | **Date**: 2026-12-01

Each entry resolves an unknown from the plan's Technical Context, or a place where the spec,
the design, and the plans of features 001 and 002 disagree. Format: decision, rationale,
alternatives considered. Research numbers of earlier features are written `001-R<n>` and
`002-R<n>`.

## R1. The budget record

- **Decision**: A budget is a `Reference` item `SK = BUDGET#<id>` (ULID id) holding `name`,
  `nameKey` (the name trimmed and lower-cased in the `es` locale), `currency` (`CRC` or
  `USD`), `limitMinor` (integer ≥ 1, in that currency), `period` (`WEEKLY`, `MONTHLY`,
  `QUARTERLY`, `YEARLY`, `CUSTOM`), `startDate` and `endDate` (only for `CUSTOM`,
  `endDate ≥ startDate`), `categoryIds` and `tagIds` (each may be empty), `countedFrom` (R4),
  and `version`. The design's `limitCents` becomes `limitMinor`, and `currency` is added.
  `BudgetChanges` has no `currency`: the field is fixed at creation (Clarification 1). Name
  uniqueness and the cap of 20 are checked in `BudgetService` against `listBudgets`, which
  is one query of at most 20 items.
- **Rationale**: Spec FR-001, FR-006, FR-010, Clarifications 1, 4, 5;
  `requirements-changes.md` ("Budget currency"). A per-currency limit uses the same
  `…Minor` naming as 002's rollups (002-R1), since a colones limit is not in cents.
- **Alternatives considered**: Unique-name marker items and a budget counter item to make the
  name and cap checks atomic (rejected: as 002-R9, one user creating two budgets at the same
  instant is not worth an item per name; the cap is a write-size bound, R3, and a 21st
  budget slipping through a race would still be refused at its next edit). Allowing the
  currency to change (rejected by Clarification 1).

## R2. Matching a transaction to a budget

- **Decision**: `BudgetMatcher.matches(txn, budget, weekStart)` is true when
  `txn.countsAsSpending()` (flow `expense` or `refund`), `txn.currency === budget.currency`,
  the transaction's period start (R5) exists for that budget and is on or after
  `budget.countedFrom`, `budget.categoryIds` is empty or contains `txn.categoryId`, and
  `budget.tagIds` is empty or shares at least one id with `txn.tagIds`. `matching(txn,
  budgets, weekStart)` returns `BudgetMatch {budgetId, periodStart}` for each match. A
  transaction counts at most once per budget whatever the number of shared tags.
- **Rationale**: Spec FR-002, FR-003, FR-010, US1 scenarios 5, 6, 8, 13; class diagram §7.
  Uncategorized spending matches a budget with no categories (scenario 6) because the
  category test is skipped when the list is empty.
- **Alternatives considered**: Converting other-currency spending (rejected by
  `requirements-changes.md`, "Budget currency", and constitution VI).

## R3. Budget totals in the save path, and the 100-item write

- **Decision**: One rollup item per budget and period, `Aggregates`
  `SK = BUDGET#<budgetId>#P#<periodStart>` with `spentMinor` and `count`, written with `ADD`
  in the same `TransactWriteItems` as the transaction. `TransactionService` loads the user's
  budgets (`ReferenceRepository.listBudgets`) and settings (`getSettings`) for each write;
  `processCsv` loads them once per import, as it loads the `RuleSet` (002-R3).
  `RollupPlanner.plan(old, new, oldMatches, newMatches)` adds a budget delta per match:
  `expense` adds `amountMinor` to `spentMinor`, `refund` subtracts it, and `count` moves by
  1; the old version's matches are subtracted. Budget deltas are netted per key with the
  category and tag deltas (002-R1), so a key whose net is zero is dropped. Every write path
  carries them: create, save (statement rows and alerts), update (category, tags, type),
  merge, delete, and `fileWaiting` (002-R6), whose chunk filling counts budget keys towards
  its 100 items. The design's per-day item `BUDGET#<id>#D#<date>` is **not** stored (R7),
  and `limitMinor` is not copied into the period item: only the current period is shown,
  and it is compared with the budget's limit (R6).
- **Write size**: a transaction's amount, date, and account cannot be edited (001 and 002),
  so the old and new versions of an update fall in the same period of every budget, and each
  budget contributes at most one netted key. The largest single-transaction write is the
  `TXN#` item, its claims (2), two `CAT` items, 40 `TAG` items (20 removed, 20 added), and 20
  budget keys: 65 items. A merge has two `TXN#` items whose dates may differ by up to 3 days
  (001's near-duplicate window), so a budget can contribute a key for each side's period:
  2 + 3 + 40 + 40 = 85 items, under DynamoDB's 100. This is why the spec caps budgets at 20
  (Clarification 4); a per-day item per budget would have made the merge 125 items.
- **Rationale**: Spec FR-004, SC-001, SC-002; the design's rollup engine (context model:
  "keeps totals per period, category, tag, budget … in the same write as each transaction")
  and the 03 sequences. Constitution VI: per-currency spending, integer minor units.
- **Alternatives considered**: Summing the period's transactions on every read of the
  Budgets page (rejected: up to 20 budgets with yearly periods would read a year of
  transactions on each page load, against SC-001's 1 second with 5,000 transactions, and the
  architecture fixes the rollup engine). Writing budget totals after the transaction, outside
  its write (rejected: a failure between the two writes would leave a budget that no longer
  equals its transactions, against SC-002).

## R4. Counting a new or changed budget (`countedFrom`)

- **Decision**: `BudgetService.backfill(userId, budget, today)` counts **only the current
  period** of the budget: it asks `PeriodCalculator` for the period containing today (for
  `CUSTOM`, the whole range, R5), queries `Transactions` for that date range
  (`TXN#<from>` to `TXN#<to>~`, paginated), keeps the matches (`BudgetMatcher`, without the
  `countedFrom` test), and replaces the budget's period items: it deletes every
  `BUDGET#<id>#P#` item and puts the current one with `spentMinor` and `count`. It then sets
  `budget.countedFrom` to that period's start. From then on the save path writes the totals
  of that period and of every later period, so each later period starts at zero and fills
  as transactions arrive, with no rebuild when a period rolls over. A transaction dated
  before `countedFrom` (for example, an old statement row imported later) matches no budget
  and writes nothing, because that period is never shown. `backfill` runs on create, on an
  edit of `period`, `startDate`, `endDate`, `categoryIds`, or `tagIds`, and for every weekly
  budget when the week-start day changes (R9). An edit of only `name` or `limitMinor` does
  not run it.
- **Ordering**: `create` puts the budget (with `countedFrom` already set to the current
  period start) and then writes its period item; `update` writes the budget with the version
  condition, then the period items. A transaction saved in the instant between the backfill's
  query and its put can be missed or counted twice; the next edit recounts it. The window is
  milliseconds, needs a transaction saved while the same user is saving a budget, and closing
  it would put a condition on every budget into every transaction write (20 more items),
  which R3 cannot afford. It is recorded as a known limit.
- **Rationale**: Spec FR-005, FR-021, US1 scenarios 4 and 10, US3 scenarios 2 and 5, SC-004
  (2 seconds); spec Assumptions ("Only the current period of each budget is shown").
  Constitution V: the design backfills 12 periods (03-S02 sequence) for history that no story
  in this feature shows; comparing periods is 04-S02, removed from scope.
- **Alternatives considered**: The design's 12 periods (rejected: twelve times the read for
  nothing shown, and for a yearly budget twelve years of transactions). Rebuilding at each
  rollover (rejected: nothing needs it, since a new period starts at zero).

## R5. Periods

- **Decision**: `PeriodCalculator` works on `yyyy-mm-dd` Costa Rica dates (001's
  `localDate`; the clock gives today in `America/Costa_Rica`). `periodStart(date, budget,
  weekStart)`:
  - `WEEKLY`: the latest date on or before `date` whose weekday is `weekStart`; the period is
    7 days and ignores month and year boundaries (FR-019).
  - `MONTHLY`, `QUARTERLY`, `YEARLY`: the first day of the calendar month, quarter
    (January, April, July, October), or year.
  - `CUSTOM`: `startDate` when `startDate ≤ date ≤ endDate`, otherwise none.
  `periodEnd`, `daysInPeriod`, `daysLeft` (days after today until the end, 0 on the last
  day), and `elapsedDays` (days from the start to today, today included) follow. A `CUSTOM`
  budget is `upcoming` when today is before `startDate` (elapsed 0, nothing counted until it
  starts, since no transaction can match), `running`, or `ended` when today is after
  `endDate` (elapsed = `daysInPeriod`, its period item holds the final figures).
- **Rationale**: Spec FR-017 to FR-023, US3 scenarios 4, 6, 7, 8;
  `requirements-changes.md` ("Budget periods", "Weekly periods"). The week-start setting
  defaults to Monday (1-pager assumption; class diagram §6 `SettingsService` defaults).
- **Alternatives considered**: Weeks counted from each budget's start date, as the 1-pager
  says (rejected: `requirements-changes.md`, "Weekly periods"). A time zone setting
  (rejected: spec Assumptions; 001 dates every transaction in Costa Rica time).

## R6. Progress figures

- **Decision**: `BudgetAnalyticsService.progress(userId, today)` lists the budgets, computes
  each one's current period, `BatchGet`s the period items (a missing item is zero spent),
  and returns `BudgetProgress {budget, state (running | upcoming | ended), periodStart,
  periodEnd, daysLeft, spentMinor, limitMinor, remainingMinor = limit − spent,
  overByMinor = max(0, spent − limit), percent, expectedMinor, pace}`:
  - `percent = round(spent × 100 ÷ limit)`, rounding half away from zero, with integer
    arithmetic and no bound either way (FR-012, FR-014: below zero when refunds exceed
    purchases).
  - `expectedMinor = round(limit × elapsedDays ÷ daysInPeriod)`.
  - `pace`: `on` when `|spent − expected| ≤ round(limit × 5 ÷ 100)`, otherwise `ahead` or
    `under` with `paceByMinor = |spent − expected|` (Clarification 3).
  - Order: running and upcoming budgets by `percent` descending (which puts every budget over
    its limit first), then ended custom ranges by `endDate` descending.
  - Header: `onTrack` = running and upcoming budgets with `spent ≤ limit`, `over` = running
    budgets with `spent > limit`; ended ranges are in neither (Clarification 2).
- **Rationale**: Spec FR-008, FR-012 to FR-015, US2 scenarios 1 to 6; class diagram §7
  (`percent`, `expectedCents`, `daysLeft`) and §2d (pace wording). One `BatchGet` of at most
  20 keys keeps the page within SC-001.
- **Alternatives considered**: Storing `percent` (rejected: derived, and it would need
  rewriting when the limit changes).

## R7. The details view: daily spending read from transactions

- **Decision**: `BudgetAnalyticsService.burndown(userId, budgetId, today)` queries
  `Transactions` for the current period from its start to the earlier of today and its end,
  keeps the matches (`BudgetMatcher`), sums `spentMinor` per date, and returns
  `BurndownSeries {dates (every date of the period), cumulativeSpentMinor (one value per date
  up to today), paceMinor (one per date, limit × day ÷ daysInPeriod), limitMinor}`. Its last
  cumulative value equals the period item's `spentMinor`, which the test of R12 asserts.
- **Rationale**: Spec FR-016, US2 scenario 5. Reading one budget's period on demand removes
  the design's `BUDGET#<id>#D#<date>` items from every transaction write, which is what keeps
  a merge under 100 items (R3). A yearly budget's details read at most a year of the user's
  transactions, a few thousand items in a handful of pages; the details view has no time
  target of its own.
- **Alternatives considered**: The design's per-day items (rejected: R3's write size, and
  20 more keys per write for a view of one budget at a time).

## R8. Routes and the delete

- **Decision**: The design's routes, plus one: `POST /api/budgets`, `PATCH
  /api/budgets/{id}`, **`DELETE /api/budgets/{id}?version=n`** (03-S15, backlog "Design to
  add"), `GET /api/analytics/budgets`, `GET /api/analytics/budgets/{id}?view=burndown`, `GET
  /api/settings`, `PUT /api/settings`. `BudgetService.delete(userId, id, version)` deletes the
  `BUDGET#` item with a version condition (`409` when it changed, `404` when it is gone),
  then deletes its period items. The period items are removed after the budget, outside one
  transaction: an item left behind by a failure is never read, because every read starts from
  the budget list, and its key holds the deleted budget's id. Deleting touches no
  transaction, category, tag, or other budget (FR-025). `PATCH` carries the version as 001's
  account edit does; on a failed condition it returns `409` (no automatic retry: unlike a
  transaction edit, a budget edit is the user's own form over values they read, 03-S10
  sequence "409, reload the budget").
- **Rationale**: Spec FR-006, FR-024 to FR-026, US4; 001's `DELETE
  /api/transactions/{id}?version=n` for the shape.
- **Alternatives considered**: Deleting the budget and its period items in one
  `TransactWriteItems` (rejected: a budget kept since its creation has one period item per
  period, which can pass 100 for a weekly budget after two years, and orphans are harmless).

## R9. The week-start setting

- **Decision**: `GET /api/settings` returns the `PROFILE` item or the default `{weekStart:
  "MONDAY"}`; `PUT /api/settings` takes `SettingsChanges {weekStart}` (a day name `MONDAY` to
  `SUNDAY`) and calls `SettingsService.update`, which puts `PROFILE` and, when `weekStart`
  changed, calls `BudgetService.rebuildWeekly(userId)`: `backfill` (R4) for each weekly
  budget, sequentially. The design's `timeZone` is neither accepted nor stored (spec
  Assumptions), and `baseCurrency` stays out of the item until feature 05 needs it.
  The Settings page gains the Preferences section with the single field "Week starts on".
- **Rationale**: Spec FR-020, US3 scenario 5; the 03-S10 settings sequence; 002 left the
  Preferences section and the settings routes to this feature (002-R10).
- **Alternatives considered**: Recounting weekly budgets in the background (rejected: the
  toast says the settings were saved, and US3 scenario 5 expects the budgets already
  recounted; at most 20 one-week queries take well under a second).

## R10. Pages

- **Decision**:
  - **Budgets** (`/budgets`, server-rendered) joins the primary navigation after Review, as
    in class diagram §2b (Dashboard arrives with 04). It shows the `PageHeader` ("Budgets",
    subtitle "{n} on track, {m} over", primary "New budget"), one `BudgetCard` per budget on
    the 2-column grid in R6's order, and, for `?open=<id>`, the `BurndownSection`.
  - `BudgetCard`: name; its categories and tags as `Badge`s; the period line; a `Meter` with
    `markerMinor = expectedMinor`; the figures; the pace sentence; links "Details" and
    "Edit". `Meter`, `ChartFrame`, and `LineChart` are new in this feature (class diagram
    §2c), with amounts formatted by `shared/money.ts` in the budget's currency (the design's
    whole-dollar labels become whole units of the currency).
  - `BudgetDialog` (client component): Name; Currency (`CRC`/`USD`, preselected when all the
    user's accounts share one, read-only when editing); Limit; Period (week, month, quarter,
    year, custom range with two dates); Categories and Tags (`ChipSelect`); and, when
    editing, Delete, which opens a confirmation naming the budget.
  - **Settings**: Preferences section with "Week starts on" and "Save" above Categories and
    Tags.
- **Wording added to class diagram §2d** (the rest of §2d's Budgets wording stays):

  | Where | Text |
  |---|---|
  | Fields | "Name", "Currency", "Limit", "Period", "Start date", "End date", "Categories", "Tags" |
  | Currency hint (editing) | "A budget's currency can't be changed. Create a new budget for the other currency." |
  | Name taken (409) | "You already have a budget called {name}." |
  | Limit reached (409) | "You can have up to 20 budgets. Delete one you no longer keep to add another." |
  | Dates | "The end date must be on or after the start date." |
  | Period, custom | "Aug 1 – Dec 15 · {n} days left" · upcoming: "Starts {date}" · ended: "Ended {date} · final figures" |
  | Delete confirmation | Title "Delete {name}?" · "Its progress will be removed. Your transactions, categories, tags, and other budgets stay as they are." · buttons "Delete budget", "Cancel" |
  | Deleted | Toast "Budget deleted" |
  | Edit refused (409) | "This budget changed since you opened it. Reload and try again." |
  | Week start hint | "Weekly budgets are recalculated when you change this." (class diagram §2d, kept) |

- **Rationale**: Spec Stories 1 to 4; class diagram §2b to §2d. Constitution III: the dialog,
  its pickers, the confirmation, and toasts are the only client components added; pages and
  charts are server-rendered SVG and HTML.
- **Alternatives considered**: A delete button on the card (rejected: the design keeps
  destructive actions in the edit dialog, as 001's transaction dialog does).

## R11. What stays as earlier features left it

- **Decision**: No change to the `Transaction` record, its indexes, or the category and tag
  rollups of 002. The dashboard's budget strip (04-S01) is not built. The Review badge and
  the transaction pages are untouched.
- **Rationale**: Constitution V; spec Assumptions (the strip is part of 04-S01).

## R12. Testing

- **Decision**: Vitest with `aws-sdk-client-mock`, as 001-R16 and 002-R11.
  - Unit: `PeriodCalculator` (a week from Monday 30 November to Sunday 6 December 2026, a week
    across a year end, a Sunday week start, quarters, custom upcoming, running, and ended,
    `daysLeft` and `elapsedDays` on the first and last days); `BudgetMatcher` (category and
    tag rules, empty lists, two shared tags counting once, currency, `excluded` flows,
    refunds, `countedFrom`); `RollupPlanner` budget deltas (netting with category and tag
    deltas; an update that keeps a budget's match drops its key); a worst-case merge with 20
    tags and 20 matching budgets on both sides plans at most 85 items; `BudgetService`
    (create with backfill, edit recounts only when period or filters change, name taken,
    21st refused, currency not accepted in `BudgetChanges`, version conflict, delete and its
    period items); `BudgetAnalyticsService` (percent 151 for ₡68,000 of ₡45,000, below zero,
    0% and 100%, `overByMinor`, pace on/ahead/under at the 5% boundary with US2 scenario 4's
    $160 and $170, ordering and header counts with an ended range over its limit, burndown
    sums equal to the period item); `SettingsService` (default Monday, rebuild only when
    changed); routers and user isolation (a second user's budgets, categories, and tags are
    never listed, accepted, or counted).
  - SC-002 invariant: after every create, save, update, merge, delete, `fileWaiting`,
    budget edit, and week-start change in the service tests, each budget's period item
    equals the sum of its matching transactions.
  - SC-001 is measured on the deployed app with `api/scripts/generate-budget-load.ts`, which
    records 5,000 transactions in the current period and 20 budgets of mixed periods for a
    test user (quickstart); SC-004 and SC-005 are timed there too.
- **Rationale**: Constitution IV; spec success criteria.
- **Alternatives considered**: Timing SC-001 in unit tests (rejected: mocked DynamoDB says
  nothing about the deployed latency).
