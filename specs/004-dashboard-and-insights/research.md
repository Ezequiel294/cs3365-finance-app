# Research: Dashboard and Insights

**Feature**: `specs/004-dashboard-and-insights/spec.md` | **Date**: 2026-12-02

Every unknown in the plan's Technical Context is resolved here. The design sources are
`docs/diagrams/sequences/04-dashboard-and-insights.md`, `docs/diagrams/class-diagram.md`
(§2a `AnalyticsLoader`, §2b rules every page follows, §2c charts, §2d Dashboard and Money in
and out, §8 Module 04), and the decisions of features 001 to 003 this feature builds on
(001-R2, 002-R1, 003-R3, 003-R6, 003-R11).

## R1. Month totals: the `TOTAL` rollup 002 left for this feature

- **Decision**: `RollupPlanner` gains one item per month and currency,
  `SK = MONTH#<yyyy-mm>#TOTAL#<currency>`, holding `incomeMinor`, `expenseMinor`, and
  `count`, with the same rule as 002's category and tag items (002-R1): `expense` adds
  `amountMinor` to `expenseMinor`, `refund` subtracts it, `income` adds it to `incomeMinor`,
  `excluded` writes nothing, and `count` moves by 1 for every counted transaction. Unlike
  the `CAT` item, it is written whatever the transaction's category, so it holds every
  counted transaction of the month. It is netted per key with the other deltas, in the same
  `TransactWriteItems` as the transaction. The design's `DAY#<date>#TOTAL` item is not
  written: no view in this feature reads a day.
- **Rationale**: Spec FR-004, FR-005, FR-018 to FR-022, SC-001, SC-003. 002-R1 left
  "the `DAY#…#TOTAL` and `MONTH#…#TOTAL` items … feature 03 and 04 add them". Twelve months
  in two currencies are 24 keys in one `BatchGetItem`, which also gives the opening month,
  the currency switch, and the other-currency notice (R5). Constitution VI: per currency,
  integer minor units, nothing converted.
- **Alternatives considered**: Summing the month's spending slices (003-R3) (rejected:
  slices hold only `expense` and `refund`, so income would still need an item, and twelve
  months of slices can be tens of thousands of items). The design's USD `expenseCents` and
  `incomeCents` (rejected: constitution VI and `requirements-changes.md`, Currency).

## R2. Uncategorized and untagged spending

- **Decision**:
  - **Uncategorized** is derived, not stored: the month's `TOTAL.expenseMinor` minus the sum
    of its `CAT` items' `expenseMinor` in the same currency. A transaction with no category
    writes no `CAT` item (002-R1), and both items are written in the same write, so the
    difference is exactly the uncategorized spending.
  - **Untagged** spending needs its own item, because tag totals overlap and nothing can be
    subtracted from them: `SK = MONTH#<yyyy-mm>#UNTAGGED#<currency>` with `expenseMinor`
    and `count`, written for `expense` and `refund` transactions that have no tag, with the
    same netting. A tag change from none to one moves the amount out of it, and back.
- **Rationale**: Spec FR-009 and FR-014 (the "{amount} of {month}'s spending has no tag."
  line, Clarification 3). 002-R1 already rejected a stored "Uncategorized" rollup because it
  is not a category (002 FR-005) and left the derivation to this feature.
- **Alternatives considered**: Read the month's spending slices and sum those with tag set
  `-` (rejected: a read of every slice in the month on each tag view, up to one per
  transaction, to produce one number the write already knows). An `UNTAGGED` item that
  also counts income (rejected: the line is about spending only).

## R3. Backfill and write size

- **Decision**: `api/scripts/backfill-month-totals.ts` scans `Transactions` once after the
  first 004 deployment, groups the counted transactions by month and currency, and puts
  each `TOTAL` and `UNTAGGED` item with its computed values (a put, not an `ADD`, so a
  second run gives the same items). As with 003's slice backfill, it runs from the
  quickstart before anyone records a transaction on the new deployment, and `--user <sub>`
  limits it to one partition (a query, no scan). Write size, on top
  of 003-R3's: a single-transaction write adds at most 2 `TOTAL` and 2 `UNTAGGED` keys (51
  items); a merge whose sides fall in different months adds at most 3 of each (74 items),
  under DynamoDB's 100.
