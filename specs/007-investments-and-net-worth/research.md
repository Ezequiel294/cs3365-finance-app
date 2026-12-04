# Research: Investments and Net Worth

Phase 0 of [plan.md](plan.md). Each decision resolves an open point of the Technical
Context, or a place where the spec and the design differ. Structure follows the design in
`docs/diagrams/` (class diagram §1b, §2d Portfolio, §3a, §3c, §10; the 07 sequences) unless a
decision says otherwise; every departure is listed in the plan's diagram updates.

## R1 — Where investment transactions are stored, and their keys

**Decision.** A new `InvestmentTransactions` table in the Data stack (the architecture's
fifth table, "arrives with the features that use it"), with the same shape as the others
(`PK`/`SK` strings, on-demand, PITR, `RETAIN`, no physical name). Items:

- `PK = USER#<sub>`, `SK = INV#<localDate>#<id>`, where `id` is a ULID, as every other id in
  the API (`ulid` in `BudgetService`, `TransactionService`).
- No secondary index. A holding's trades are read with a **strongly consistent** query of
  the user's `INV#` items, filtered to the broker and ticker
  (`InvestmentTxRepository.listTrades(userId, brokerId, ticker)`), and ordered as R3 says.
  `DynamoStore.query` gains a `consistent` option for it.

`get(userId, id)` is the same consistent query of the partition's `INV#` items, filtered on
`id`. A user's investment transactions number in the hundreds (one or two a month per
holding), so each query is a page or two. A corrected date changes the sort key, so a
correction that moves the date deletes the old item and puts the new one in the same
`TransactWriteItems`.

**Rationale.** The replay (R3) writes the holding from the trades it read, guarded only by
the holding's `version`. A global secondary index is read only eventually consistently, so a
trade written a moment earlier could be missing from it while the holding already carries
that trade's `version`; the condition would pass and the holding would be rewritten without
the trade. A consistent read of the table always includes every committed trade. With the
replay reading the table, the design's **ticker** index (sequences README: GSI **ticker**
`USER#id#<ticker>`) has no reader left, so it is not built (constitution V).

**Alternatives considered.** Keeping the index and storing a trade count on the holding that
the replay must match before writing: it detects the gap but then has to retry until the
index catches up, and it adds a field every write must keep right. An `INVID#<id>` lookup
item per transaction: one more item in every write, for a lookup that a small query already
answers. Putting the transactions in `Transactions`: they would share partitions and indexes
with spending, which must never count them (FR-012).

## R2 — Units to 8 decimal places

**Decision.** Units are integers in hundred-millionths of a unit, `quantityE8` (the design's
`quantityMicro` was millionths). A holding's value in cents is
`roundHalfEven(quantityE8 × priceMicros ÷ 10¹²)` computed with `BigInt`, since
10⁸ × 10⁶ = 10¹⁴ per dollar and 10¹² per cent. Every units input is parsed from its decimal
text by `shared/units.ts` (`parseUnits("0.00271234") = 271234`, at most 8 decimals, refused
otherwise), never through a floating-point number, and shown by `formatUnits`, which drops
trailing zeros ("0.6533").

The largest quantity that stays a safe integer in JSON is 2⁵³ ÷ 10⁸, about 90 million units,
which no personal holding approaches; the schema refuses more.

**Rationale.** Specify's clarification Q1 and FR-004. Bitcoin is quoted to 8 decimals
(satoshis); millionths would round 0.00271234 BTC to 0.002712.

**Alternatives considered.** A decimal string stored as is: every sum and replay would need
a decimal library, which the product does not use; integers in fixed units are how money is
already held (constitution VI).

## R3 — Writing a trade: replay the holding every time

**Decision.** Every write that touches a buy or a sell (record, correct, remove) rebuilds the
holding from its trades in date order, with `HoldingCalculator.replay(trades)`, which returns
`{holding, steps}` (the steps are R10's) or throws `SaleTooLargeError`, and writes the result in
one `TransactWriteItems`. `HoldingCalculator.cashDelta(tx)` and `monthDelta(tx)` give the cash
and month deltas of one transaction; the design's `applyBuy` and `applySell` become private
steps of the replay:

1. Read the holding's trades with the consistent query of R1, and apply the change (add,
   replace, or drop the trade).
