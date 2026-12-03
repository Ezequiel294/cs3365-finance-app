# Contract: `/api/*` changes for Multi-Currency and FX

Extends the API contracts of features 001 to 004 ([001](../../001-accounts-and-transaction-ingestion/contracts/api.md),
[003](../../003-budgets-and-limits/contracts/api.md),
[004](../../004-dashboard-and-insights/contracts/api.md)): same authentication (Cognito ID
token as bearer, `401` from API Gateway's JWT authorizer) and the same error shape
`{code, message, fields?}`. Request and response types are the Zod schemas and types in
`shared/`.

Routes marked **Δ** differ from the class diagram's routes table (§3a) and are updated there
in this pull request.

## Types

```text
Currency        = "CRC" | "USD"
FxRate          = {rateText: string, rateDate: "yyyy-mm-dd", source: "BCCR buy rate", obtainedAt: string}
UserSettings    = {weekStart: WeekStart, combinedCurrency: Currency}
SettingsView    = UserSettings & {currencies: Currency[]}
SettingsChanges = {weekStart?: WeekStart, combinedCurrency?: Currency}   // at least one field
```

## Exchange rate (05-S02)

| Route | Query | Success | Errors |
|---|---|---|---|
| `GET /api/fx/rate` **Δ** (new) | none | `200 {rate: FxRate \| null}`: the latest rate the product holds after the check of research R2; `null` when it has never obtained one | None from the BCCR: a timeout, error, or bad answer from it still returns `200` with the stored rate or `null` |

Authenticated like every route, though the answer holds no user data. Whether the rate is
fresh, aged, or too old is decided by the page from `rateDate` (research R5).

## Settings (05-S02, extends 003)

| Route | Body | Success | Errors |
|---|---|---|---|
| `GET /api/settings` **Δ** | — | `200 SettingsView`: `combinedCurrency` is `CRC` when never saved; `currencies` as in data-model.md | — |
| `PUT /api/settings` **Δ** | `SettingsChanges` (was `{weekStart}` only) | `200 SettingsView` after merging the fields sent | `400 fields.weekStart`, `fields.combinedCurrency`, or an empty body |

## Unchanged routes that now update the currency counts

`POST /api/transactions`, `DELETE /api/transactions/{id}`, `POST /api/review/duplicates/merge`,
statement imports, and `POST /ingest/gmail` keep their contracts; each write that records,
deletes, or merges away a transaction also moves its `CURRENCY#<currency>` count (research
R7). No route converts or stores a converted amount.

## Pages

| Page | Change | Reads |
|---|---|---|
| `/transactions` | Under the summary line, when the month has figures in both currencies: the combined estimate, or the "too old" or "couldn't be loaded" line (research R9) | As before; then, only with both currencies, `GET /api/settings` and `GET /api/fx/rate` in parallel, the rate with a 2-second limit |
| `/settings` | Preferences gains "Combined figures in" (Colones, Dollars) and the rate line, shown only when `SettingsView.currencies` holds both | `GET /api/settings`; then, only when the field is shown, `GET /api/fx/rate` with the same 2-second limit; past it, the rate line reads "The BCCR rate couldn't be loaded." |
