# Contracts: Investments and Net Worth

The routes, request schemas, Server Actions, and the Portfolio page of feature 007. Every
route is under the existing `/api/{proxy+}` route with the Cognito authorizer and is scoped
to the signed-in user (constitution VII), except that `PRICE#` items are shared and hold no
user data. Errors use 001's shape `{code, message, fields?}` plus the extra members named
below. Shapes are in [data-model.md](../data-model.md).

## Request schemas (`shared/schemas/investment.ts`)

| Schema | Shape |
|---|---|
| `Fee` | `{flatCents: int ≥ 0, percentBps: int 0–9999}` |
| `FeeSchedule` | `{deposit: Fee, withdrawal: Fee, buy: {security: Fee, crypto: Fee}, sell: {security: Fee, crypto: Fee}}`; a missing fee is `{0, 0}` |
| `NewBroker` | `{name: string 1–40 (trimmed), fees: FeeSchedule}` |
| `BrokerFees` | `{fees: FeeSchedule, version: int ≥ 1}` |
| `NewInvestmentTransaction` | Discriminated on `type`. Every type: `brokerId`, `localDate` (`yyyy-mm-dd`), `commissionCents?` (int ≥ 0; omitted → derived, `rule`). `DEPOSIT`: `amountCents` (int > 0, the amount sent). `WITHDRAWAL`: `amountCents` (int > 0, the amount taken out). `BUY`: `ticker`, `assetClass`, `quantityE8` (int > 0, ≤ 9 × 10¹⁵), `grossCents` (int > 0), `name?`. `SELL`: `ticker`, `quantityE8`, `grossCents` |
| `InvestmentChanges` | `{localDate?, amountCents?, quantityE8?, grossCents?, commissionCents?, version}`, at least one field besides `version`; only the fields of the transaction's type are accepted. Type, broker, and ticker cannot change (spec Assumptions) |

The ticker is normalized by the schema (trimmed, upper-cased, `/` → `-`). The date's
upper bound (today in Costa Rica) and the asset class of an existing holding are checked by
the service (research R13, R14).

