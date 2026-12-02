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
  `endDate ≥ startDate`), `categoryIds` and `tagIds` (each may be empty), `createdAt`, and
  `version`. The design's `limitCents` becomes `limitMinor`, and `currency` is added.
  `BudgetChanges` has no `currency`: the field is fixed at creation (Clarification 1). Name
  uniqueness and the cap of 20 are checked in `BudgetService` against `listBudgets`, which
  is one query of at most 20 items. A budget holds no totals of its own: its spending is
  read from the daily spending slices (R3).
- **Rationale**: Spec FR-001, FR-006, FR-010, Clarifications 1, 4, 5;
  `requirements-changes.md` ("Budget currency"). A per-currency limit uses the same
  `…Minor` naming as 002's rollups (002-R1), since a colones limit is not in cents.
- **Alternatives considered**: Unique-name marker items and a budget counter item to make the
  name and cap checks atomic (rejected: as 002-R9, one user creating two budgets at the same
  instant is not worth an item per name; the cap bounds the Budgets page's work, R6, and one
  extra budget from a race changes nothing that breaks). Allowing the currency to change
  (rejected by Clarification 1).

## R2. Matching spending to a budget

- **Decision**: `BudgetMatcher.matches(slice, budget)` is true when
  `slice.currency === budget.currency`, `budget.categoryIds` is empty or contains
  `slice.categoryId`, and `budget.tagIds` is empty or shares at least one id with
  `slice.tagIds`; the period test is a date range (R5) applied to the slices that are read.
  A slice (R3) holds only spending (`expense` and `refund` flows), so income, transfers,
  card payments, and investments never reach the matcher. A transaction counts at most once
  per budget whatever the number of shared tags, because it is in exactly one slice.
- **Rationale**: Spec FR-002, FR-003, FR-010, US1 scenarios 5, 6, 8, 13; class diagram §7.
  Uncategorized spending matches a budget with no categories (scenario 6) because the
  category test is skipped when the list is empty.
- **Alternatives considered**: Converting other-currency spending (rejected by
  `requirements-changes.md`, "Budget currency", and constitution VI).

## R3. Daily spending slices instead of per-budget totals

- **Decision**: The rollup this feature adds is not per budget. Each transaction that
  counts as spending adds to one **spending slice**, an `Aggregates` item
  `SK = SLICE#<localDate>#<currency>#<categoryId or ->#<tagsetKey>`, holding `localDate`,
  `currency`, `categoryId` (absent when uncategorized), `tagIds` (sorted), `spentMinor`, and
  `count`. `tagsetKey` is a 16-character base64url SHA-256 of the sorted tag ids (`-` for
  none), so the key stays short with 20 tags. `RollupPlanner.plan(old, new)` adds the slice
  delta to 002's category and tag deltas: `expense` adds `amountMinor`, `refund` subtracts
  it, `count` moves by 1, and the old version's slice is subtracted; deltas are netted per
  key (002-R1), so an edit that leaves the slice unchanged writes nothing for it. Every
  write path carries it: create, save (statement rows and alerts), update (category, tags,
  type), merge, delete, and `fileWaiting` (002-R6), whose chunk filling counts slice keys.
  The write does not depend on any budget: no budget is read in the save path.
- **Backfill**: transactions recorded before this feature was deployed have no slice.
  `api/scripts/backfill-slices.ts` scans `Transactions` once after the first 003 deployment,
  groups the spending transactions into slices, and puts each slice with its computed totals
  (a put, not an `ADD`, so running it again gives the same items). It is run from the
  quickstart before anyone records transactions on the new deployment, because a
  transaction written while it runs could be overwritten by its put. With `--user <sub>` it
  reads and writes one user's partition only (a query on `USER#<sub>` instead of the scan),
  so a check on a deployment that already holds other people's data touches none of it.
- **Write size**: one slice key per side. A single-transaction write is at most the `TXN#`
  item, its claims (2), two `CAT` items, 40 `TAG` items, and 2 slices: 47 items. A merge
  whose sides fall in different months (up to 3 days apart, 001 FR-028) is at most 2 `TXN#`,
  3 `CAT`, 60 `TAG` (the kept side's month holds its old and merged tags, the dropped side's
  month its 20), and 3 slices: 68 items, under DynamoDB's 100 whatever the number of budgets.