2. Replay in date order. On one date, buys are applied before sells, then each by its ULID,
   so a sale is checked against everything bought that day. Each buy adds its units and
   `grossCents + commissionCents` of cost. Each sell removes
   `roundHalfEven(costBasis × sold ÷ quantity)` of cost and realizes
   `gross − commission − costRemoved`. The product `costBasis × sold` is computed with
   `BigInt`, as the value is (R2): a cost of $100,000 (10⁷ cents) times 1,000 units (10¹¹ in
   `quantityE8`) is already past 2⁵³. A sale larger than the units held at that point stops
   the replay with `SaleTooLargeError` (409), naming the sale's id, date, and units.
3. Write the transaction item (put, update with its `version`, or delete with its
   `version`), the `HOLDING#<brokerId>#<ticker>` item as a whole `Put` with a `version`
   condition (or a `Delete` when no trade is left), the `CASH#<brokerId>` delta, and the
   `MONTH#<yyyy-mm>#INV` deltas of the month or months the change touches.

When the holding's `version` condition fails because another write landed first, the service
replays once more and writes again; a second failure is `409`. Deposits and withdrawals touch
no holding and write only the transaction, the cash delta, and the month delta.

**Rationale.** Specify's clarification Q1 makes a sale valid only against the units held on
its date, so a back-dated buy, sell, correction, or removal can change every later sale's
cost. The design already replays on a correction (class diagram §10a, "Corrections"); doing
it on every trade write keeps one code path, and the holding's trades are few. Buys before
sells on one date matches how a user reads "held on that date": a buy and a sale of the same
day, recorded in either order, are accepted.

