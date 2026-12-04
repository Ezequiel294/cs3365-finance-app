# Demo: Investments and Net Worth

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-007…`), because the agent's role cannot create Cognito users (as in the
demos of [001](../001-accounts-and-transaction-ingestion/demo.md) to
[006](../006-security-and-data-control/demo.md)); the one real user's data was never read or
changed. Lambda times are the `Duration` of the function's own `REPORT` log line: this
machine's calls to AWS are slow. Live prices were asked of Yahoo for a handful of symbols
only, and the 15-minute cache was respected.

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T005). The class
diagram uses `quantityE8`, gives `InvestmentTransaction` its `createdAt` and the investment
month no realized gain, keys prices as `PRICE#<ticker>` / `LATEST` (§1b), adds
`removeInvestment` (§2a), the holding breakdown and the client components
`RecordInvestmentButton`, `BrokerButton`, and `InvestmentRowActions` (§2c), the Portfolio
page's reads, breakdown, Remove confirmation, fixed asset class, date limit, error state,
and toasts (§2d), the `DELETE` route, `SaleTooLargeError`, and `InvestmentChanges` (§3a), no
Twelve Data key (§3b), `listTrades`, `listAll`, `deleteItem`, the consistent query, and the
new `AggregateRepository` methods (§3c), `InvestmentService.remove` and the replay of
`HoldingCalculator` (§10a), and the value formula, the refresh claim, budget, and pause, the
30-day rule, `HoldingValue.trades`, and `PriceClient.cached`, with Twelve Data and the
fallback removed (§10b). The 07 sequences use `quantityE8`, replay on every trade write from a
consistent query of `INV#`, refuse a back-dated sale, read the valuation before the selling
estimate, and gain a 07-S07 diagram (Remove). The sequences README, `architecture.md`,
`architecture.drawio`, and `context.md` no longer name Twelve Data; the Data stack note
names `InvestmentTransactions` (no index) and the TTL on `Aggregates`. All Mermaid blocks of
`docs/diagrams/` parse (`mermaid@11` with `jsdom`, `mermaid.parse` per block, a scratch
script outside the repository): 64 blocks, 0 failures.

## Phase 2: Foundational

What it shows: feature 006 is done, so 007 starts from a working app (T006).

- **Baseline commit**: `b940d68` (branch `feature/007-investments-and-net-worth`), the merge
  of `feature/006-security-and-data-control` at `0a067ac` (006 implemented, converged, and
  deployed, not yet merged into `main`) into the 007 artifacts.
- `specs/006-security-and-data-control/tasks.md`: every task is checked (its LOW
  convergence tasks moved to the backlog as `TECH-12`). The older open tasks (001 T171,
  004 T061, 005 T045a and T046) are phone timings or reading for a person, unrelated to
  investments.
