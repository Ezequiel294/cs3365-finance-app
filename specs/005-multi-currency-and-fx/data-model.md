# Data Model: Multi-Currency and FX

**Feature**: `specs/005-multi-currency-and-fx/spec.md` | **Date**: 2026-12-02

This feature adds one global item and one per-user count item to `Aggregates`, and one field
to the `PROFILE` item in `Reference`. It changes no `Transactions` item: a transaction keeps
its `amountMinor` and `currency` and gains no converted amount or rate (FR-002). It reads the
records of features 001 to 004 ([001](../001-accounts-and-transaction-ingestion/data-model.md),
[002](../002-categorization-and-rules/data-model.md),
[003](../003-budgets-and-limits/data-model.md),
[004](../004-dashboard-and-insights/data-model.md)). Keys are built only by
`api/src/repositories/keys.ts`.

Differences from `docs/diagrams/class-diagram.md` are marked **Δ** and are applied to the
diagrams in this pull request.

## Enumerations

| Name | Values |
|---|---|
| `Currency` | `CRC`, `USD` (001) |

## Table `Aggregates` (changed)

### Latest exchange rate [`FxRate`] **Δ** — `PK = FX#USD-CRC`, `SK = LATEST`

One item shared by every user. It holds no user data: the rate is public, so constitution
VII's scoping of user data does not apply to it (plan, Constitution Check). Replaces the design's per-date `FX#USD-CRC#<date>` items
(research R2).

| Field | Type | Rule |
|---|---|---|
| `rateText` | string | Colones per US dollar, the decimal text the BCCR published (`"510.95"`), kept whole (research R4) |
| `rateDate` | `yyyy-mm-dd` | The date the BCCR gives the rate; on a day with none, the latest earlier date |
| `source` | string | `"BCCR buy rate"` |
| `checkedOn` | `yyyy-mm-dd` | Costa Rica date of the last successful check; when it is today, the BCCR is not called again |
| `obtainedAt` | ISO time | When the rate was obtained |
| `failedAt` | ISO time, optional | Last failed attempt; no new attempt within 10 minutes of it |

Written only by `FxService.latest`: a put on success (skipped if the stored `rateDate` is
newer), an update of `failedAt` on failure.

### Currency count [`CurrencyCount`] **Δ** — `PK = USER#<sub>`, `SK = CURRENCY#<currency>`

| Field | Type | Rule |
|---|---|---|
| `currency` | `Currency` | |
| `count` | integer | Number of the user's transactions in that currency, of every kind (counted or not) |

Written with `ADD` in the same `TransactWriteItems` as the transaction: `+1` on create, `−1`
on delete and on the side a merge removes (research R7). Put once by
`backfill-currency-counts.ts` for transactions recorded before this feature. Read by
`SettingsService.get` with one `BatchGetItem` of both keys.

## Table `Reference` (changed)

### User settings [`UserSettings`] **Δ** — `PK = USER#<sub>`, `SK = PROFILE`

| Field | Type | Rule |
|---|---|---|
| `weekStart` | `WeekStart` | 003; `MONDAY` when absent |
| `combinedCurrency` | `Currency` | **New.** The currency of combined estimates; `CRC` when absent (FR-006). Changes no stored amount, total, or budget, and not the dashboard's currency |

`PUT /api/settings` merges the fields it receives into the item.

## Derived records (never stored)

### Settings view [`SettingsView`]

`UserSettings` plus `currencies: Currency[]`: the union of the user's account currencies and
the currencies whose `CurrencyCount.count > 0`. "Combined figures in" and the rate line are
shown only when it holds both (Clarification 1).

### Combined estimate [`CombinedEstimate`]

Computed by `app/lib/combined-estimate.ts` from the Transactions page's per-currency summary
(`CurrencySummary[]`, 001), the rate, `combinedCurrency`, and today.

| Variant | When | Holds |
|---|---|---|
| none | The summary has one currency, or a currency whose spent and money in are both zero (only transfers or card payments; spec FR-005, Clarifications 2026-12-02) | — |
| `estimate` | Both currencies with a non-zero figure, rate 7 days old or less | `currency`, `spentMinor`, `inMinor` (each `combine(...)` of R4), `rateText`, `rateDate`, `ageDays` |
| `stale` | Both currencies with a non-zero figure, rate more than 7 days old | `rateDate` |
| `unavailable` | Both currencies with a non-zero figure, no rate | — |

`ageDays` is the number of days from `rateDate` to today's Costa Rica date; `0` shows no age.

## Unchanged records

`Transaction` (001), the month rollups (002, 004), the spending slices and budgets (003):
none gains a converted amount or a rate. Totals and budgets stay per currency.