- **Rationale**: Transactions recorded by features 001 to 003 have no `TOTAL` or
  `UNTAGGED` item. Spec SC-003 needs every figure to equal its transactions from the first
  read.
- **Alternatives considered**: Compute missing months on read (rejected: every read would
  have to know which months predate the deployment).

## R4. The category breakdown

- **Decision**: `SpendingAnalyticsService.byCategory(userId, month, currency)` queries
  `begins_with MONTH#<month>#CAT#`, keeps the items of the currency, reads the `TOTAL`
  item, names each category from `Reference` (built-in and the user's), and returns
  `{spentMinor, rows}` with one row per category whose `expenseMinor` is not zero, plus the
  derived uncategorized row (`categoryId: null`) when it is not zero. `shareBps` is
  `expenseMinor × 10,000 ÷ spentMinor`, rounded half away from zero (003-R6's rounding), and
  absent when `spentMinor ≤ 0`. Shown as a whole percent.
  The page orders and folds the rows with a pure function, `app/lib/breakdown.ts`:
  1. **Ranked**: rows with `expenseMinor > 0` other than `other` and uncategorized, largest
     first, ties by name (`es` collation). The first six are rows; the rest are summed in one
     line "{n} smaller categories · {amount}" that opens them in a `Disclosure`.
  2. **Below zero**: rows with `expenseMinor < 0`, with their amount and no bar (spec
     Assumptions).
  3. **Muted, last**: "Other", then "Uncategorized".
  The **headline** names the first ranked row: "{category} took {share}% of {month}". With
  no ranked row and `spentMinor > 0`: "No category stands out in {month}: everything is in
  Other or not filed yet." With `spentMinor ≤ 0`: "Nothing spent in {month}." and no rows.
  When an uncategorized row exists, the second line reads "{share}% of {month} is not filed
  yet. Review {n} transactions", where `n` is the review count the shell already loads
  (002).
- **Rationale**: Spec US2, FR-008 to FR-012; the 04-S01 sequence ("sort by share, keep
  Uncategorized as its own row", six rows and a tail); §2c `BarList` ("Only `maxRows` (6)
  are shown; the rest are summed in one line … that opens them in a `Disclosure`"). The rows,
  tail, and below-zero rows add up to `spentMinor` (FR-012).
- **Alternatives considered**: Ranking in the API (rejected: the six-row fold and the
  headline are presentation, and a pure function in `app/lib` is tested without the API).

## R5. Opening month, currency, and the switch

- **Decision**: `GET /api/analytics/spending?from=&to=` returns, for every month in the
  range and both currencies, `{month, currency, incomeMinor, expenseMinor, count}` (months
  without an item are zeros, as §8 says), plus `firstMonth` (the month of the user's
  earliest transaction: one query of `Transactions` with `begins_with TXN#`, ascending,
  `Limit 1`, so a transfer counts as a transaction), `accountCurrencies` (the currencies
  of the user's accounts), and `latestEarlierMonth`: only when no month of the range has
  `count > 0` in either currency, the latest month before `from` whose `TOTAL` item has
  `count > 0` (a descending query of `MONTH#` keys below `MONTH#<from>`, paginated until the
  first such item; `null` when there is none). The page then decides, in the pure function
  `app/lib/dashboard-view.ts`:
  - **Currency**: the `currency` in the URL when valid; otherwise the only currency with
    `count > 0` in the twelve months (or, when they have none, in `latestEarlierMonth`), when
    only one has; otherwise the currency all
    `accountCurrencies` share; otherwise `CRC` (Clarification 1). The switch "Colones |
    Dollars" (the `Tabs` of 001, as links) is shown only when both currencies have
    `count > 0` in the twelve months (FR-028a). Nothing is remembered between visits.
  - **Month**: the `month` in the URL, clamped to `firstMonth` … current month
    (Clarification 2); otherwise the current month if its row in that currency has
    `count > 0`, otherwise the latest month of the twelve that has, otherwise
    `latestEarlierMonth` (FR-002, rule 5 of §2b).
    The twelve months loaded always end with the current month, so the currency, the
    switch, and the opening month are decided over "the last twelve months" of FR-028a
    whatever month is shown. When the chosen month is older than those twelve, a second
    totals call reads the six months ending with it, for its tiles, its other-currency
    notice, and "Last 6 months".
  - **Other-currency notice**: shown when the month's row in the other currency has
    `count > 0`: "You also have {dollar | colones} transactions in {month}." (FR-028b).
  - **Empty**: no row of the twelve months in either currency has `count > 0` and
    `latestEarlierMonth` is `null`, that is, the user has no spending and no income in any
    month → the whole-page "Nothing to show yet" with no month picker (FR-007). A user whose
    only transactions are transfers or card payments sees it although `firstMonth` is set
    (spec Edge Cases).
  `month`, `currency`, and `groupBy` are search parameters, so the view can be reopened and
  bookmarked (US1 scenario 3). Invalid values are ignored.
- **Spec gap found**: the currency rule of FR-028a ("the currency all the user's accounts
  share, or colones") and US1 scenario 12 ("every transaction of the user is in one
  currency … every figure is in that currency") disagreed for a user whose accounts are in
  colones and whose only transactions are in dollars. The decision follows scenario 12
  (the currency with data first), because the other reading opens on an empty page while a
  full one exists; FR-028a was revised to the same order.
- **Rationale**: Spec FR-002, FR-003, FR-007, FR-028 to FR-028b, Clarifications 1 and 2;
  the 04-S01a sequence (one totals call drives the tiles, the six-month chart, and the
  month). `count`, not the amounts, decides "has data", because a month's refunds can net
  its spending to zero.
- **Alternatives considered**: `firstMonth` from the earliest `TOTAL` item (rejected: a
  month with only transfers writes none, and Clarification 2 says "any transaction"). A
  cookie for the chosen currency (rejected: Clarification 1, not remembered).

## R6. The tag breakdown and its limits

- **Decision**: `SpendingAnalyticsService.byTag(userId, month, currency)` queries
  `begins_with MONTH#<month>#TAG#`, keeps the currency, names the tags, reads the
  `UNTAGGED` item, and lists the user's budgets. A tag row carries `limitMinor` and
  `budgetName` only when exactly one budget has `period = MONTHLY`, the same `currency`,
  no `categoryIds`, and `tagIds` equal to that tag alone (FR-015, `requirements-changes.md`
  "Tag limits on the dashboard"). The page ranks tags with `expenseMinor > 0` by amount
  (ties by name), shows six rows, then "{n} more tags" with no amount opening the rest in a
  `Disclosure` (Clarification 4), then tags below zero with no bar. Below the overlap note:
  "{amount} of {month}'s spending has no tag." when `UNTAGGED.expenseMinor ≠ 0`. A row with
  a limit prints "Limit {amount}" under its label and draws the `BarList` marker; the bar's
  scale maximum includes the marker (§2c).
- **Rationale**: Spec US3 scenarios 1 to 4, FR-013 to FR-015; the 04-S03 sequence. Budgets
  are read from `Reference` (≤ 20 items, 003), so the rule costs one query.
- **Alternatives considered**: The design's "marker at the limit of each tag that has a
  budget" (rejected: `requirements-changes.md`, Tag limits on the dashboard). Tag shares
  (rejected: FR-014, tags overlap).

## R7. The dashboard's Budgets section

- **Decision**: The page calls 003's `GET /api/analytics/budgets` and keeps budgets with
  `state = running` in the currency shown, ordered by `percent` (highest first, ties by
  name), first four, each as a `Meter` with 003's figures ("{spent} of {limit} · {n}% ·
  {left} left" or "… · {over} over") and a link to `/budgets?open=<id>`. Caption: "Each
  budget shows its current period." With no budgets at all: the empty state of §2d; with
  budgets only in the other currency: "No budgets in {colones | dollars}" and "All
  budgets".
- **Rationale**: Spec US3 scenarios 5 to 7, FR-016, FR-017; §2d ("the four budgets with the
  highest `percent`"); 003 R6 for the figures. No new route.
- **Alternatives considered**: Progress for the dashboard's month (rejected: 003 shows only
  current periods, spec Assumptions).

## R8. Money in and out, and "Last 6 months"

- **Decision**: `/cashflow` reads the same totals route for the twelve months ending with
  the current month and the same currency rule (R5). The months shown run from the first
  month of the twelve with `count > 0` in that currency to the current month; months after
  it without data are zeros. Tiles: Money in, Spent, Left over over those months, caption
  "{first} – {last}". `ColumnChart` with money in in slot 1 and spending in slot 2 (§2c), a
  zero value printing "₡0" or "$0" on the baseline, title "Money in and spending by month";
  `DataTable` newest first. With fewer than three months shown, `ChartFrame` prints "Trends
  appear after three months of data. You have {n} so far." and the table instead of the
  chart (`minPoints = 3`). The dashboard's "Last 6 months" uses the six months ending with
  its month, from the twelve rows (or the second call of R5 for an older month), with the
  same rule and the link "See 12 months".
- **Rationale**: Spec US4, FR-018 to FR-023; the 04-S06 sequence; §2c `ColumnChart`.
- **Alternatives considered**: Spending as a line over income columns (rejected: §2c, no
  dual series types; columns in fixed slots).

## R9. Pages, components, and navigation

- **Decision**:
  - **Navigation**: Dashboard becomes the first primary item, and `/` and the brand lead to
    `/dashboard` (001-R2: "until feature 04 adds the dashboard"). "Money in and out" marks
    Dashboard as current (§2b).
  - **Dashboard** (`/dashboard`, server-rendered): `PageHeader` with `Tabs` "Spending" and
    "Money in and out", the `MonthPicker` (001's, which gains `earliestMonth` so stepping
    back stops at `firstMonth`), and the currency switch; four `StatTile`s (Left over with
    a new `Delta`, signed with + or −); "Where the money went" (`ChartFrame` + `BarList`,
    `Tabs` "Category | Tag" as links); "Budgets" (`Meter`s); "Last 6 months" (`ChartFrame`
    + `ColumnChart`); the footnote.
  - **First screen at 360 × 640 px** (FR-006), with the stale-connection banner shown, top
    to bottom: top bar 56 px (brand, "Add", "More"); banner 40 px; title "Dashboard" 32 px;
    `Tabs` 40 px; one row with the `MonthPicker` on the left and the currency switch on the
    right, 40 px; the other-currency notice as one line of small text under that row, 20 px;
    the four `StatTile`s in two rows of two, 72 px each with an 8 px gap, 152 px; the
    "Where the money went" heading, 28 px, and its headline sentence on at most two lines,
    44 px. With 16 px of top padding and five 8 px gaps that is 508 px, and the fixed bottom
    tab bar (56 px) brings it to 564 px, under 640 px. The tiles' values use the tabular
    numerals of §2b and shrink to the small value size before they would wrap or be cut
    off (FR-025).
  - **Money in and out** (`/cashflow`, server-rendered): R8.
  - **New components**: `Delta`, `BarList` (with `BarRow` and its marker), `ColumnChart`
    (with `ColumnSeries`), in `app/ui/` and `app/ui/charts/`, following §2c. Every other
    component exists (001 to 003). No new client component: the month picker, the tabs,
    and the currency switch are links, and the tails open in `Disclosure` (`<details>`).
  - **Rendering**: both pages are rendered on every request. They read the session cookie
    and the user's figures, so they are dynamic, and `AnalyticsLoader`'s calls to the API
    are made with `cache: "no-store"`; nothing on either page is written to the Next.js
    cache that the architecture backs with S3 and DynamoDB, so one user's figures are never
    served to another, and a figure is never older than the page load (spec Assumptions).
  - **States**: each route has `loading.tsx` (the `Skeleton` in the page's shape) and
    `error.tsx` ("Your figures couldn't be loaded." and "Try again").
- **Wording added to class diagram §2d** (the rest of §2d's Dashboard and Money in and out
  wording stays, except the footnote):

  | Where | Text |
  |---|---|
  | Currency switch | "Colones", "Dollars" |
  | Other currency | "You also have dollar transactions in {month}." · "You also have colones transactions in {month}." |
  | Footnote (both pages) | "All amounts in {colones \| dollars}. Transfers between your own accounts and card payments are not counted." (replaces "All amounts in USD. …") |
  | Month with nothing spent | "Nothing spent in {month}." |
  | No headline | "No category stands out in {month}: everything is in Other or not filed yet." |
  | Tag tail | "{n} more tags" |
  | Untagged | "{amount} of {month}'s spending has no tag." |
  | Tag limit | "Limit {amount}" |
  | Budgets caption | "Each budget shows its current period." |
  | Budgets, other currency only | "No budgets in {colones \| dollars}" · link "All budgets" |
  | Error | "Your figures couldn't be loaded." · button "Try again" |

- **Rationale**: Spec US1 to US4, FR-001, FR-006, FR-024 to FR-027a; constitution III
  (server-rendered pages and SVG charts, client components only where the browser is
  needed); §2b rules 1, 4, 5, 7, 8, 10.
- **Alternatives considered**: A client-side currency toggle (rejected: needs JavaScript
  and would not put the currency in the address, FR-003).

## R10. Testing and timing

- **Decision**: Vitest with `aws-sdk-client-mock`, as 001-R16, 002-R11, 003-R12.
  - Unit: `RollupPlanner` `TOTAL` and `UNTAGGED` deltas (each flow; `excluded` writes none;
    income writes `TOTAL` only; a tag added or removed moves `UNTAGGED`; a currency or
    month change moves both; netting); the worst-case merge plans at most 74 items;
    `SpendingAnalyticsService` (uncategorized = total − categories; zero-filled months;
    `firstMonth` from a transfer-only month; the tag limit rule with one, two, a weekly, a
    multi-tag, and an other-currency budget); `breakdown.ts` (six rows and the tail, Other
    and Uncategorized last, below-zero rows, ties, the three headline cases, rows adding up
    to Spent); `dashboard-view.ts` (each currency case, including a user whose accounts are in colones and whose transactions are all in dollars,
    and a chosen month older than the last twelve; opening month;
    clamping; the notice); `cashflow.ts` (months shown, zeros after the first month,
    `minPoints`); `scale.ts` (the bar maximum includes a marker, column positions);
    `backfill-month-totals` (idempotent).
  - SC-003 invariant: after every write in the service tests (record, file, refile, type
    change, merge, delete), each `TOTAL` and `UNTAGGED` item equals the sum of its
    transactions, and the category rows add up to Spent.
  - SC-001 is timed on the deployed app with 003's `generate-budget-load.ts`, which gains a
    `--month <yyyy-mm>` option: with it, the 5,000 purchases are dated across that month
    (spread over its categories, tags, and both currencies) instead of across the budgets'
    current periods, so one dashboard month holds all of them. Without it, the script
    records the same data as in 003. 003 ran 8 workers so that no two writes in flight touch
    the same item; every counted transaction now also adds to its month's `TOTAL` item (and
    untagged spending to its `UNTAGGED` item), one per month and currency, so the script runs
    one worker per currency: with `--month`, two (one in colones, one in dollars, each with its
    own account, categories, and tags); without it, one (all purchases are in colones). SC-002, SC-004, and SC-005 are checked on the deployed app at
    360 × 640 px ([quickstart.md](quickstart.md)).
- **Rationale**: Constitution IV; spec SC-001 to SC-007.