- **Rationale**: Spec FR-004, FR-005, FR-021, SC-001, SC-002, SC-004; the design's rollup
  engine (context model: "keeps totals … in the same write as each transaction, so
  dashboards and budgets read stored numbers"). The design's per-budget items
  (`BUDGET#<id>#P#<periodStart>` and `#D#<date>`) depend on each budget's definition, so
  every transaction write had to read the budgets, add up to 20 budget keys (a merge across a
  month boundary reached 105 items), and every new or changed budget, and every change of the
  week-start day, needed a recount that a transaction saved at the same moment could slip
  past. Slices depend only on the transaction, so a budget's spending is right the moment it
  is created or changed, with nothing to recount (R4). Constitution VI: per-currency, integer
  minor units.
- **Alternatives considered**: The design's per-budget period and day items (rejected for
  the reasons above; closing the recount race needed either a condition on every budget in
  every transaction write, 20 more items, or a per-user counter that every write updates,
  which would serialize statement imports). Summing the period's transactions on every read
  (rejected: a slice holds every transaction of one day, currency, category, and tag set,
  so a page reads far fewer and smaller items, and the architecture fixes the rollup
  engine).

## R4. A new or changed budget needs no counting

- **Decision**: Creating a budget puts its `BUDGET#` item (condition
  `attribute_not_exists`); editing it updates the item with a version condition. Neither
  writes any total: the next read of the Budgets page sums the slices that match the budget
  as it now is (R6), so a new budget shows the spending already recorded in its period
  (US1 scenario 4) and a changed period or filter applies at once (US1 scenario 10, US3
  scenario 2). The design's `backfill`, its 12 periods of history, and `rebuildWeekly` are
  not built.
- **Rationale**: Spec FR-005, FR-021, SC-004 (2 seconds: one conditional put, then the page's
  read); spec Assumptions ("Only the current period of each budget is shown"). Constitution
  V: nothing is kept for history no story shows.
- **Alternatives considered**: The design's backfill on create and edit (rejected with
  per-budget totals, R3).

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
  budget is `upcoming` when today is before `startDate` (elapsed 0), `running`, or `ended`
  when today is after `endDate` (elapsed = `daysInPeriod`; its figures are final because
  they are the sum of its whole range).
- **Rationale**: Spec FR-017 to FR-023, US3 scenarios 4, 6, 7, 8;
  `requirements-changes.md` ("Budget periods", "Weekly periods"). The week-start setting
  defaults to Monday (1-pager assumption; class diagram §6 `SettingsService` defaults).
- **Alternatives considered**: Weeks counted from each budget's start date, as the 1-pager
  says (rejected: `requirements-changes.md`, "Weekly periods"). A time zone setting
  (rejected: spec Assumptions; 001 dates every transaction in Costa Rica time).

## R6. Progress figures

- **Decision**: `BudgetAnalyticsService.progress(userId, today)` lists the budgets and
  computes each one's current period (R5). It then queries the slices of the date ranges
  those periods cover (`SLICE#<from>` to `SLICE#<to>#~`, overlapping ranges merged, one query
  each, paginated) and, for each budget, sums `spentMinor` over the slices in its period that
  `BudgetMatcher` accepts. It returns `BudgetProgress {budget, state (running | upcoming |
  ended), periodStart, periodEnd, daysLeft, spentMinor, limitMinor, remainingMinor = limit −
  spent, overByMinor = max(0, spent − limit), percent, expectedMinor, pace, paceByMinor}`:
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
  A period's spending includes transactions dated later than today but inside the period,
  since it is the sum of the period's matching spending (FR-004).
- **Rationale**: Spec FR-004, FR-008, FR-012 to FR-015, US2 scenarios 1 to 6; class diagram
  §7 (`percent`, `expectedCents`, `daysLeft`) and §2d (pace wording). With 5,000
  transactions in the period there are at most 5,000 slices of about 150 bytes, one query
  page, which keeps the page within SC-001.
- **Alternatives considered**: Storing `percent` (rejected: derived, and it would need
  rewriting when the limit changes).

## R7. The details view

- **Decision**: `BudgetAnalyticsService.burndown(userId, budgetId, today)` queries the slices
  of the budget's current period, keeps the matches, sums `spentMinor` per date, and returns
  `BurndownSeries {dates (every date of the period), cumulativeSpentMinor (one value per date
  up to today), paceMinor (one per date, limit × day ÷ daysInPeriod), limitMinor}`. Its last
  cumulative value equals the card's `spentMinor` unless spending is dated after today,
  which appears on its own date when that date comes.
