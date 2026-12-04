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

## Phase 5: US3 (07-S03) Describe my broker's fees

What it shows: each broker has six fees (a flat amount plus a percentage under 100%), shown
in a table; every buy and sell fee is suggested from them with its explanation and stored as
`rule` when left as suggested; a fee edit applies to every new suggestion at once and never
changes a stored fee; a refused fee is named; and an edit against an older version is
refused.

### Demo steps (in a browser, as a person would)

1. Add a broker "Hapi" with deposit 1.55%, withdrawal $25.00 flat, buy and sell stocks and
   ETFs $0.15 flat, buy and sell crypto 1%. "Brokers and fees" shows the six fees as entered,
   with "Edit fees".
2. Record a buy of VT with a gross of $101.22: the fee field is filled with $0.15, and under
   it "Hapi buy fee, stocks and ETFs: $0.15 flat". Buy BTC-USD for $200.00: $2.00, "Hapi buy
   fee, crypto: 1% of $200.00 = $2.00".
3. Edit Hapi's crypto buy fee to 2%: the earlier BTC-USD buy still shows $2.00 on
   Transactions; a new crypto buy suggests 2%.
4. Enter 100 for the crypto sell percentage and save: "Sell crypto: enter a percentage from 0
   to 99.99."; nothing saved. Open the fees in two tabs, save in the first, then in the
   second: "This broker changed since you opened it. Reload and try again."

### Tests first (T051–T056)

Extended: `shared/fees.test.ts` (`suggest`, `explain`, `parsePercent`),
`shared/schemas/investment.test.ts` (`FeeSchedule`, `BrokerFees`), `broker-service.test.ts`,
`investment-service.test.ts`, `brokers-router.test.ts`, and `portfolio-labels.test.ts`. Run
before any code (`~/tmp/p007/us3-red.log`): 6 of 6 files failed, 12 tests.

| Test file | Seen failing first |
|---|---|
| `fees` | 3 of 6 failed (the 3 new) |
| `schemas/investment` | 2 of 11 failed (the 2 new: no `BrokerFees`) |
| `broker-service` | 1 of 4 failed (`update`); "creates a broker with its fees" passed at once, since `create` already stored the fees it was given |
| `investment-service` | 2 of 17 failed (the 2 new: fees were zero, and no correction rule) |
| `brokers-router` | 2 of 6 failed (the 2 new: no `PUT`) |
| `portfolio-labels` | 2 of 15 failed (the 2 new) |

"creates a broker with its fees" was proved able to fail with a scratch break that made
`create` store zero fees (2 failed, 2 passed; `~/tmp/p007/us3-break.log`), and the file was
restored from a copy.

### Implementation (T057–T060)

`shared/fees.ts`: `feeFor`, `explain`, `suggest`, `parsePercent`, and `percentText`; the
`BrokerFees` schema; `pathErrors` and a `fullPaths` option on the API's `parse`, so a refused
fee comes back as `fields["fees.sell.crypto.percentBps"]`; `ReferenceRepository.updateBroker`
(a version condition); `BrokerService.update`; `PUT /api/brokers/{id}`; the fee of a buy or
sell derived from the broker's schedule for the type and the holding's asset class, and the
correction rule of research R5 (a `rule` fee whose gross changed is derived again from the
current schedule; otherwise the stored fee stays); `updateBroker` among the Server Actions;
`BrokerFeesForm` with the six fees (flat and percent) and named field errors,
`BrokerFeesTable` on "Brokers and fees" with "Add a broker" and "Edit fees"; and
`InvestmentForm` suggesting the fee with its explanation on every change of broker, type,
asset class, or gross until the user edits it, and on a correction only when the gross changed
and the stored fee was suggested.

`npx vitest run`: 134 files, 1049 tests, all pass. `npm run typecheck`: clean.

### Deploy

