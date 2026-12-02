# 04 Dashboard and Insights — Sequence Diagrams

Module 04 of the [context model](../context.md). Every view here is read-only and reads
precomputed rollups from `Aggregates` instead of scanning transactions. The views are
rendered by Next.js on the server, which calls `ApiFn` for the data. Amounts are kept per
currency: every page shows one currency at a time, colones or dollars, and never adds one to
the other or converts either (`requirements-changes.md`, "Dashboard currency"). A user with
spending or income in both currencies in the last twelve months gets a switch "Colones |
Dollars"; a user with one currency never sees it.

Each view is a chart only where a chart answers the story's question, and every chart is
server-rendered SVG with its numbers also available as a table
([class diagram section 2c](../class-diagram.md#2c-charts)). The layout and wording of the
two pages are in [section 2d](../class-diagram.md#2d-pages).

---

### 04-S01a — Open the dashboard

**Story (supporting 04-S01, 04-S03, 04-S06, and 03-S11):** As Daniela, I want to open one
page and see what I spent, where it went, and how my budgets stand so that I can come away
with the answer without operating anything.

The dashboard shows several stories on one screen. This diagram fixes how they share it:
which calls the page makes, which month and currency it opens on, and the order of its
sections.

```mermaid
sequenceDiagram
    autonumber
    actor U as Daniela
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant SA as SpendingAnalyticsService
    participant BA as BudgetAnalyticsService
    participant Agg as Aggregates
    participant Txn as Transactions
    participant Ref as Reference

    U->>UI: Open Dashboard (no month or currency in the URL)
    UI->>Web: Render /dashboard
    Note over UI: Skeleton in the shape of the page while it loads
    Web->>API: GET /api/analytics/spending?from=2026-01&to=2026-12
    API->>SA: summary(userId, 2026-01, 2026-12)
    par Month totals
        SA->>Agg: BatchGet MONTH#yyyy-mm#TOTAL#CRC and #USD (24 keys)
    and First month
        SA->>Txn: Query begins_with TXN# ascending, Limit 1
    and Account currencies
        SA->>Ref: Query begins_with ACCOUNT#
    end
    opt No month of the range has count above 0
        SA->>Agg: Query MONTH# keys below MONTH#2026-01, descending,<br/>until the first TOTAL item with count above 0
    end
    SA-->>Web: SpendingSummary: 24 MonthTotal (zero-filled, both currencies),<br/>firstMonth, accountCurrencies, latestEarlierMonth
    Web->>Web: dashboardView: currency = the URL's, else the only one with data<br/>in the twelve months, else the accounts' shared one, else CRC.<br/>Month = the URL's (clamped to firstMonth and the current month),<br/>else the current month if it has data, else the latest that has
    alt No month has spending or income (transfers alone count as none)
        Web-->>UI: One EmptyState "Nothing to show yet":<br/>"Import a statement", "Connect Gmail", no MonthPicker
    else Data exists (opens on Dec 2026 in colones)
        par Breakdown
            Web->>API: GET /api/analytics/spending?month=2026-12&currency=CRC&groupBy=category
            API->>SA: byCategory(userId, 2026-12, CRC)
            SA-->>Web: CategoryBreakdown, rows unordered
        and Budgets
            Web->>API: GET /api/analytics/budgets
            API->>BA: progress(userId, today)
            BA-->>Web: BudgetProgress rows, kept in the currency shown by the page
        end
        Web-->>UI: DashboardPage, in this order: PageHeader with Tabs, MonthPicker,<br/>and the currency switch (both currencies only), the other-currency notice,<br/>four StatTiles (Spent, Money in, Left over, To review),<br/>SpendingBreakdown (BarList) beside BudgetStrip (Meters),<br/>"Last 6 months" (ColumnChart), and the footnote naming the currency
        UI-->>U: The totals and the headline sentence are readable without scrolling<br/>or operating a control
    end
```

The four tiles, the currency, the switch, the other-currency notice ("You also have dollar
transactions in Dec 2026."), and the six-month chart come from the 24 `MonthTotal` rows
already loaded, and the "To review" tile from the count the app shell loaded, so the page
makes three calls. Changing the month with the `MonthPicker` renders
`/dashboard?month=2026-10&currency=CRC` and repeats the breakdown call for that month. A
month older than the twelve adds one more totals call, for the six months ending with it.
The footnote reads "All amounts in colones. Transfers between your own accounts and card
payments are not counted." (or "in dollars").

---

### 04-S01 — Where last month's money went

**Story:** As Daniela, I want to see where last month's money went so that I can learn
something about my spending without having recorded any of it.

```mermaid
sequenceDiagram
    autonumber
    actor U as Daniela
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant SA as SpendingAnalyticsService
    participant Agg as Aggregates
    participant Ref as Reference

    U->>UI: Dashboard, step back to Oct 2026 with the MonthPicker
    UI->>Web: Render /dashboard?month=2026-10&currency=CRC
    Web->>API: GET /api/analytics/spending?month=2026-10&currency=CRC&groupBy=category
    API->>SA: byCategory(userId, 2026-10, CRC)
    SA->>Agg: Query USER#id begins_with MONTH#2026-10#CAT#, keep the CRC items
    SA->>Agg: Get MONTH#2026-10#TOTAL#CRC
    SA->>Ref: CAT# names (built-in and the user's)
    SA->>SA: uncategorized = TOTAL.expenseMinor minus the sum of the CAT items,<br/>shareBps = expense x 10000 / spent, rounded half away from zero
    SA-->>Web: CategoryBreakdown: spentMinor and the rows, unordered
    Web->>Web: breakdown.ts ranks by share (ties by name), keeps six rows,<br/>sums the rest in "{n} smaller categories", puts rows below zero after them,<br/>then Other and Uncategorized muted, and writes the headline
    alt Nothing spent in the month (spent zero or below)
        Web-->>UI: "Nothing spent in Oct 2026." and no rows
    else Only Other and Uncategorized
        Web-->>UI: "No category stands out in Oct 2026: everything is in Other or not filed yet."
    else Ranked categories
        Web-->>UI: SpendingBreakdown: BarList ranked by share, the six largest rows,<br/>the rest summed in one "smaller categories" line, readable without interaction
    end
    UI-->>U: Headline "Eating out took 34% of Oct 2026" and<br/>"25% of Oct 2026 is not filed yet. Review 4 transactions".<br/>"Other" and "Uncategorized" are muted last rows and never the headline
```

---

### 04-S03 — Breakdown by tag and category

**Story:** As Ezequiel, I want to see spending broken down by tag as well as by category so
that I can find out what my university living actually costs me.

A transaction with two tags counts in both tag totals, so the tag view is ranked bars, never
parts of one whole, and says that tag totals can overlap. Spending without a tag is one line
under that note, not a row. A tag shows a limit only when exactly one monthly budget in the
same currency targets that tag alone (`requirements-changes.md`, "Tag limits on the
dashboard").

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant SA as SpendingAnalyticsService
    participant BA as BudgetAnalyticsService
    participant Agg as Aggregates
    participant Ref as Reference

    U->>UI: Switch "Where the money went" from Category to Tag
    UI->>Web: Render /dashboard?month=2026-10&currency=USD&groupBy=tag
    Web->>API: GET /api/analytics/spending?month=2026-10&currency=USD&groupBy=tag
    API->>SA: byTag(userId, 2026-10, USD)
    SA->>Agg: Query MONTH#2026-10#TAG#, keep the USD items
    SA->>Agg: Get MONTH#2026-10#UNTAGGED#USD
    SA->>Ref: TAG# names, and Query BUDGET#
    SA->>SA: limitMinor and budgetName on a tag only when exactly one budget is<br/>MONTHLY, in USD, with no categories, and on that tag alone
    SA-->>Web: TagBreakdown: rows unordered, untaggedMinor
    Web->>API: GET /api/analytics/budgets
    API->>BA: progress(userId, today)
    BA-->>Web: BudgetProgress rows for the Budgets section
    Web->>Web: breakdown.ts ranks tags by amount (ties by name), keeps six rows,<br/>then "{n} more tags" with no amount, then tags below zero
    Web-->>UI: SpendingBreakdown, tag view: BarList with one bar per tag,<br/>"Limit $300" and a marker on the one row whose rule holds,<br/>the overlap note, and "$40.00 of Oct 2026's spending has no tag."
    UI-->>U: "University $286" with its marker at $300,<br/>and the note that tags can add up to more than the total
```

---

### 04-S06 — Income alongside spending

**Story:** As Andrés, I want to see my income alongside my spending over time so that I can
see how lumpy months actually compare against what I spent in them.

Income and expenses are kept in separate fields of each month's `TOTAL` item, one item per
currency, so both series come from the same items. The page draws the months from the first
one with data in the currency shown to the current one. With fewer than three months of
data it shows the totals and the table and says that trends need three months, instead of
drawing a chart that is mostly empty.

```mermaid
sequenceDiagram
    autonumber
    actor U as Andrés
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant SA as SpendingAnalyticsService
    participant Agg as Aggregates

    U->>UI: Dashboard, tab "Money in and out"
    UI->>Web: Render /cashflow?currency=USD
    Web->>API: GET /api/analytics/spending?from=2025-11&to=2026-10
    API->>SA: summary(userId, 2025-11, 2026-10)
    SA->>Agg: BatchGet MONTH#yyyy-mm#TOTAL#CRC and #USD for 12 months
    SA->>SA: Months with no item become income 0 and expense 0
    SA-->>Web: SpendingSummary: 24 MonthTotal with incomeMinor and expenseMinor
    Web->>Web: cashflow.ts keeps the currency shown, from its first month with data<br/>to the current month, and sums the three totals
    Web-->>UI: CashflowPage: Tabs, the currency switch, three StatTiles (Money in, Spent,<br/>Left over) with the range, a ColumnChart with two labelled series,<br/>the month table newest first, and the footnote
    UI-->>U: A month with no income prints "$0" (or "₡0") on the baseline, not a gap.<br/>Months before the first data are not drawn
```