- `npx vitest run`: 115 files, 891 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- `api/test/unit/outbound-calls.test.ts` exists (006 research R9), so the Yahoo provider is
  added to its allowed list in US1 (research R17).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data` (`UPDATE_COMPLETE`, last
  updated 2026-12-02 17:05 UTC), `FinanceAppP3Api` and `FinanceAppP3Web`
  (`UPDATE_COMPLETE`, 2026-12-04 01:40 UTC, by 006's convergence deploy).

## Phase 3: US1 (07-S01) Record what I hold

What it shows: a broker is added by name with every fee at zero; buys and sells are recorded
by hand with units to 8 decimals; a ticker is looked up on Yahoo Finance (name, type, price,
asset class) without blocking a save; each write replays the holding from its trades in date
order, so a sale larger than what was held on its date is refused naming the sale; a
correction replays it again; and the page lists each holding's units and cost and each
broker's cash.

### Demo steps (in a browser, as a person would)

1. Sign in as a user with no brokers and open Portfolio (fifth item of the navigation):
   "Start with your broker" with its three steps and "Add a broker".
2. Add the broker "Hapi". The page now has the tabs Overview, Transactions, and Brokers and
   fees, and "Record a transaction" in the header.
3. Record a transaction, Buy: broker Hapi, ticker `VT`, leave the field: the hint shows the
   instrument's name, type, and price, and "Stocks and ETFs" is selected. Units `0.6533`: the
   gross is filled from units × price; set it to `101.22`, leave the fee empty, save. Toast
   "VT: 0.6533 units, cost $101.22 including $0.00 in fees"; the Overview lists VT at Hapi,
   0.6533 units, paid $101.22, and "Cash at Hapi" −$101.22 with the negative cash banner.
4. Buy `VTX`: the lookup says "No instrument VTX on Yahoo Finance. You can still save.", and
   the buy saves.
5. Sell 1 VT: refused, "This would leave the sale of 1 units on {today} larger than what you
   held on that date." Sell 0.1 VT dated before the VT buy: refused, naming that sale and
   date.
6. On Transactions, Edit the VT buy, units `0.6534`, save: the Overview shows 0.6534 units,
   the fee still $0.00. A date tomorrow cannot be picked, and if typed is refused with "The
   date can't be after today."

### Tests first (T007–T021)

New: `shared/units.test.ts`, `shared/fees.test.ts`, `shared/schemas/investment.test.ts`,
`api/test/unit/holding-calculator.test.ts`, `investment-tx-repository.test.ts`,
`aggregate-repository.investments.test.ts`, `broker-service.test.ts`,
`reference-repository.brokers.test.ts`, `investment-service.test.ts`,
`prices/yahoo-chart-price-provider.test.ts`, `prices/price-client.quote.test.ts`,
`investments-router.test.ts`, `brokers-router.test.ts`, `portfolio-router.test.ts`, and
`app/lib/portfolio-labels.test.ts`, with the helpers `api/test/helpers/fake-investments.ts`
(an in-memory TransactWriteItems with the same conditions) and `fake-prices.ts`; extended:
`shared/money.test.ts`, `dynamo-store.test.ts`, `outbound-calls.test.ts`, and
`infra/test/synth.test.ts`. Run before any code (`~/tmp/p007/us1-red.log`): 19 of 19 files
failed.

| Test file | Seen failing first |
|---|---|
| `units`, `fees`, `schemas/investment`, `holding-calculator`, `investment-tx-repository`, `broker-service`, `investment-service`, both price tests, the three routers, `portfolio-labels` (new) | each file failed: its module did not exist |
| `money` | 2 of 7 failed (the 2 new: no `roundHalfEven`) |
| `dynamo-store` | 1 of 6 failed (the new one: no `consistent` option on `query`) |
| `reference-repository.brokers` (new) | 3 of 3 failed (no broker methods) |
| `aggregate-repository.investments` (new) | 11 of 11 failed |
| `outbound-calls` | 1 of 5 failed (the new one: no Yahoo provider) |
| `synth` | first run: the synth failed (the web build type-checks the app, and `portfolio-labels.ts` was missing); run again with the app code and the infra code of HEAD (`~/tmp/p007/us1-synth-red.log`): 3 of 30 failed (no table, no TTL, no grant) |

The one new synth test that passed against HEAD ("gives ImportWorkerFn no access to
InvestmentTransactions") was proved able to fail with a scratch grant of the table to
`ImportWorkerFn` (1 failed, 29 passed; `~/tmp/p007/us1-synth-break.log`), and the file
restored from a copy.

A gap found on the deployment (below) added one more provider test, seen failing first
(`~/tmp/p007/us1-r6-red.log`: 1 of 6 failed) before the provider changed.

### Implementation (T022–T038)

`shared/units.ts` (`parseUnits`, `formatUnits`, through `BigInt`), `roundHalfEven` for numbers
and for a `BigInt` quotient in `shared/money.ts`, `shared/fees.ts` (`fee`),
`shared/investments.ts` (the refusals' wording, shared by the API and the page), the types,
and `shared/schemas/investment.ts`; `SaleTooLargeError` (409 `SALE_TOO_LARGE` with `sale`)
and `PriceUnavailableError` (503); `Config.investmentTxTable`; the keys; `DynamoStore.query`
`consistent`; `InvestmentTxRepository`; the holding, cash, month, and price items of
`AggregateRepository` (with `getHolding`, read consistently before the trades: the
`revise(implement)` of `c12e5e5`); the brokers of `ReferenceRepository`; `HoldingCalculator`
(`replay`, `cashDelta`, `monthDelta`); `BrokerService`; `InvestmentService.record`,
`correct`, and `list` (one retry on a condition failure, then 409; logs "investment
recorded" and "investment corrected" with the id and type only); the Yahoo provider and
`PriceClient.quote`; `ValuationService.quote` and a first `value`; the three routers and the
factory; `INVESTMENT_TX_TABLE` and its grant; and the page: Portfolio in the navigation,
`page.tsx` with the tabs and both empty states, `HoldingsTable`, `InvestmentTable`,
`loading.tsx`, `error.tsx`, `RecordInvestmentButton`, `InvestmentForm` (Buy and Sell,
correction mode), `InvestmentRowActions` (Edit), `BrokerButton`, and `BrokerFeesForm` (name
only), with `app/lib/investment-form.ts` for the form's amounts.

`npx vitest run`: 131 files, 1005 tests, all pass (baseline 115 / 891). `npm run
typecheck`: clean.

### Deploy

`~/tmp/p007/deploy.sh us1` (`cdk synth --quiet`, no `AWS::SSM::Parameter` in the 3
templates, then `cdk deploy --all --require-approval never`): `FinanceAppP3Data`
`UPDATE_COMPLETE` (the `InvestmentTransactions` table created, `Aggregates` updated in place
with TTL on `ttl`); `FinanceAppP3Api` `UPDATE_COMPLETE` (`INVESTMENT_TX_TABLE` and the
table's read and write grant on `ApiFn`'s role); `FinanceAppP3Web` `UPDATE_COMPLETE`; 168 s.
After the provider fix, `deploy.sh us1b`: all three `UPDATE_COMPLETE`.

### Verified on the deployed app (quickstart.md §3 rows 1, 5, 8, 14–16, 19)

`~/tmp/p007/verify-us1.mjs` through `ApiFn` invokes. The first run (user
`synthetic-p3-007a`) passed 13 of 14: Yahoo answered the Lambda for VT, but for VTX it
answered `200` with `currency: null` and no price, which research R6 called `UNAVAILABLE`, so
the quote route said 503. That is a ticker Yahoo cannot price, so it is now `NOT_FOUND`
(`revise(implement)` `a719c4b`, test first). Second run, user `synthetic-p3-007b`: 14 of 14:

| Row | Result |
|---|---|
| 1 | `GET /api/brokers` `[]`; Hapi added with every fee zero, version 1 ✅ |
| 5 | `GET /api/portfolio/quote?ticker=vt`: `VT`, "Vanguard Total World Stock Index Fund ETF Shares", `ETF`, `SECURITY`, a price and its market time ✅ |
| 6 (no fees yet) | Buy of 0.6533 VT for $101.22: fee $0.00 `rule`, holding 0.6533 units, cost $101.22 ✅ |
| 8 (the save) | `quote VTX`: 404 "No instrument VTX on Yahoo Finance"; the VTX buy saved (201) ✅ |
| 14 | Sale of 1 VT: 409 `SALE_TOO_LARGE` ✅ |
| 15 | Sale of 0.1 VT dated before the buy: 409 "This would leave the sale of 0.1 units on {date} larger than what you held on that date.", with the sale's date ✅ |
| 16 (fee unchanged at $0.00) | Units corrected to 0.6534: holding 0.6534, fee still $0.00 ✅ |
| 19 | A date tomorrow: 400 `fields.localDate` "The date can't be after today." ✅ |
| S1.7 | Sale of 0.3 VT saved; units 0.3534, cost down by the average cost removed ✅ |
| SC-009, FR-040 | The valuation read right after the writes shows the corrected and sold units and the cash ✅ |
| FR-010, FR-043 | Transactions newest first; another synthetic user sees no holding and no cash ✅ |

Lambda times (`REPORT` `Duration`, second run): add a broker 47 ms, record a buy 202 ms
(first call of a fresh container, the first run's was 383 ms), record the VTX buy 204 ms,
correct 100 ms, record a sale 61 ms, valuation 57 ms; every save is well under SC-001's
1 second. The quote of VT took 37 ms in the second run against 197 ms in the first: the
second user read the price the first had stored a few minutes earlier, so Yahoo was asked
once (SC-004). `ApiFn`'s log group (`FinanceAppP3Api-ApiFnLogsADB874AE-t8wFVwPa7IED`) has
"price refresh" with the ticker, provider, and HTTP status only.

Needs a person (Cognito sign-in): the page in a browser (rows 1, 3–6 of the steps above), the
time from "Save" to the toast (SC-001), and the Overview changing after a save without a
reload (SC-009); the API side of each is verified above.

## Phase 4: US2 (07-S02) See my holdings at current prices

What it shows: each holding is valued at a shared price that refreshes when the page opens
(claimed by one request, 4 at a time, within a 7-second budget, paused 2 minutes after an
outage and an hour after an unknown ticker); every price carries its market time; the header
states the oldest; a price that could not be refreshed shows its age; a holding without a
usable price is left out of the totals with its reason; and a quote in another currency is
converted to dollars.

### Demo steps (in a browser, as a person would)

1. With VT, BTC-USD, SHOP.TO, and VTX recorded at Hapi, open Portfolio. The header reads
   "Prices as of {oldest market time, with its date}"; the tiles show Market value ("4
   holdings at 1 broker"), "Paid, fees included", and "Gain or loss" with its percentage.
2. "What I hold" splits the value of VT, BTC-USD, and SHOP.TO with each share; the holdings
   table shows each price with its market time, value, and gain; VTX shows "VTX is not a
   Yahoo Finance ticker", and the banner reads "VTX could not be priced and are left out of
   the totals."
3. Open the page again within 15 minutes: the same prices; after 15 minutes, the prices
   refresh on their own.

### Tests first (T040–T044)

New: `api/test/unit/prices/price-client.prices.test.ts`, `valuation-service.value.test.ts`,
and `app/lib/segments.test.ts`; extended: `aggregate-repository.investments.test.ts`,
`portfolio-router.test.ts`, `portfolio-labels.test.ts`, and the fake price store (BatchGet,
claim, failure mark) and provider (a gate to hold a refresh in flight). Run before any code
(`~/tmp/p007/us2-red.log`): 6 of 8 files failed, 28 tests.

| Test file | Seen failing first |
|---|---|
| `price-client.prices` (new) | 11 of 11 failed (no `prices`) |
| `valuation-service.value` (new) | 7 of 7 failed (no prices in the valuation) |
| `aggregate-repository.investments` | 3 of 14 failed (the 3 new: no `getPrices`, `claimPriceRefresh`, `markPriceFailure`) |
| `portfolio-router` | 2 of 9 failed (the 2 new: no prices in the valuation) |
| `portfolio-labels` | 5 of 13 failed (the 5 new) |
| `segments` (new) | the file failed: `./segments` did not exist |

US1's valuation router test now gives VT a price, since the totals count priced holdings
only (FR-022).

### Implementation (T045–T049)

`AggregateRepository.getPrices` (one `BatchGetItem`), `claimPriceRefresh` (`SET
lastAttemptAt` if it is absent or older than 20 s), and `markPriceFailure` (only `lastError`,
`lastAttemptAt`, `ttl`, and the ticker); `PriceClient.prices` with the claim, the 4-wide pool,
the 7-second budget, the 2-minute and 1-hour pauses (an unsupported currency is paused like an
unknown ticker), and the 30-day rule, with `quote` now marking a failure instead of
overwriting a price; `ValuationService.value` with `holdingValueCents` (BigInt), gains,
shares, staleness, the oldest market time, and `unpriced` (with the currency of an
unsupported quote); `app/lib/segments.ts` and the server chart `SegmentedBar`; and the page's
subtitle and "Some prices are older" badge, the unpriced banner, `PortfolioOverview` (three
tiles and "What I hold", or "{ticker} is your only holding."), and the price, value, and gain
columns of `HoldingsTable` with the stale badge or the reason.

`npx vitest run`: 134 files, 1036 tests, all pass. `npm run typecheck`: clean.

### Deploy

`~/tmp/p007/deploy.sh us2`: Data no changes; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`. No resource or grant added.

