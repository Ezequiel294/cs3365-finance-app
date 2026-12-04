# Implementation Plan: Investments and Net Worth

**Branch**: `feature/007-investments-and-net-worth` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/007-investments-and-net-worth/spec.md`

## Summary

Feature 007 builds 07-S01 to 07-S05 and 07-S07 on one new page, Portfolio. The user records
deposits, buys, sells, and withdrawals at their brokers by hand; each broker has six fees
that suggest every commission; holdings are valued at shared market prices that refresh
when the page opens; and the page says what selling everything today would bring to the
bank, with every deduction itemised. Nothing of this feature exists yet: the
`InvestmentTransactions` table, its services, routes, and the page are all new.

The approach is the design's module 07 (class diagram §10, the 07 sequences) with four
changes the spec forced. Units are hundred-millionths (`quantityE8`) rather than millionths
(research R2). Every write that touches a buy or a sell replays the holding from its trades
in date order and writes it as a whole, with a `version` condition, so a back-dated sale is
checked against what was held on its date (R3). The monthly investment rollup drops its
realized gain, which a back-dated trade would change in other months (R4). And the page reads
the valuation before the selling estimate, so prices are refreshed once and both show the
same market time (R7). Removing a transaction (07-S07) is the same replay without the
removed trade (R9), and each holding's cost and gain open to the steps of that replay (R10).

Prices come from Yahoo Finance; the design's Twelve Data fallback is left out, since its key
cannot exist in this account and it has no market time (R6). A refresh is claimed with a conditional write, budgeted to 7 seconds per
request, and paused after a failure, so a price source that is down degrades the page to
last known prices within SC-005's 10 seconds and never blocks recording (R7).

## Technical Context

**Language/Version**: TypeScript 5 on Node.js 24, as features 001 to 006.

**Primary Dependencies**: 001's to 006's (Next.js 16.4, React 19.3, Tailwind CSS 4, Zod,
Powertools event handler and logger, AWS SDK v3 `lib-dynamodb`, `ulid`, `aws-cdk-lib`,
`cdk-nextjs`). No new dependency: the price provider uses the global `fetch` with an abort
deadline, as `BccrRateProvider` does.

**Storage**: A new `InvestmentTransactions` table, with no secondary index (R1). New
items in existing tables: `BROKER#` in `Reference`; `HOLDING#`, `CASH#`, `MONTH#…#INV`, and
the global `PRICE#` in `Aggregates`, which gains a TTL attribute for the prices
([data-model.md](data-model.md)).

**Testing**: Vitest with `aws-sdk-client-mock` (001-R16), and mocked `fetch` for the price
provider (constitution IV). Unit tests for `shared/fees.ts`, `shared/units.ts`,
`HoldingCalculator`, `InvestmentService`, `BrokerService`, `PriceClient`, the Yahoo provider,
`ValuationService`, the three routers, `portfolio-labels.ts`, and the `infra`
synth assertions. The scenarios are checked on the deployed app
([quickstart.md](quickstart.md)).

**Target Platform**: AWS `us-east-2` (CloudFront global), phone and desktop browsers down to
360 px.