`~/tmp/p007/deploy.sh us3`: Data no changes; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`. No resource or grant added.

### Verified on the deployed app (quickstart.md §3 rows 2, 6, 7, 13, 24, 25)

`~/tmp/p007/verify-us3.mjs`. The first run (user `synthetic-p3-007d`) passed 7 of 9, both
failures in the script: it compared the stored fees as JSON text (DynamoDB returns the map's
keys in another order), and it expected 2% for the correction although row 25's first tab had
just saved the original 1% back. With both checks fixed, user `synthetic-p3-007e`: 9 of 9.

| Row | Result |
|---|---|
| 2 | Hapi added with its six fees, read back as entered ✅ |
| 6 | VT, $101.22: fee $0.15 `rule`, cost $101.37 ✅ |
| 7 | BTC-USD, 0.00271234 units, $200.00: fee $2.00, cost $202.00, units stored as 271234 ✅ |
| 13 | Crypto buy fee edited to 2% (version 2): the earlier buy keeps $2.00; a new one is $4.00 ✅ |
| 24 | 100% for the crypto sell fee: 400 `fields["fees.sell.crypto.percentBps"]`; the broker unchanged (version 2, 1%) ✅ |
| 25 | Two saves from version 2: the first 200, the second 409 "This broker changed since you opened it. Reload and try again."; the first kept ✅ |
| S1.6, Q2 | Correcting the BTC-USD buy's gross to $300.00 derives its fee again from the current schedule ($3.00 at 1%) ✅ |

Lambda times: add a broker 8 ms, record a buy 39–40 ms, edit fees 10 ms.

Needs a person: the form's suggestion and its sentence as the gross is typed, the fee table,
and the named field error in a browser.

## Phase 6: US4 (07-S04) Record a contribution with the fees it incurred

What it shows: deposits (entered as the amount sent or the amount that arrived) and
withdrawals with their fees; the deposit fee stays out of every holding's cost; the
deposits and withdrawals by month; each holding's value against what it cost; and how each
holding's cost and gain are worked out.

### Demo steps (in a browser, as a person would)

1. At Hapi, open "Record a transaction" on the Deposit tab, keep "The amount I sent from my
   bank" and enter $300.00: the fee shows $4.65 with "Hapi deposit fee: 1.55% of $300.00 =
   $4.65 · $295.35 arrives at Hapi". Save: "Deposit saved: $300.00 sent, $4.65 fee, $295.35
   now in cash at Hapi".
2. Deposit again with "The amount that arrived at Hapi" and $295.35: "$300.00 sent" under the
   amount and a $4.65 fee.
3. Buy BTC-USD for $200.00 with the fee changed to $3.00: Transactions shows $3.00, edited.
4. Withdraw $500.00 from Hapi: "Withdrawal saved: $500.00 taken out, $25.00 fee, $475.00 to
   your bank"; cash at Hapi goes down by $500.00.
5. On Overview, read "Value against what I paid" (a bar per holding with its "Paid {amount}"
   marker and gain) and "What I have put in" (the sentence with fewer than three months of
   deposits or withdrawals, the "Deposits and withdrawals by month" chart from three). Open
   VT's "How this is worked out" in Holdings: its buy with units, gross, fee and its rule,
   and cost added, then value − paid = gain.

### Tests first (T062–T068)

Extended: `shared/fees.test.ts` (`grossUp`), `shared/schemas/investment.test.ts` (the
`DEPOSIT` and `WITHDRAWAL` arms), `holding-calculator.test.ts`, `investment-service.test.ts`,
`aggregate-repository.investments.test.ts` (`getInvestmentMonths`),
`valuation-service.value.test.ts` (`HoldingValue.trades`), `investments-router.test.ts`, and
`portfolio-labels.test.ts`; `api/test/helpers/fake-investments.ts` and
`portfolio-router.test.ts` were adjusted for the new store methods. Run before any code
(`~/tmp/p007/us4-red.log`): 8 of 8 files failed, 20 of the 21 new tests.

| Test file | Seen failing first |
|---|---|
| `fees` | 2 of 2 new failed (no `grossUp`) |
| `schemas/investment` | 2 of 2 new failed (no deposit or withdrawal arm) |
| `holding-calculator` | 2 of 3 new failed (no cash or month rule); "a deposit's fee is in no holding's cost: the replay ignores deposits and withdrawals" passed at once, since the replay already kept only buys and sells |
| `investment-service` | 4 of 4 new failed |
| `aggregate-repository.investments` | 1 of 1 new failed (no `getInvestmentMonths`) |
| `valuation-service.value` | 2 of 2 new failed (`trades` was empty) |
| `investments-router` | 2 of 2 new failed (no deposit arm, no `GET /flows`) |
| `portfolio-labels` | 5 of 5 new failed |

The replay test was proved able to fail with a scratch break that let deposits and
withdrawals into the replay (3 failed, 10 passed; `~/tmp/p007/us4-break.log`), and the file
was restored from a copy (`~/tmp/p007/bak/holding-calculator.ts`).

While the code was written, the deposit test caught a bug of the refactor: the transaction's
item was built before its rule fee was set, so a deposit was stored with a $0.00 fee. The
item is now built last. The breakdown test's expected cost removed was corrected from
−$46.69 to −$46.94 (11787 × 30000000 ÷ 75330000 = 4694.15), an arithmetic slip in the test.

### Implementation (T069–T073)

`grossUp` in `shared/fees.ts`; the `DEPOSIT` and `WITHDRAWAL` arms of
`NewInvestmentTransaction`; the cash and month deltas of a deposit (amount − fee to cash) and
a withdrawal (the amount from cash; its fee comes out of the amount) in `HoldingCalculator`;
`InvestmentService.record` for deposits and withdrawals, whose result carries the broker's
cash (read with a consistent get after the write), and `monthlyFlows`;
`AggregateRepository.getCashBalance` and `getInvestmentMonths` (one `BatchGet`);
`GET /api/investments/flows?months=` (1–24, 12 by default); `HoldingValue.trades` from one
query of the user's `INV#` items, replayed per holding, each rule fee with its explanation
(or "Suggested from Hapi's fees when it was recorded" when the schedule has changed since);
`getFlows`; the Deposit and Withdrawal tabs of `InvestmentForm` with the two deposit
choices, the gross-up, the fee and "{net} arrives at {broker}", and the type's toast;
"Value against what I paid" and "What I have put in" in `PortfolioOverview`; and "How this
is worked out" per holding in `HoldingsTable`.

