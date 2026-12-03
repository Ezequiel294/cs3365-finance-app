# Contract: `/api/*` changes for Dashboard and Insights

Extends the API contracts of [001](../../001-accounts-and-transaction-ingestion/contracts/api.md),
[002](../../002-categorization-and-rules/contracts/api.md), and
[003](../../003-budgets-and-limits/contracts/api.md): same authentication (Cognito ID token
as bearer, `401` from API Gateway's JWT authorizer) and the same error shape
`{code, message, fields?}`. The pages read through `AnalyticsLoader` (class diagram §2a), a
server-side loader that calls these routes with the signed-in user's token; this feature
has no Server Action, since nothing is written. Request and response types are the Zod
schemas and types in `shared/`.

Routes marked **Δ** differ from the class diagram's routes table (§3a) and are updated there
in this pull request.

## Types

```text
Currency          = "CRC" | "USD"
MonthTotal        = {month: "yyyy-mm", currency, incomeMinor, expenseMinor, count}
SpendingSummary   = {months: MonthTotal[], firstMonth: "yyyy-mm" | null, accountCurrencies: Currency[],
                     latestEarlierMonth: "yyyy-mm" | null}
CategoryShare     = {categoryId: string | null, name, expenseMinor, shareBps?}
CategoryBreakdown = {month, currency, spentMinor, rows: CategoryShare[]}
TagTotal          = {tagId, name, expenseMinor, limitMinor?, budgetName?}
TagBreakdown      = {month, currency, rows: TagTotal[], untaggedMinor}
```

## Spending (04-S01a, 04-S01, 04-S03, 04-S06)

One route with two shapes, as in the 04 sequences.

| Route | Query | Success | Errors |
|---|---|---|---|
| `GET /api/analytics/spending` | `from=yyyy-mm&to=yyyy-mm` (at most 12 months, `from ≤ to`) **Δ** (no `period`; both currencies returned) | `200 SpendingSummary`: one `MonthTotal` per month in the range and per currency, zero-filled, oldest first (research R1, R5) | `400 fields.from` / `fields.to` (format, order, more than 12 months) |
| `GET /api/analytics/spending` | `month=yyyy-mm&currency=CRC\|USD&groupBy=category` **Δ** (adds `currency`) | `200 CategoryBreakdown`, rows unordered; the uncategorized row has `categoryId: null` (research R2, R4) | `400 fields.month`, `fields.currency`, `fields.groupBy` |
| `GET /api/analytics/spending` | `month=yyyy-mm&currency=CRC\|USD&groupBy=tag` **Δ** (adds `currency`) | `200 TagBreakdown`, rows unordered; `limitMinor` and `budgetName` only under the rule of research R6 | as above |

A query that mixes the two shapes, or has neither, is `400`. Every read is scoped to the
token's user (constitution VII).

## Unchanged routes this feature reads

| Route | Used for |
|---|---|
| `GET /api/analytics/budgets` (003) | The dashboard's Budgets section (research R7) |
| The review count the app shell loads (002) | The To review tile and the "Review {n} transactions" link |

## Unchanged routes that now update the month totals

`POST /api/transactions`, `PATCH /api/transactions/{id}`, `DELETE /api/transactions/{id}`,
`POST /api/review/duplicates/merge`, `PUT /api/rules/{merchantKey}`, statement imports, and
`POST /ingest/gmail` keep their contracts; each of their writes also moves the
transaction's `TOTAL` and `UNTAGGED` month items (research R1, R2).

## Pages

| Page | Search parameters | Reads |
|---|---|---|
| `/dashboard` **Δ** (replaces the `/` redirect to `/transactions`) | `month`, `currency`, `groupBy` (`category` by default); invalid values ignored, `month` clamped to `firstMonth` … the current month | Spending summary for the 12 months ending with the current month (and, for an older `month`, the 6 months ending with it), the breakdown of `groupBy`, budgets progress |
| `/cashflow` | `currency` | Spending summary (the 12 months ending with the current month) |