## Routes

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `GET /api/brokers` | — | `200 Broker[]`, by name | |
| `POST /api/brokers` | `NewBroker` | `201 Broker` (version 1) | `400` with `fields` |
| `PUT /api/brokers/{id}` | `BrokerFees` | `200 Broker`; stored fees of past transactions unchanged | `400`; `404`; `409` version changed |
| `GET /api/investments/transactions` | — | `200 InvestmentTransaction[]`, newest first (by `localDate`, then id) | |
| `POST /api/investments/transactions` | `NewInvestmentTransaction` | `201 InvestmentWriteResult` | `400` (`fields.localDate` in the future, `fields.assetClass` different from the holding's); `404` unknown broker; `409 SALE_TOO_LARGE` with `sale: {id, localDate, quantityE8}` |
| `PATCH /api/investments/transactions/{id}` | `InvestmentChanges` | `200 InvestmentWriteResult`; the holding replayed; fee re-derived only as research R5 says | `400`; `404`; `409` version changed; `409 SALE_TOO_LARGE` |
| `DELETE /api/investments/transactions/{id}?version=n` | — | `204`; the holding replayed or deleted, cash and month reversed | `400` no version; `404`; `409` version changed; `409 SALE_TOO_LARGE` |
| `GET /api/investments/flows?months=n` | `months` 1–24, default 12 | `200 InvestmentMonthRollup[]`, one per month ending with the current one, oldest first, a month without activity as zeros | `400` |
| `GET /api/portfolio/valuation` | — | `200 Valuation`; refreshes stale prices first (research R7) | |
| `GET /api/portfolio/liquidation` | — | `200 Liquidation`, from the stored prices only; it never refreshes one (research R7) | |
| `GET /api/portfolio/quote?ticker=` | `ticker` | `200 Quote`, with `marketTime`, and `stale` and `staleAgeMinutes` when the price returned is over 15 minutes old (research R7) | `400` no ticker; `404` "No instrument {ticker} on Yahoo Finance"; `503` price source unavailable. Neither blocks saving |

`SALE_TOO_LARGE`'s message names the sale: "This would leave the sale of {units} on {date}
larger than what you held on that date."

## Server Actions (`app/actions/investments.ts`)

Each write returns `ActionResult<T>` and revalidates `/portfolio`.

| Action | Calls |
|---|---|
| `listBrokers()` | `GET /api/brokers` |
| `createBroker(input)` / `updateBroker(id, fees, version)` | `POST /api/brokers` / `PUT /api/brokers/{id}` |
| `listInvestments()` | `GET /api/investments/transactions` |
| `recordInvestment(input)` | `POST /api/investments/transactions` |
| `correctInvestment(id, changes)` | `PATCH /api/investments/transactions/{id}` |
| `removeInvestment(id, version)` | `DELETE /api/investments/transactions/{id}?version=n` |
| `quote(ticker)` | `GET /api/portfolio/quote` |
| `getValuation()` / `getLiquidation()` / `getFlows(months)` | the three reads |

## Portfolio page

`/portfolio`, server-rendered, with `loading.tsx` (skeleton in the page's shape) and
`error.tsx`. Layout, sections, and wording are class diagram §2d Portfolio, with these
additions and changes:

- **Reads.** `listBrokers()` and `getFlows(12)` in parallel with `getValuation()` followed by
  `getLiquidation()` (research R7). With no brokers, or brokers and no transactions, the
  design's two empty states.
- **Navigation.** Portfolio is the fifth primary item, after Budgets (class diagram §2b).
- **Holdings table.** Each holding row has a `Disclosure` "How this is worked out" listing its
  `trades` (date, type, units, gross value, fee with its explanation or "edited", cost added or
  removed, gain realized by a sale), then "Value {value} − paid {cost} = {gain}" (research R10).
- **Transactions tab.** Each row's actions are "Edit" and "Remove". Remove opens
  `ConfirmDialog`: title "Remove this {type}?", consequence "{Type} of {amount} on {date} at
  {broker}. Your holdings, cash, and figures will no longer count it.", button "Remove".
  Success toast "Transaction removed".
- **Investment form.** Units accept up to 8 decimals. Once broker and ticker match a holding,
  the asset class is shown and disabled. The date defaults to today and cannot be later.
  On a correction the fee is re-suggested only when the amount or gross value changes and the
  fee was not typed (research R5).
- **Error state.** "The portfolio could not load." with "Try again"; the navigation stays.

### Wording added (`app/lib/portfolio-labels.ts`)

| Where | Text |
|---|---|
| Ticker found (buy form) | "{name} · {type} · {price} at {market time}", and " · from {age} ago" when the price is stale (FR-015, FR-017) |
| Breakdown title | "How this is worked out" |
| Breakdown rows | "Bought {units} for {gross} + {fee} fee: cost + {added}" · "Sold {units} for {gross} − {fee} fee: cost − {removed}, gain {gain}" |
| Breakdown total | "Value {value} − paid {cost} = {gain}" |
| Remove confirm | "Remove this {type}?" · "{Type} of {amount} on {date} at {broker}. Your holdings, cash, and figures will no longer count it." · "Remove" |
| Removed | "Transaction removed" |
| Withdrawal saved | "Withdrawal saved: {amount} taken out, {fee} fee, {net} to your bank" |
| Sale saved | "{ticker}: sold {units} units for {gross}, {fee} fee" |
| Sale too large | "This would leave the sale of {units} on {date} larger than what you held on that date." |
| Future date | "The date can't be after today." |
| Asset class fixed | "{ticker} at {broker} is held as {class}." |
| Page error | "The portfolio could not load." · "Try again" |
| Nav item | "Portfolio" |

Every other text is the design's wording table (class diagram §2d Portfolio).