- **Rationale**: Spec FR-016, US2 scenario 5. Slices are already per day, so the design's
  `BUDGET#<id>#D#<date>` items are not needed.
- **Alternatives considered**: The design's per-day budget items (rejected with per-budget
  totals, R3).

## R8. Routes and the delete

- **Decision**: The design's routes, plus one: `POST /api/budgets`, `PATCH
  /api/budgets/{id}`, **`DELETE /api/budgets/{id}?version=n`** (03-S15, backlog "Design to
  add"), `GET /api/analytics/budgets`, `GET /api/analytics/budgets/{id}?view=burndown`, `GET
  /api/settings`, `PUT /api/settings`. `BudgetService.delete(userId, id, version)` deletes the
  `BUDGET#` item with a version condition (`409` when it changed, `404` when it is gone).
  A budget owns no other item, so nothing else is deleted, and no transaction, category,
  tag, slice, or other budget changes (FR-025). `PATCH` carries the version as 001's account
  edit does; on a failed condition it returns `409` (no automatic retry: unlike a transaction
  edit, a budget edit is the user's own form over values they read, 03-S10 sequence "409,
  reload the budget").
- **Rationale**: Spec FR-006, FR-024 to FR-026, US4; 001's `DELETE
  /api/transactions/{id}?version=n` for the shape.
- **Alternatives considered**: None needed once a budget holds no totals (R3).

## R9. The week-start setting

- **Decision**: `GET /api/settings` returns the `PROFILE` item or the default `{weekStart:
  "MONDAY"}`; `PUT /api/settings` takes `SettingsChanges {weekStart}` (a day name `MONDAY` to
  `SUNDAY`) and calls `SettingsService.update`, which puts `PROFILE`. Nothing is rebuilt:
  weekly periods are computed from `weekStart` when the Budgets page is read (R5, R6), so
  every weekly budget follows the new day at once (US3 scenario 5). The design's `timeZone`
  is neither accepted nor stored (spec Assumptions), and `baseCurrency` stays out of the item
  until feature 05 needs it. The Settings page gains the Preferences section with the single
  field "Week starts on".
- **Rationale**: Spec FR-020, US3 scenario 5; the 03-S10 settings sequence; 002 left the
  Preferences section and the settings routes to this feature (002-R10).
- **Alternatives considered**: The design's `BudgetService.rebuildWeekly` (rejected: there are
  no per-budget totals to rebuild, R3).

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
    whole-dollar labels become whole units of the currency, with the cents shown only when an
    amount has them, so "$286.50 of $300" never rounds a figure the user can check).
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
  | Period, weekly | "Weekly · ends {day} · {n} days left" (FR-015: every budget states its days left) |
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
    tag rules, empty lists, two shared tags counting once, currency); `RollupPlanner` slice
    deltas (each flow, `excluded` and income writing no slice, refunds negative, netting: an
    edit that keeps the slice writes none, a tag change moves the amount between slices);
    the worst-case merge (20 tags on each side, the sides in different months) plans at most
    68 items; `BudgetService` (create, edit, name taken, 21st refused, currency not accepted
    in `BudgetChanges`, version conflict, delete touches only the budget);
    `BudgetAnalyticsService` (percent 151 for ₡68,000 of ₡45,000, below zero, 0% and 100%,
    `overByMinor`, pace on/ahead/under at the 5% boundary with US2 scenario 4's $160 and
    $170, ordering and header counts with an ended range over its limit, burndown sums equal
    to the card); `SettingsService` (default Monday; a new week start changes the next
    progress read); routers and user isolation (a second user's budgets, categories, tags,
    and slices are never listed, accepted, or counted).
  - SC-002 invariant: after every create, save, update, merge, delete, and `fileWaiting` in
    the service tests, and after every budget edit and week-start change, each budget's
    spending from the slices equals the sum of its matching transactions.
  - SC-001 is measured on the deployed app with `api/scripts/generate-budget-load.ts`, which
    records 5,000 transactions in the current period and 20 budgets of mixed periods for a
    test user (quickstart); SC-004 and SC-005 are timed there too.
- **Rationale**: Constitution IV; spec success criteria.
- **Alternatives considered**: Timing SC-001 in unit tests (rejected: mocked DynamoDB says
  nothing about the deployed latency).