`npx vitest run`: 134 files, 1070 tests, all pass. `npm run typecheck`: clean.

### Deploy

`~/tmp/p007/deploy.sh us4`: Data no changes; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`. No resource or grant added.

### Verified on the deployed app (quickstart.md §3 rows 3, 4, 10, 12, 26–28)

`~/tmp/p007/verify-us4.mjs`, user `synthetic-p3-007f`: 12 of 12.

| Row | Result |
|---|---|
| 3 | $300.00 sent: fee $4.65 `rule`; the result's cash at Hapi $295.35 ✅ |
| 4 | The amount sent the form works out from $295.35 ($300.00, unit-tested `grossUp`) gives a $4.65 fee and $590.70 of cash ✅ |
| S4.3, S4.4 | VT bought after the deposits: cost $101.37, no deposit fee in it ✅ |
| 12 | A crypto buy with the fee changed to $3.00: stored $3.00, `manual`, cost $203.00 ✅ |
| 26 | The VT row: today's date, 0.6533 units, $101.22, and the stored fee $0.15 equal to the suggestion ✅ |
| 10 | VT's `trades`: one buy, 0.6533 units, $101.22, $0.15, `rule`, "Hapi buy fee, stocks and ETFs: $0.15 flat", cost + $101.37; value $98.71 − paid $101.37 = −$2.66 (Yahoo answered) ✅ |
| 27 | $500.00 withdrawn: fee $25.00; cash at Hapi down by exactly $500.00 ✅ |
| S4.10 | `GET /flows?months=12`: 12 months ending with 2026-12; this month $600.00 deposited, $500.00 withdrawn, $37.45 of fees ✅ |
| 28 | A deposit dated two months back: two months with activity (the sentence); one dated last month: three (the chart) ✅ |
| — | `months=25` is `400` ✅ |

Lambda times: deposit 60–186 ms (the first one cold), buy 44–100 ms, withdrawal 63 ms,
valuation 416 ms (with a price refresh), flows 53 ms.

Needs a person: in a browser, the two deposit choices and the gross-up as the amount is
typed, the fee's explanation and "{net} arrives at {broker}" under it, the three toasts, the
"Value against what I paid" bars and markers, the sentence and then the chart under "What I
have put in", and the "How this is worked out" disclosure.

## Phase 7: US5 (07-S05) See what I would receive if I sold everything today

What it shows: per broker, what selling everything today would bring to the bank: each priced
holding's value less its sell fee for its asset class, plus cash, less the withdrawal fee once
when that is above zero; every deduction with its rule; the oldest market time of the prices
used; and a bar per broker, or its lines without a bar when its cash is negative.

### Demo steps (in a browser, as a person would)

1. With VT and BTC-USD at Hapi and cash there, open Portfolio: the fourth tile "If sold today"
   and the section "If I sold everything today" with "You would receive {amount}" and
   "Prices as of {time}. Before taxes. An estimate, not a recommendation."
2. Hapi's bar splits into "To your bank", "Selling fees", and "Withdrawal fee", each with its
   amount. Open "How this is calculated": VT's value − $0.15 (Hapi sell fee, stocks and ETFs:
   $0.15 flat), BTC-USD's value − 1% of it, the cash, "Withdrawal fee: −$25.00 (Hapi
   withdrawal fee: $25.00 flat)", and "To your bank from Hapi"; add them up by hand.
3. Add a broker "Test" with only a $5.00 withdrawal fee and buy 0.5 VT there for $150.00: the
   warning "Cash at Test is −$150.00 …" shows, Test has no bar in the estimate, and its
   withdrawal fee line says none is charged.

### Tests first (T075–T077)

New: `api/test/unit/valuation-service.liquidation.test.ts` (5) and
`app/lib/portfolio-loader.test.ts` (1). Extended: `portfolio-router.test.ts` (2) and
`portfolio-labels.test.ts` (2). Run before any code: `~/tmp/p007/us5-red-api.log` (2 of 2
files failed, 7 of the 7 new tests: no `liquidation`, no route) and
`~/tmp/p007/us5-red-app.log` (2 of 2 files failed: the 2 new label tests, and the loader's
file because there was no loader).

Since the loader's first failure was only its missing module, its test was also proved able
to fail on what it checks: a scratch loader that read all five in parallel failed it
("expected … to not include 'start liquidation'", `~/tmp/p007/us5-break.log`) before the real
loader was written.

### Implementation (T078–T080)

`HoldingExit`, `BrokerExit`, and `Liquidation` in `shared/types.ts`;
`PriceClient.cached(tickers)` (one `BatchGet`, no refresh; over 30 days old is missing);
`ValuationService.liquidation` (the valuation's own arithmetic on the cached prices, per
broker with priced holdings or cash, brokers by name); `GET /api/portfolio/liquidation`;
`getLiquidation` and `app/lib/portfolio-loader.ts` (`loadPortfolio`: the valuation, then the
estimate; brokers, transactions, and 12 months of flows in parallel with both), read by
`page.tsx`; `LiquidationSection.tsx` and the "If sold today" tile in `PortfolioOverview`
(after the holdings, as in sequence 07-S02a); and the US5 labels.

`npx vitest run`: 136 files, 1080 tests, all pass. `npm run typecheck`: clean.

### Deploy

`~/tmp/p007/deploy.sh us5`: Data no changes; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`. No resource or grant added.