### Verified on the deployed app (quickstart.md §3 rows 8, 9, 20, 22)

`~/tmp/p007/verify-us2.mjs`, user `synthetic-p3-007c`, holding VT, BTC-USD, VTX, and SHOP.TO
at Hapi: 12 of 12 checks passed.

| Row | Result |
|---|---|
| 22 | `quote SHOP.TO`: currency `CAD`, priced in dollars through `USDCAD=X` (cached as its own `PRICE#` item) ✅ |
| 9 | Each priced holding has its price, market time, value, gain, and share; the totals count the priced holdings (paid $451.22); `priceTime` is the oldest market time (VT's) ✅ |
| 8 (the rest) | VTX in `unpriced` with `NOT_FOUND`, no value, out of the totals ✅ |
| 20, SC-004 | Two valuations and a quote within a minute: one Yahoo call each for SHOP.TO, `USDCAD=X`, and BTC-USD, and none for VT, whose price US1's run had stored 12 minutes earlier; the second valuation took 20 ms (cache) against 222 ms for the first ✅ |
| 20, R18 | The run's price log lines carry `ticker`, `provider`, and `status` only, and never the user's id ✅ |

Row 21 (a refresh after 15 minutes) is recorded with US3's run below, which reads the same
prices more than 15 minutes later. Rows 23 (the placeholder on a throttled connection) and the
page itself need a person; 07-S02 scenario 4 (a stale price that could not be refreshed,
SC-005) and scenario 11 (the error state) are shown by the unit tests, as quickstart.md says.