**Project Type**: Web application: Next.js front end, serverless API, CDK infrastructure
(001's layout).

**Performance Goals**: Saving a transaction confirmed within 1 second (SC-001): one query of
the holding's trades and one `TransactWriteItems`. Revaluing 100 holdings within 1 second of
their prices (SC-006): integer arithmetic over one query of `HOLDING#` and one of `INV#`.
With the price source down, Portfolio within 10 seconds (SC-005): a 7-second refresh budget
and a 2-minute pause after a failure (R7).

**Constraints**: 001's to 006's (AWS services and naming of `docs/aws-environment.md`, no
Docker, no physical names, no `AWS::SSM::Parameter`, no logging of amounts), plus: no
scheduler, so prices refresh when read (R7); no SSM parameter may be created, so no price
provider that needs a key is used (R6); a `TransactWriteItems` holds at most 100 items, and a
trade write needs at most six (R3).

**Scale/Scope**: The team and test accounts: a few brokers, up to about 100 holdings, a few
hundred investment transactions per user. 6 user stories; 11 routes; 1 new page with 3 tabs;
1 new table.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-research | Post-design |
|---|---|---|
| I. Every requirement traces to a 1-pager story | Pass. 07-S01 to 07-S05 keep their IDs; 07-S06 removed by `requirements-changes.md`; 07-S07 and the other departures recorded there ("Removing an investment transaction (07-S07)", "Cost of a holding (07-S04)", "Price freshness (07-S02)", "Rounding (07)") | Pass. Each decision traces to a story or a clarification: R2 to FR-004 and Q1 of specify, R3 to Q1 of clarify, R5 to Q2, R13 to Q4, R14 to Q3, R10 to FR-039 |
| II. Behavior in the spec, structure in the plan | Pass. Tables, items, routes, and providers appear only in plan artifacts | Pass |
| III. The stack and the diagrams are fixed | Pass. Only services the account allows: a DynamoDB table, a TTL attribute, outbound HTTPS from a Lambda outside a VPC (as BCCR) | Pass, provided the diagram updates below land in this pull request. Charts are server-rendered SVG (`SegmentedBar` is new); client components are only the two forms, the two buttons that open them, and the row actions; every write goes through a Server Action |
| IV. Test-first; each story phase leaves the app working | Pass by plan: each story phase starts with failing tests; the price provider is tested with mocked responses, never live | Pass |
| V. Nothing built ahead of need | Pass. No net worth figure (07-S06 removed), no broker deletion, no scheduled refresh | Pass. The Twelve Data fallback is left out: its key cannot exist in this account, so it could neither run nor be checked (R6); each table, route, and component is introduced in the first story phase that uses it |
| VI. Money is described honestly | Pass. Integer cents, units, and price millionths; the selling estimate is net of the sell and withdrawal fees; no advice, no projection | Pass. Converting a foreign quote to dollars values a holding and is never stored as a transaction amount; investment writes never touch spending rollups (R16) |
| VII. Secrets and user data stay protected | Pass. No secret is added: the price source needs no key | Pass. Every user item under `USER#<sub>`; `PRICE#` items hold no user data; logs carry tickers and codes only (R18) |

No violations, so Complexity Tracking is empty.

## Diagram updates required in this pull request

Constitution III: these structural decisions differ from, or add to, `docs/diagrams/`, and
every changed Mermaid block must render (process §8, as each feature's T006 checks).

| Diagram | Change | Source |
|---|---|---|
| `class-diagram.md` | §1b: `quantityMicro` → `quantityE8` on `InvestmentTransaction` and `Holding`; `InvestmentTransaction` gains `createdAt`; `InvestmentMonthRollup` loses `realizedGainCents`; the "Prices" note says `PK = PRICE#<ticker>`, `SK = LATEST`. §2a: `InvestmentActions` gains `removeInvestment(id, version)`. §2c: `HoldingsTable` gains the per-holding breakdown; the client components `RecordInvestmentButton` (opens `InvestmentForm`), `BrokerButton` (opens `BrokerFeesForm`, empty or for one broker), and `InvestmentRowActions` (Edit, Remove). §2d Portfolio: the reads (valuation, then liquidation), the holding breakdown and its wording, Remove and its confirmation on the Transactions tab, the asset class fixed on the form, the date limit, the error state. §3a: `InvestmentsRouter` gains `DELETE /api/investments/transactions/{id}?version=n`; `SaleTooLargeError` in the error hierarchy; request bodies use `quantityE8` and define `InvestmentChanges`. §3c: `InvestmentTxRepository` replaces `listByTicker` with `listTrades(userId, brokerId, ticker)` (consistent query) and gains `listAll(userId)`, `deleteItem`, and the moved-date put/delete; `DynamoStore.query` gains a `consistent` option; `AggregateRepository` gains `holdingItem`, `deleteHoldingItem`, `cashDelta`, `investMonthDelta`, `getPrices`, `putPrice`, `markPriceFailure`, `claimPriceRefresh`; `getInvestmentMonths` stays. §10a: `InvestmentService.remove`; `HoldingCalculator` becomes `replay(trades) → {holding, steps}` (throws `SaleTooLargeError`), `cashDelta(tx)`, and `monthDelta(tx)`, with `applyBuy` and `applySell` private steps of the replay and `SellResult` folded into the steps; every buy or sell write replays the holding (buys before sells on one date) and refuses a sale larger than the units held on its date; the fee on a correction (R5). §10b: the value formula with `quantityE8 ÷ 10¹²`; the refresh claim, 7-second budget, and 2-minute pause; a price over 30 days old is missing; `HoldingValue.trades`; `PriceClient.cached(tickers)`, which `liquidation` uses instead of `value`, so only the valuation refreshes; `TwelveDataPriceProvider`, `FallbackPriceProvider`, `ParameterStore`, and their notes removed, `YahooChartPriceProvider` the one `MarketPriceProvider`. §3b: `Config.twelveDataKeyParam` and its note removed | R2–R5, R7, R9–R11, R14 |
| `sequences/07-investments-and-net-worth.md` | Intro: `quantityE8` (8 decimals); holdings written as a whole from a replay; `MONTH#…#INV` without realized gain. 07-S01: quantities in `quantityE8` (`65330000`); the replay on the first save as well as on the correction, reading the trades with a consistent query of `INV#` (filter broker and ticker) in place of "Query ticker GSI"; a back-dated sale refused. 07-S02: the value formula, the claim and budget; the `FallbackPriceProvider` and `Twelve Data API` participants, the Twelve Data branch, and the note on its SSM key removed. 07-S02a: valuation then liquidation, brokers and flows in parallel with both; the page's error state. 07-S04: `quantityE8 271234` for the BTC buy. 07-S05: `liquidation` reads the cached prices (`PriceClient.cached`) in place of "value(userId), as in 07-S02". A new **07-S07 — Remove an investment transaction** diagram, with the confirmation, the replay, the refused removal naming the sale, and the success | R2–R4, R7, R9 |
| `sequences/README.md` | Index: 07-S07 "Remove an investment transaction (backlog feature change on 07-S01)". Keys: `InvestmentTx` loses its GSI **ticker** (trades are read with a consistent query of `INV#`); `#INV` sums; `PRICE#<ticker>` with `SK = LATEST` | R1, R4, R9 |
| `architecture.md` | The Data stack note: feature 007 adds `InvestmentTransactions` (without an index) and the TTL on `Aggregates`. The price APIs box and the SSM box lose Twelve Data; the market price note drops Twelve Data and gains the refresh budget and pause | R1, R6, R7 |
| `context.md` | The market price feed: Yahoo Finance only (the diagram's box and the table row) | R6 |
| `sequences/README.md` (notes) | "Market prices come from the Yahoo Finance chart API (no key)", without the Twelve Data fallback | R6 |

`requirements-changes.md`, "Market prices (07)", records the fallback's removal in the same
commit as R6.

## Project Structure

### Documentation (this feature)

```text
specs/007-investments-and-net-worth/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── api.md           # Routes, schemas, Server Actions, the Portfolio page
├── checklists/
│   └── requirements.md  # from /speckit-specify
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

Paths are 001's layout ([001 plan](../001-accounts-and-transaction-ingestion/plan.md#source-code-repository-root));
only new and changed files are listed.

```text
shared/
├── fees.ts              # new: fee, grossUp, suggest, explain, parsePercent (R5)
├── units.ts             # new: parseUnits, formatUnits (R2)
├── money.ts             # + roundHalfEven (number and BigInt)
├── types.ts             # + investment, broker, holding, price, valuation, liquidation shapes
└── schemas/investment.ts  # new: Fee, FeeSchedule, NewBroker, BrokerFees,
                           #   NewInvestmentTransaction, InvestmentChanges
app/
├── (app)/
│   ├── ReviewNavSlot.tsx            # + Portfolio as the fifth primary item
│   └── portfolio/
│       ├── page.tsx                 # tabs; reads (R7); empty states
│       ├── loading.tsx, error.tsx
│       ├── PortfolioOverview.tsx    # tiles, What I hold, Value against what I paid, flows
│       ├── HoldingsTable.tsx        # + each holding's breakdown (R10)
│       ├── LiquidationSection.tsx
│       ├── InvestmentTable.tsx
│       ├── RecordInvestmentButton.tsx # client: opens InvestmentForm (header, empty state)
│       ├── BrokerButton.tsx         # client: Add a broker / Edit fees, opens BrokerFeesForm
│       ├── InvestmentRowActions.tsx # client: Edit, Remove (ConfirmDialog)
│       ├── InvestmentForm.tsx       # client: Deposit / Buy / Sell / Withdrawal
│       ├── BrokerFeesTable.tsx
│       └── BrokerFeesForm.tsx       # client
├── actions/investments.ts           # the Server Actions of the contract
├── lib/portfolio-labels.ts          # + test: the wording table
├── lib/portfolio-loader.ts          # + test: valuation before liquidation, the rest in parallel (R7)
├── lib/segments.ts                  # + test: the parts of a SegmentedBar
└── ui/charts/SegmentedBar.tsx       # new chart (class diagram §2b)
api/
├── src/
│   ├── investments/holding-calculator.ts  # replay, steps, cash and month deltas (R3, R4, R10)
│   ├── prices/
│   │   ├── price-client.ts               # cache, claim, budget, pauses, toUsd (R7)
│   │   ├── market-price-provider.ts      # the interface and PriceError
│   │   └── yahoo-chart-price-provider.ts
│   ├── services/
│   │   ├── investment-service.ts         # record, correct, remove, list, monthlyFlows
│   │   ├── broker-service.ts
│   │   └── valuation-service.ts          # value, liquidation, quote
│   ├── repositories/
│   │   ├── investment-tx-repository.ts   # new: listTrades and get with consistent reads (R1)
│   │   ├── dynamo-store.ts               # query: + consistent option
│   │   ├── aggregate-repository.ts       # + holdings, cash, investment months, prices
│   │   ├── reference-repository.ts       # + brokers
│   │   └── keys.ts                       # + inv, holding, cash, investMonth, price, broker
│   ├── routers/investments.ts, brokers.ts, portfolio.ts   # new
│   ├── handlers/api.ts                   # + the three routers
│   ├── errors.ts                         # + SaleTooLargeError, PriceUnavailableError
│   ├── config.ts                         # + investmentTxTable (env INVESTMENT_TX_TABLE), as §3b
│   └── factory.ts                        # + the new services and the price provider
└── test/
    ├── helpers/fake-investments.ts, fake-prices.ts
    └── unit/                             # one file per class above; the price tests in unit/prices/
infra/
├── lib/data-stack.ts    # + InvestmentTransactions (no GSI); Aggregates TTL 'ttl'
├── lib/api-stack.ts     # + table env and grant
└── test/synth.test.ts   # + the assertions of quickstart §1
```

**Structure Decision**: 001's layout (`app/`, `shared/`, `api/src/`, `infra/`). The fee
arithmetic goes in `shared/` because the form and the API must compute the same fee
(FR-029). The replay is its own class, `HoldingCalculator`, because record, correct, remove,
and the valuation's breakdown all use it. The price code gets its own folder, as `fx/` did
for the exchange rate, since it holds the only outbound calls of the feature.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R18, every unknown resolved.
- [data-model.md](data-model.md): the new table, the new items, the derived shapes, and the
  state transitions.
- [contracts/api.md](contracts/api.md): the request schemas, routes, Server Actions, and the
  Portfolio page with its added wording.
- [quickstart.md](quickstart.md): tests, deploy, and the stories' scenarios on the deployed
  app.

## Complexity Tracking

No constitution violations to justify.