### Verified on the deployed app (quickstart.md §3 rows 11, 29)

`~/tmp/p007/verify-us5.mjs`, user `synthetic-p3-007g`: 7 of 7.

| Row | Result |
|---|---|
| 11 | Each holding's value equals the valuation's; sell fees by hand: VT $98.71 − $0.15, BTC-USD $136.08 − $1.36 ("Hapi sell fee, crypto: 1% of $136.08 = $1.36") ✅ |
| 11 | Cash $681.13; gross $915.92 = $889.41 to the bank + $1.51 selling fees + $25.00 withdrawal fee ✅ |
| 11 | `totalCents` $889.41 is the sum; `priceTime` equals the valuation's oldest market time ✅ |
| 29 | Cash at Test −$150.00 ✅ |
| 29 | Test: gross −$74.45, no withdrawal fee, `negativeCash`, net = gross ✅ |
| 29 | The total adds both brokers ($814.96) ✅ |

Lambda times: liquidation 26–36 ms, the valuation before it 94 ms. That the estimate never
calls the price provider is asserted by the unit tests (`provider.calls` stays empty with a
stale price, and the router test's count does not change).

Needs a person: the headline, the statement, the bars and their legend, the disclosure's
lines, and the negative-cash broker without a bar, in a browser.

## Phase 8: US6 (07-S07) Remove an investment transaction

What it shows: any investment transaction can be removed after a confirmation that names it;
a buy or sell is dropped and its holding replayed (deleted when no trade is left); a removal
that would leave a later sale larger than the units on its date is refused, naming that sale;
a deposit or withdrawal reverses its cash and month sums; and the tiles, holdings, and selling
estimate change at once.

### Demo steps (in a browser, as a person would)

1. On Transactions, record a sale of 0.3 VT, then choose Remove on the VT buy: "Remove this
   buy?" with "Buy of $101.22 on Dec 4, 2026 at Hapi. Your holdings, cash, and figures will
   no longer count it." Confirm: the toast "This would leave the sale of 0.3 units on Dec 4,
   2026 larger than what you held on that date." and nothing changes.
2. Record a second VT buy dated earlier in the month, then remove it: "Transaction removed";
   VT's "How this is worked out" shows the sale's cost removed and gain changed.
3. Remove the VTX buy: the holding and the "no price" banner disappear, and the tiles and "If
   I sold everything today" change, without reloading the page.

### Tests first (T082–T084)

Extended: `investment-service.test.ts` (4, `remove`), `investments-router.test.ts` (2,
`DELETE`), and `portfolio-labels.test.ts` (1). Run before any code
(`~/tmp/p007/us6-red.log`): 3 of 3 files failed, 7 of the 7 new tests.

### Implementation (T085–T086)

`InvestmentService.remove` (the transaction deleted with a version condition, the holding
replayed without it or deleted, the cash and month deltas reversed, all in one
`TransactWriteItems`, with the correction's retry once on a condition failure);
`DELETE /api/investments/transactions/{id}?version=n` (`204`; `400` without a whole version);
`removeInvestment`, which revalidates `/portfolio`; Remove in `InvestmentRowActions` through
`ConfirmDialog`, with "Transaction removed" or the refusal; and `removeConfirm` and
`TRANSACTION_REMOVED` (a sale is named "sale").

`npx vitest run`: 136 files, 1087 tests, all pass. `npm run typecheck`: clean.

### Deploy

`~/tmp/p007/deploy.sh us6`: Data no changes; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`. No resource or grant added.

### Verified on the deployed app (quickstart.md §3 rows 17, 18, 30)

`~/tmp/p007/verify-us6.mjs`, user `synthetic-p3-007h`: 9 of 9.

| Row | Result |
|---|---|
| 17 | Sale of 0.3 VT saved: 0.3533 units, cost $54.82 ✅ |
| 17 | Removing the only VT buy: `409 SALE_TOO_LARGE` naming the sale ("This would leave the sale of 0.3 units on Dec 4, 2026 larger than what you held on that date."); still 3 transactions ✅ |
| — | No version: `400`; a stale version: `409` ✅ |
| 30 | A VT buy dated Dec 1 removed: `204`; the sale's cost removed −$47.22 → −$46.55 and its gain $0.63 → $1.30 ✅ |
| 18 | VTX held and unpriced (`NOT_FOUND`); after its removal the holding and the unpriced entry are gone, cash +$10.15, the selling estimate +$10.15 ✅ |
| S6.1 | Removing the $1,000.00 deposit takes $984.50 from cash and its sums from the month ✅ |

Lambda times: remove 3–208 ms (45 ms for a replayed trade; 208 ms for the VTX removal).

Needs a person: the confirmation's wording, the toast or refusal, and that the tiles,
holdings, and selling estimate change without a reload (SC-009, FR-040), in a browser.

## Phase 9: Polish & cross-cutting concerns

### T088: logs (constitution VII, research R18)

`api/test/unit/logging.test.ts` gained a Feature 007 block: through the real API handler,
with the real `YahooChartPriceProvider` on a mocked `fetch` (VT 200, VTX 404, BTC-USD 503),
it records a deposit, two buys, a refused sale, a correction, a quote, the valuation, the
selling estimate, a withdrawal whose write fails, and a removal, then checks that no log
holds the units, amounts, price, fee, broker name, or instrument name, that price logs carry
only `ticker`, `provider`, `status`, and `errorCode`, and that investment logs carry only
`transactionId` and `type`. It passed at once, since the code already logged that way, so it
was proved able to fail with two scratch breaks, each restored from a copy in
`~/tmp/p007/bak/`: the units added to "investment recorded" (`~/tmp/p007/polish-break1.log`,
1 failed) and the instrument name added to "price refresh" (`polish-break2.log`, 1 failed).

`npx vitest run`: 136 files, 1088 tests, all pass. `npm run typecheck`: clean. No code
changed in this phase, so nothing was deployed.

### T089: `/portfolio` at 360 × 640 px (not checked: needs a person)

This needs a real browser signed in to the deployed app, and the only Cognito user is the
real one, which this run must not use. What the code shows: `DataTable` turns every table
(holdings, transactions, fees) into stacked cards under 640 px; the tiles are one column
under 640 px; `BarList` drops the bar under its label; `SegmentedBar` and `ColumnChart` are
SVGs that scale to the width; no file of the page sets a fixed width or `whitespace-nowrap`;
and no new text recommends or projects ("An estimate, not a recommendation." says the
opposite). A person still has to check each tab at 360 × 640 with no brokers, brokers and no
transactions, holdings, a stale price, and an unpriced holding: no sideways scrolling,
nothing cut off, contrast 4.5:1, and the loading and error states.

### T090: every row of quickstart.md §3 on the deployed app (not checked: part needs a person)

Each story's script was run again against the deployed app as it stands after Phase 8, each
with a new synthetic user, since every script adds its own "Hapi": all 63 checks passed.

| Script | User | Rows | Result |
|---|---|---|---|
| `verify-us1.mjs` | `synthetic-p3-007i` | 1 (API part), 5 (API part), 8, 14–16, 19 | 14/14 ✅ |
| `verify-us2.mjs` | `synthetic-p3-007j` | 8, 9 (API part), 20, 22 | 12/12 ✅ |
| `verify-us3.mjs` | `synthetic-p3-007k` | 2, 6, 7, 13, 24, 25 | 9/9 ✅ |
| `verify-us4.mjs` | `synthetic-p3-007l` | 3, 4, 10, 12, 26–28 | 12/12 ✅ |
| `verify-us5.mjs` | `synthetic-p3-007m` | 11, 29 | 7/7 ✅ |
| `verify-us6.mjs` | `synthetic-p3-007n` | 17, 18, 30 | 9/9 ✅ |

Row 21 (a price older than 15 minutes refreshed on the next open) was verified in Phase 4
(`~/tmp/p007/verify-row21.mjs`) and was not run again. Logs `~/tmp/p007/t090-us*.log`.

Save times by the Lambda's own `REPORT` duration, warm: deposit 25–26 ms, buy 28–53 ms, sale
53 ms, withdrawal 35 ms, correction 48 ms, removal 2–36 ms, fee edit 16 ms; every save is
under 1 second. The cold starts seen in earlier phases were 186–208 ms.

Needs a person: rows 1, 5, 9, and 23 in a browser (the empty state and navigation, the form's
lookup and pre-fill, the overview's header and sections, and the skeleton on a throttled
connection), the browser half of every other row, and timing one buy of a known ticker from
opening the form to the toast (SC-001, under one minute).

## Phase 10: Convergence

`speckit.converge` (a read-only sub-agent in a fresh context) found 3 gaps: 0 CRITICAL, 0
HIGH, 2 MEDIUM (T091, T092), and 1 LOW (T093, moved to `docs/backlog.md` as `TECH-13`).

### Tests first (T091, T092)

Extended: `aggregate-repository.investments.test.ts` (2), `investment-tx-repository.test.ts`
(1), `reference-repository.brokers.test.ts` (1), and `prices/price-client.quote.test.ts` (4).
Run before any code (`~/tmp/p007/conv-red.log`): 4 of 4 files failed, 8 of the 8 new tests.

### Implementation

- T091: `DynamoStore.batchGet` takes `consistent`; `getHoldings`, `getCash`,
  `getInvestmentMonths`, `InvestmentTxRepository.listAll`, and `listBrokers` read with
  `ConsistentRead`, so the view after a record, correction, removal, or fee edit shows it
  (FR-040, SC-009). The reads use the same DynamoDB actions, so no grant changed.
- T092: `PriceClient.quote` and the `USD{CUR}=X` rate it converts with now go through the
  valuation's rules: no new ask within 2 minutes of an `UNAVAILABLE` failure (the stored
  price if it is usable, otherwise `UNAVAILABLE`), and a refresh only after winning the
  claim; a lookup that loses the claim uses the stored price, or re-reads the store every
  250 ms for up to a second for the winner's result (FR-020, SC-004, research R7).

`npx vitest run`: 136 files, 1096 tests, all pass. `npm run typecheck`: clean.

### Deploy

`~/tmp/p007/deploy.sh conv`: Data no changes; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`. No resource or grant added.

### Verified on the deployed app

`~/tmp/p007/verify-conv.mjs`, user `synthetic-p3-007o`: 3 of 3.

| Task | Result |
|---|---|
| T091 | Five deposits, each read back at once: cash $98.45 … $492.25, 1 … 5 transactions, $100.00 … $500.00 deposited this month ✅ |
| T091 | A fee edit is in the next broker list ✅ |
| T092 | Two simultaneous lookups of VXUS (not cached before): both `200` with the same price; the `ApiFn` log shows one "price refresh" for VXUS. Lambda 275 ms and 216 ms, the second including its wait for the first ✅ |

Needs a person: nothing beyond what earlier phases list.

## Phase 11: Convergence (analyze fix I1)

### T094: the buy form's price with its market time and age

Added after the final `speckit.analyze` run of 2026-12-04 (finding I1, HIGH): the buy form's
ticker hint showed "{name} · {type} · {price}" with no market time, and since T092 a lookup that
loses the refresh claim, or falls within the 2-minute pause after an outage, returns the stored
price, which can be up to 30 days old, shown as if it were current (FR-015, FR-017, SC-003).

| Task | Test that failed first | Fix |
|---|---|---|
| T094 | `prices/price-client.quote.test.ts`: a fresh cached quote had no `stale: false, staleAgeMinutes: null`; a refreshed quote, a lost claim on a 3-hour-old price (180 minutes), and the 2-minute pause on a 20-minute-old price were not marked. `portfolio-router.test.ts`: the `200` quote body had neither field. `app/lib/portfolio-labels.test.ts`: `quoteHint` did not exist (fresh, 3 h and 3 days stale, a nameless crypto under $1) | `Quote` gains `stale` and `staleAgeMinutes`, set by `PriceClient.quote` from the price's `retrievedAt` as `ValuationService` sets them on `HoldingValue`. `InvestmentForm` shows `quoteHint(found)`: "{name} · {type} · {price} at {market time}", and " · from {age} ago" (the Portfolio page's `staleAge`) for a stale price |

Run before any code (`~/tmp/p007/i1-red.log`): 3 of 3 files failed, 8 tests (the 6 new ones
and the 2 existing ones whose expected quote gained the two fields). After the fix
(`~/tmp/p007/i1-all.log`): `npx vitest run`, 136 files, 1102 tests, all pass.
`npm run typecheck`: clean.

### Deploy

`~/tmp/p007/deploy.sh i1`: synth with no `AWS::SSM::Parameter` in the 3 templates; Data no
changes; `FinanceAppP3Api` and `FinanceAppP3Web` `UPDATE_COMPLETE`. No resource or grant added.

### Verified on the deployed app

`~/tmp/p007/verify-i1.mjs`, user `synthetic-p3-007fix`: 3 of 3.

| Task | Result |
|---|---|
| T094 | `GET /api/portfolio/quote?ticker=VT`: `200` (Lambda 417 ms) with `marketTime` `2026-12-04T21:00:00.000Z`, `stale: false`, `staleAgeMinutes: null`; the form shows it as "Vanguard Total World Stock Index Fund ETF Shares · ETF · $150.86 at Dec 4, 3:00 PM" ✅ |

A stale quote on the deployed app needs the price source down or a lost claim, so it is
checked by the unit tests only. Needs a person: the hint in a signed-in browser.

The lookup wrote nothing under the user's partition (only the global `PRICE#VT` item, which
stays). `~/tmp/p007/cleanup-fix.mjs` (the cleanup below, for `synthetic-p3-007fix` only, by a
`Query` on the exact `PK`, never a scan): 0 items in each of the five FinanceAppP3 tables and 0
objects; a dry run afterwards found 0 left.

