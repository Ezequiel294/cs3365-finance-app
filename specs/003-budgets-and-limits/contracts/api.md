# Contract: `/api/*` changes for Budgets and Limits

Extends [001's API contract](../../001-accounts-and-transaction-ingestion/contracts/api.md)
and [002's](../../002-categorization-and-rules/contracts/api.md): same authentication
(Cognito ID token as bearer, `401` from API Gateway's JWT authorizer), same error shape
`{code, message, fields?}`, and Server Actions that return `{ok: true, data}` or
`{ok: false, code, message, fields}`. Request and response types are the Zod schemas and
types in `shared/`.

Routes marked **Δ** differ from, or are added to, the class diagram's routes table in this
pull request.

## Types

```text
Budget          = {id, name, currency: "CRC" | "USD", limitMinor, period, startDate?, endDate?,
                   categoryIds, tagIds, createdAt, version}
BudgetProgress  = {budget, state: "running" | "upcoming" | "ended", periodStart, periodEnd,
                   daysLeft, spentMinor, limitMinor, remainingMinor, overByMinor, percent,
                   expectedMinor, pace: "on" | "ahead" | "under", paceByMinor}
BurndownSeries  = {dates, cumulativeSpentMinor, paceMinor, limitMinor}
UserSettings    = {weekStart: "MONDAY" | … | "SUNDAY"}
```

## Budgets (03-S02, 03-S10, 03-S15)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `POST /api/budgets` | `NewBudget {name, currency, limitMinor, period, startDate?, endDate?, categoryIds, tagIds}` **Δ** (adds `currency`) | `201 Budget`; the next progress read already includes the spending recorded in its period | `400 fields.*` (name length, limit ≤ 0, dates missing or end before start, more than 20 tags, unknown or another user's category or tag); `409 fields.name` "You already have a budget called {name}."; `409` "You can have up to 20 budgets. Delete one you no longer keep to add another." |
| `PATCH /api/budgets/{id}` | `BudgetChanges {name?, limitMinor?, period?, startDate?, endDate?, categoryIds?, tagIds?, version}` **Δ** (no `currency`) | `200 Budget`; the next progress read applies the new period, dates, categories, or tags | `400` as above, and `400 fields.currency` "A budget's currency can't be changed." when sent; `404`; `409 fields.name` name taken; `409` "This budget changed since you opened it. Reload and try again." |
| `DELETE /api/budgets/{id}?version=n` **Δ** | — | `204` | `404`; `409` "This budget changed since you opened it. Reload and try again." |

## Progress (03-S02, 03-S11)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `GET /api/analytics/budgets` | — | `200 {budgets: BudgetProgress[] (research R6 order), onTrack, over}` **Δ** (adds the header counts and `state`) | |
| `GET /api/analytics/budgets/{id}?view=burndown` | — | `200 BurndownSeries` **Δ** (summed from spending slices, research R7) | `404` |

`GET /api/analytics/spending` (04) is not built.

## Settings (03-S10)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `GET /api/settings` | — | `200 UserSettings` (`{weekStart: "MONDAY"}` when never saved) | |
| `PUT /api/settings` | `SettingsChanges {weekStart}` **Δ** (no `timeZone`) | `200 UserSettings`; every weekly budget follows the new day from the next progress read | `400 fields.weekStart` not a day name |

## Unchanged routes that now update budgets

`POST /api/transactions`, `PATCH /api/transactions/{id}`, `DELETE /api/transactions/{id}`,
`POST /api/review/duplicates/merge`, `PUT /api/rules/{merchantKey}`, statement imports, and
`POST /ingest/gmail` keep their contracts; each of their writes also moves the transaction's
spending slice that budgets read (research R3).
