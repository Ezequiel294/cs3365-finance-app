# Data Model: Dashboard and Insights

**Feature**: `specs/004-dashboard-and-insights/spec.md` | **Date**: 2026-12-02

This feature adds two rollup items to `Aggregates` and reads the records of features 001 to
003 ([001](../001-accounts-and-transaction-ingestion/data-model.md),
[002](../002-categorization-and-rules/data-model.md),
[003](../003-budgets-and-limits/data-model.md)). It changes no `Transactions` or `Reference`
item. Keys are built only by `api/src/repositories/keys.ts`; every item a user owns has
`PK = USER#<userId>`. Money is integer minor units in its own currency (constitution VI).

Differences from `docs/diagrams/class-diagram.md` are marked **Δ** and are applied to the
diagrams in this pull request. Each entity heading gives, in brackets, the class name that
`tasks.md` cites as `Entity.field` where it differs from the heading.

## Enumerations

| Name | Values |
|---|---|
| `Currency` | `CRC`, `USD` (001) |
| `GroupBy` | `category`, `tag` |

001's `Flow` decides every rollup: `expense` and `refund` are spending, `income` is money
in, `excluded` (transfers between own accounts, card payments) is neither.

## Table `Aggregates` (changed)

### Month total [`SpendingRollup`, dimension `TOTAL`] **Δ** — `SK = MONTH#<yyyy-mm>#TOTAL#<currency>`

| Field | Type | Rule |
|---|---|---|
| `month` | `yyyy-mm` | From the transaction's Costa Rica `localDate` (FR-031) |
| `currency` | `Currency` | The transaction's currency; never converted |
| `incomeMinor` | integer | Sum of `income`-flow amounts |
| `expenseMinor` | integer | Sum of `expense`-flow amounts minus `refund`-flow amounts; may be below zero |
| `count` | integer | Number of counted transactions (`expense`, `refund`, `income`) |

Written with `ADD` in the same `TransactWriteItems` as each transaction, whatever its
category (research R1). It is 002's `SpendingRollup` with a third `dimension`, `TOTAL`, and
no id: the key is built by `Keys.month(month, "TOTAL", undefined, currency)`, which leaves
out the id segment, and `incomeMinor` is always written. The design's `MonthTotal` held USD `incomeCents` and
`expenseCents` under `MONTH#<yyyy-mm>#TOTAL`; the key gains the currency.

### Month untagged spending [`SpendingRollup`, dimension `UNTAGGED`] **Δ** — `SK = MONTH#<yyyy-mm>#UNTAGGED#<currency>`

| Field | Type | Rule |
|---|---|---|
| `month`, `currency` | | As above |
| `expenseMinor` | integer | `expense` minus `refund` amounts of transactions with no tag |
| `count` | integer | Number of those transactions |

Written with `ADD` like the month total, for `expense` and `refund` flows with an empty
`tagIds` (research R2). A `SpendingRollup` with `dimension` `UNTAGGED`, no id, and
`incomeMinor` always 0; key by `Keys.month(month, "UNTAGGED", undefined, currency)`. Not in
the design.

Both items are kept when they fall to zero, `RETAIN` like 002's, and written for
transactions recorded before this feature by `backfill-month-totals.ts` (research R3).

### Read, unchanged

| Item | Read for |
|---|---|
| `MONTH#<yyyy-mm>#CAT#<categoryId>#<currency>` (002) | The category breakdown; uncategorized = `TOTAL.expenseMinor − Σ CAT.expenseMinor` |
| `MONTH#<yyyy-mm>#TAG#<tagId>#<currency>` (002) | The tag breakdown |
| `SLICE#…` (003) | Not read here; the Budgets section uses 003's progress route |

### Not stored **Δ**

The design's `DAY#<date>#TOTAL` item (no view reads a day) and an "Uncategorized" `CAT`
item (002-R1; derived).

## Other tables (read only)

| Table, item | Read for |
|---|---|
| `Transactions`, `TXN#<localDate>#<id>` (001) | `firstMonth`: the earliest `TXN#` key, one query with `Limit 1` (research R5) |
| `Reference`, `ACCOUNT#<id>` (001) | `accountCurrencies`, for the default currency |
| `Reference`, `CAT#` (global and the user's), `TAG#` (002) | Row names |
| `Reference`, `BUDGET#<id>` (003) | The tag limit rule (research R6) |

## Derived records (API responses, not stored)

### Month total point [`MonthTotal`] **Δ**

`{month, currency, incomeMinor, expenseMinor, count}`, one per month and currency in the
range; a month with no item is all zeros (§8).

### Spending summary [`SpendingSummary`] **Δ**

`{months: MonthTotal[], firstMonth: yyyy-mm | null, accountCurrencies: Currency[],
latestEarlierMonth: yyyy-mm | null}`: `latestEarlierMonth` is looked up only when no month
of the range has `count > 0`, and is then the latest earlier month whose `TOTAL` item has
(research R5); otherwise `null`.

### Category share [`CategoryShare`] **Δ**

`{categoryId: string | null, name, expenseMinor, shareBps?}`: `null` is uncategorized;
`shareBps` is absent when the month's spending is zero or below. The design's
`expenseCents` and `share` become `expenseMinor` and `shareBps`.

### Category breakdown [`CategoryBreakdown`] **Δ**

`{month, currency, spentMinor, rows: CategoryShare[]}`.

### Tag total [`TagTotal`] **Δ**

`{tagId, name, expenseMinor, limitMinor?, budgetName?}`: `limitMinor` only under the rule of
research R6 (the design's `budgetLimitCents` for any budget on the tag).

### Tag breakdown [`TagBreakdown`] **Δ**

`{month, currency, rows: TagTotal[], untaggedMinor}`.

### Dashboard view [`DashboardView`] (web only)

`{currency, showSwitch, month, earliestMonth, currentMonth, otherCurrencyHasData, empty}`,
computed by `app/lib/dashboard-view.ts` from a `SpendingSummary` and the search parameters
(research R5).

## States

```text
Dashboard page (derived on each request):
  no transaction at all ──────────────────────────▶ "Nothing to show yet"
  chosen month with count 0 in the currency ───────▶ zero tiles, "Nothing spent in {month}."
  month with data ──────────────────────────────────▶ tiles, breakdown, budgets, last 6 months
  fewer than 3 months shown (charts) ──────────────▶ "Trends appear after three months…" + table
```

## Relationships

```text
SpendingRollup(TOTAL) ── sums the counted Transactions of one month × currency
SpendingRollup(UNTAGGED) ── sums the spending Transactions without tags of one month × currency
CategoryShare(uncategorized) = SpendingRollup(TOTAL).expenseMinor − Σ SpendingRollup(CAT).expenseMinor
TagTotal.limitMinor ── the one monthly Budget, same currency, on that tag alone
```