## Synthetic data cleanup

`~/tmp/p007/cleanup.mjs` deleted only this run's synthetic data: each exact
`USER#synthetic-p3-007a` … `USER#synthetic-p3-007z` partition in the five FinanceAppP3
tables (with 007's `InvestmentTransactions`), by a `Query` on the exact `PK`, never a scan;
the global `TOKEN#<hash>` items of those users' connections, by exact key (they had none); and
the objects under `raw/<user>/` and `imports/<user>/` in `raw-ingest`. It ran twice: after
Phase 9, for users `007a` to `007n`, and after the convergence phase, for `007o`.

| Where | Deleted |
|---|---|
| Reference | 17 (one or two brokers of each of `007a`–`007o`) |
| Transactions | 0 |
| Ingestion | 0 (and 0 `TOKEN#` items) |
| Aggregates | 68 (holdings, cash, and investment months) |
| InvestmentTransactions | 57 |
| `raw-ingest` `raw/<user>/` and `imports/<user>/` | 0 |

`synthetic-p3-007z` (Phase 3's check that another user sees nothing) and `007p` to `007y`
wrote nothing. A dry run afterwards found 0 items and 0 objects left everywhere. The global
`PRICE#<ticker>` items (VT, VTX, BTC-USD, SHOP.TO, VXUS, and `USDCAD=X`) hold public prices
and stay, as planned; they expire through the table's `ttl` after 30 days. The real user's
data was never read or changed. No backfill or migration is needed: 007's items are new item
types in a new table and new `Aggregates` keys, written only by its own routes, and the real
user had no investment data.

## Still needs a person

- Every story's browser half, in a signed-in browser: the forms, toasts, tiles, charts,
  disclosures, and confirmations listed under "Needs a person" in Phases 3 to 8, and
  quickstart.md §3 rows 1, 5, 9, and 23 (T090).
- Timing one buy of a known ticker from opening the form to the toast, under one minute
  (SC-001, T090).
- `/portfolio` at 360 × 640 px on each tab in the five states of T089, with contrast 4.5:1 and
  the loading and error states.
- The buy form's ticker hint with its market time, and its age for a stale price (T094).
- That the tiles, holdings, and selling estimate change after a record, correction, or
  removal without a reload (SC-009, FR-040); the API side is verified (Phases 8 and 10).