**Alternatives considered.** `ADD` deltas on the holding for new trades and replay only for
corrections (the design's split): a back-dated sale would be checked against today's units,
which Q1 rules out. Strict recording order within a day: a user who records Monday's sale
before Monday's buy would be refused for no reason they can see.

## R4 — Month rollups without realized gain

**Decision.** `MONTH#<yyyy-mm>#INV` keeps `depositedCents`, `withdrawnCents`, `boughtCents`,
`soldCents`, and `commissionsCents`, each written as an `ADD` delta with the transaction.
`realizedGainCents` is dropped from it. The holding keeps its total `realizedGainCents`, and
each sale's realized gain is shown by replay in the holding's breakdown (R10).

The deltas are written from the first story that records a transaction (07-S01), although
the monthly chart that reads them arrives with 07-S04. They are part of the transaction's one
`TransactWriteItems`, not a separate component; writing them only from 07-S04 would leave
every transaction recorded before it out of the monthly figures, and need a backfill of data
already recorded.

**Rationale.** These five sums depend only on the transaction itself, so a delta is always
right. A sale's realized gain depends on every earlier trade (R3): a back-dated buy would
change the gains of sales in other months, and nothing on any page shows a monthly realized
gain (class diagram §2d Portfolio row 8 reads deposits, withdrawals, and commissions).

**Alternatives considered.** Keeping it and writing a delta for every month whose sales the
replay changed: more items per write, for a figure no page reads.

## R5 — Fees

**Decision.** `shared/fees.ts` holds the design's `FeeCalculator` as pure functions, imported
by `InvestmentForm` and by `InvestmentService`, so the suggestion and the stored fee always
agree (FR-029):

- `fee({flatCents, percentBps}, baseCents) = flatCents + roundHalfEven(baseCents × percentBps ÷ 10000)`,
  in integers;
- `grossUp(fee, netCents) = roundHalfEven((netCents + flatCents) × 10000 ÷ (10000 − percentBps))`,
  whose fee is `gross − net` (1.55% on $295.35 arriving gives $300.00 sent and $4.65);
- `suggest(broker, type, assetClass, baseCents)` and `explain(...)`, which gives
  "Hapi deposit fee: 1.55% of $300.00 = $4.65" or "Hapi buy fee, stocks and ETFs: $0.15 flat".

Percentages are entered as decimal text and parsed to basis points by `parsePercent` (at most
two decimals, 0 to 99.99), never through a floating-point number. `roundHalfEven` lives in
`shared/money.ts` with the other money helpers.

When `commissionCents` is omitted, the API derives it with `fee` and stores
`commissionSource = rule`; when it is sent, the API stores it as is with
`commissionSource = manual`. On a correction (specify's clarification Q2): an omitted
`commissionCents` on a `rule` transaction whose amount or gross value changed is derived
again from the broker's current fees; an omitted one whose amounts did not change, or on a
`manual` transaction, keeps the stored fee. Editing a broker's fees never rewrites a stored
fee (FR-025).

**Rationale.** The design (class diagram §10a), with the correction rule of Q2 and exact
parsing of the user's text.

## R6 — The price source

**Decision.** `YahooChartPriceProvider` is the only provider, behind the design's
`MarketPriceProvider` interface (class diagram §10b), with `User-Agent: Mozilla/5.0` and a
4-second timeout. A `404` is `NOT_FOUND`, and so is a `200` whose result carries no
`regularMarketPrice`: Yahoo lists some symbols it has no quote for (VTX answers `200` with
`currency: null` and no price), and for the user that is a ticker Yahoo cannot price, not an
outage. A `429`, a `5xx`, a timeout, and a body with no result are `UNAVAILABLE`. The design's `TwelveDataPriceProvider` and `FallbackPriceProvider` are not
built, and `ApiFn` reads no price parameter. Quotes in another currency are converted with
Yahoo's `USD{CUR}=X` pair, itself cached as a `PRICE#` item; `GBp`, `ZAc`, and `ILA` are
divided by 100 first. A currency with no pair gives `UNSUPPORTED_CURRENCY`. When Yahoo cannot
be reached, the last known price is shown with its age (R7, FR-021).

Prices arrive as JSON numbers, so `priceMicros = Math.round(price × 10⁶)` is the one place a
floating-point number becomes an integer; from there every computation is in integers.

**Rationale.** The fallback could never run here. It needs the parameter
`/FinanceApp/prices/twelvedata-api-key`, which is not among the account's parameters
(`aws-environment.md`, "Configuration in Parameter Store"), and the account cannot create
parameters; so it could not be checked on the deployment either (constitution V). And its
endpoint returns no trade time, so the design stored the fetch time as `marketTime`: its
prices would have shown a time labelled as the market's that is not, which "Price time
(07-S02, 07-S05)" and FR-015 rule out. The resilience the 1-pager asks for ("Loss of the price
feed degrades the product to last-known prices") comes from the 30-day last known price, not
from a second provider. The interface stays, so a provider can be added later without
touching `PriceClient`; the change is recorded in `requirements-changes.md`, "Market prices
(07)".

**Alternatives considered.** Building the fallback as designed and leaving it inactive: code
and tests for a path that cannot run on this account, and that would break the price-time
rule if it ever did.

## R7 — When prices are refreshed

**Decision.** `PriceClient.prices(tickers)` batch-reads `PK = PRICE#<ticker>`, `SK = LATEST`
in `Aggregates`, then refreshes each ticker whose price is missing or whose `retrievedAt` is
more than 15 minutes old, at most 4 at a time, except:

- a `NOT_FOUND` ticker is asked again at most once an hour (FR-020);
- after an `UNAVAILABLE` failure, a ticker is not asked again for 2 minutes, so a price source
  that is down does not slow every page by its timeout;
- each refresh first claims the item with a conditional update of `lastAttemptAt`
  (`attribute_not_exists(lastAttemptAt) OR lastAttemptAt < :now − 20 s`). A request that loses
  the claim uses the stored price as it is. This keeps "at most once per 15 minutes per
  instrument" true when two users open the portfolio at the same moment (SC-004);
- the refreshes of one request share a budget of 7 seconds. A ticker not refreshed within it
  keeps its stored price, shown with its age, so the page answers within SC-005's 10 seconds
  even when the price source times out on every ticker.

A success puts the whole item (`priceMicros`, `nativePrice`, `nativeCurrency`, `fxRate`,
`instrumentType`, `name`, `provider`, `marketTime`, `retrievedAt`, `ttl = retrievedAt +
30 days`). A failure updates only `lastError`, `lastAttemptAt`, and a `ttl` 30 days ahead,
and keeps the last known price. A price whose `retrievedAt` is more than 30 days old is
treated as missing even before DynamoDB's TTL deletes it, since TTL deletion can lag by days
(FR-018). `Aggregates` gets `timeToLiveAttribute: 'ttl'`; no existing item has a `ttl`
attribute, so nothing else expires.

There is no scheduled refresh ("Price freshness (07-S02)": the account allows no scheduler).
On the Portfolio page, the Next.js server reads the valuation first and then the selling
estimate, while the brokers and the monthly flows are read in parallel with both. Only the
valuation refreshes prices. The selling estimate reads the stored `PRICE#` items with
`PriceClient.cached(tickers)`, which never calls the provider, so it uses the prices and
market times the valuation has just written and adds no wait of its own: with the price
source down, the page spends at most the valuation's 7-second budget on prices, however many
tickers the budget did not reach.

The buy form's lookup, `PriceClient.quote(ticker)`, follows the same rules (task T092), so it
too can return a stored price over 15 minutes old: when it loses the claim or falls within the
2-minute pause. Its `Quote` therefore carries `marketTime`, `stale`, and `staleAgeMinutes` as a
`HoldingValue` does, and the form shows the market time and, for a stale price, its age
(FR-015, FR-017; task T094).

**Rationale.** FR-016, FR-017, FR-020, FR-021, SC-004, SC-005. The design's 07-S02a reads the
valuation and the selling estimate in parallel; both would then refresh the same stale
prices, which the claim alone would turn into a stale label on one of them.

**Alternatives considered.** One combined route for the valuation and the estimate: it would
change two designed routes for a problem that ordering two calls solves. A shorter timeout per
provider: Yahoo answers in well under a second when it answers at all, so the budget, not
the timeout, is what bounds the page.

## R8 — Valuation and the selling estimate

**Decision.** `ValuationService.value` and `liquidation` follow class diagram §10b, with
`quantityE8` (R2). `stale` is `retrievedAt` older than 15 minutes; `priceTime` is the oldest
`marketTime` among the prices used, formatted in Costa Rica time with its date. Unpriced
holdings (no price, or a price older than 30 days) are listed in `unpriced` with their
reason and left out of every total. `liquidation` charges the withdrawal fee once per broker
on the proceeds when they are above zero, and `grossCents = netToBankCents + sellFeesCents +
withdrawalFeeCents` for every broker, which a test asserts. `liquidation` values the holdings
with the cached prices of R7 rather than calling `value`, so it never refreshes a price; the
design's 07-S05 step "value(userId), as in 07-S02" changes accordingly.

Rounding ("Rounding (07)"): each fee and each holding's value is rounded half to even to the
cent once; totals add those figures, so every itemised line adds up to its total.

**Rationale.** FR-014 to FR-022, FR-033 to FR-036. SC-006 (100 holdings within 1 second of
prices arriving) is met by pure integer arithmetic over at most a few hundred items; a unit
test values 100 holdings and asserts it takes well under that.

## R9 — Removing an investment transaction (07-S07)

**Decision.** `DELETE /api/investments/transactions/{id}?version=n` calls
`InvestmentService.remove`, which is R3 with the trade dropped: the holding is replayed
without it and refused with `SaleTooLargeError` when a later sale would then be larger than
the holding. Removing a deposit or withdrawal only reverses its cash and month deltas;
broker cash may go negative, as it may after a buy (FR-007). A holding with no trade left is
deleted; one whose trades leave zero units stays as an item and is not listed (spec Edge
Cases). The page asks first with `ConfirmDialog`, naming the type, date, and amount.

**Rationale.** The backlog's "Design to add" for 07-S07, reusing the correction path.

## R10 — Showing how a holding's cost and gain are worked out

**Decision.** `HoldingCalculator.replay` returns, besides the holding, one step per trade:
date, type, units, gross value, fee and its source, the cost the trade added or removed, and,
for a sale, the gain realized. `Valuation` carries these steps on each `HoldingValue` as
`trades`, read in the same request with one query of the user's `INV#` items. The holdings
table shows them in a `Disclosure` per holding, "How this is worked out", followed by the
current value, the cost, and the gain as value minus cost. A test asserts that the steps add
up to the stored `HOLDING#` cost and realized gain.

**Rationale.** FR-039 and 07-S04 scenario 11. The design gives only the selling estimate a
disclosure (class diagram §2d row 7); the holding needs the same, and the replay already
computes every number it shows.

**Alternatives considered.** A separate route per holding, loaded when the disclosure opens:
it needs a client component and a second request for data the valuation can carry.

## R11 — Routes and errors

**Decision.** The design's routes (class diagram §3a) plus
`DELETE /api/investments/transactions/{id}?version=n`, all under the existing
`/api/{proxy+}` route with the Cognito authorizer, so no API Gateway change. Errors:

| Case | Error | Status |
|---|---|---|
| Sale larger than the units held on its date | `SaleTooLargeError` (`code: SALE_TOO_LARGE`, `extra.sale: {id, localDate, quantityE8}`) | 409 |
| Version changed (transaction or broker) | `ConflictError` | 409 |
| Date after today's Costa Rica date | `ValidationError` (`fields.localDate`) | 400 |
| Asset class different from the holding's | `ValidationError` (`fields.assetClass`) | 400 |
| Unknown broker, transaction, or ticker on the quote route | `NotFoundError` | 404 |
| The price source unavailable on the quote route | `PriceUnavailableError` | 503 |

**Rationale.** The spec's refusals each name what was wrong. `SaleTooLargeError` is a
`ConflictError` subclass, so callers that treat any `409` as "reload" still work.

## R12 — Pages and components

**Decision.** One page, `/portfolio`, with the design's three tabs (class diagram §2d), its
own `loading.tsx` (a skeleton in the page's shape) and `error.tsx` ("The portfolio could not
load." with "Try again"), and Portfolio as the fifth primary navigation item. New
components:

- server: `PortfolioOverview`, `HoldingsTable` (with each holding's breakdown, R10),
  `LiquidationSection`, `InvestmentTable`, `BrokerFeesTable`, and the chart
  `SegmentedBar` in `app/ui/charts/`;
- client: `InvestmentForm` (in a `Dialog`, tabs Deposit, Buy, Sell, Withdrawal),
  `BrokerFeesForm`, and the small components that open them from the server-rendered page,
  as `AccountButton` does on the Accounts page: `RecordInvestmentButton` ("Record a
  transaction" in the header on every tab, and in the "No investments recorded yet" empty
  state), `BrokerButton` ("Add a broker" on the Brokers and fees tab and in the "Start with
  your broker" empty state, and "Edit fees" on each broker), and `InvestmentRowActions` (Edit,
  and Remove through `ConfirmDialog`).

Wording comes from pure functions in `app/lib/portfolio-labels.ts`, each tested.

**Rationale.** Constitution III (server-rendered charts, client components only where the
browser is needed, every page with loading, empty, and error states) and FR-022a.

## R13 — Dates

**Decision.** `localDate` is `yyyy-mm-dd` and must be on or before `clock.today()` (Costa
Rica). The Zod schema checks the format; the service checks the date against the clock,
on record and on correction. The form defaults to today in Costa Rica time.

**Rationale.** Specify's clarification Q4.

## R14 — Asset class of a holding

**Decision.** The first buy sets the holding's `assetClass`. A later buy whose `assetClass`
differs is refused with a `ValidationError`; a sell takes the holding's class and ignores any
sent. On the form, once broker and ticker match a holding, the class is shown and disabled.

**Rationale.** Specify's clarification Q3; the class picks the buy and sell fee.

## R15 — Broker names

**Decision.** A broker's name is trimmed, 1 to 40 characters. Two brokers may share a name;
nothing in the spec forbids it, and they are told apart by their fees.

**Rationale.** Clarify left broker names as a low-impact outstanding item. The budget rule
(unique, ignoring case) would add behavior no story asks for.

## R16 — Spending stays untouched

**Decision.** `InvestmentService` writes only to `InvestmentTransactions` and to the
`HOLDING#`, `CASH#`, and `MONTH#…#INV` items. It never calls `TransactionService` or the
rollup planner. A test asserts that recording, correcting, and removing investment
transactions leaves every `MONTH#…#TOTAL`, `CAT#`, `TAG#`, `SLICE#`, and `CURRENCY#` item
unchanged.

**Rationale.** FR-012. A bank transfer to the broker is already a `transfer` in the bank's
own transactions (class diagram §1a), which spending excludes.

## R17 — Outbound calls

**Decision.** The Yahoo price provider is the only new outbound call, and it sends only a
ticker. If feature 006's outbound-calls test (006 research R9) exists when this feature is
built, `api/src/prices/yahoo-chart-price-provider.ts` is added to its allowed list. No
dependency is added.

**Rationale.** Feature 006 is built first (constitution V), and its test fails on a new
`fetch` outside the list.

## R18 — Logging

**Decision.** Price refreshes log the ticker, the provider, the HTTP status, and the error
code. Investment writes log the transaction id and type. Nothing logs units, prices, amounts,
fees, or broker names.

**Rationale.** Constitution VII and class diagram §10b, "Logs name the ticker, the provider,
the HTTP status, and the error code, never amounts".
