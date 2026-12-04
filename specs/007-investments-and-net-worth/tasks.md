---

description: "Task list for feature 007: Investments and Net Worth"
---

# Tasks: Investments and Net Worth

**Input**: Design documents from `/specs/007-investments-and-net-worth/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Required. Constitution IV makes tests first non-negotiable: in every story phase the
test tasks come first and MUST fail before the story's implementation tasks run. DynamoDB is
mocked with `aws-sdk-client-mock` (001-R16) and the price source with a mocked `fetch`; no test
touches AWS or Yahoo.

**Organization**: One phase per user story, in the spec's priority order: US1 = 07-S01, US2 =
07-S02, US3 = 07-S03, US4 = 07-S04, US5 = 07-S05, US6 = 07-S07. Test tasks name the spec
scenarios they cover as "S<story>.<scenario>" (for example S1.9 = Story 1, scenario 9), and the
edge cases as "EC".

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to
- Field rules are cited as `data-model.md Entity.field`; routes and wording come from
  contracts/api.md, and other wording from class diagram §2d Portfolio, unless the task says
  otherwise

## Path Conventions

001's layout (001 plan.md): Next.js app at the root (`app/`), shared code in `shared/` with
its tests beside it, API in `api/src/` with tests in `api/test/`, CDK in `infra/`. App tests
run in the `app/lib` Vitest project, so the page's logic lives in `app/lib/` as pure functions.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Bring the design documents in line with the plan before any code
(`process.md` §5, §7).

- [X] T001 [P] Update `docs/diagrams/class-diagram.md` with every class-diagram item of plan.md "Diagram updates required": §1b (`quantityE8`, `createdAt`, no `realizedGainCents` on `InvestmentMonthRollup`, `PRICE#<ticker>` / `LATEST`), §2a (`removeInvestment`), §2c (`HoldingsTable` breakdown, `RecordInvestmentButton`, `BrokerButton`, `InvestmentRowActions`), §2d Portfolio (the reads, the breakdown and its wording, Remove and its confirmation, the fixed asset class, the date limit, the error state, the withdrawal and sale toasts of contracts/api.md), §3a (the `DELETE` route, `SaleTooLargeError`, `quantityE8`, `InvestmentChanges`), §3b (no `twelveDataKeyParam`), §3c (`listTrades`, `listAll`, `deleteItem`, `DynamoStore.query` `consistent`, the `AggregateRepository` methods), §10a (`InvestmentService.remove`, `HoldingCalculator`'s new shape, the replay rule, the fee on a correction), §10b (`quantityE8 ÷ 10¹²`, the claim, budget, and pause, the 30-day rule, `HoldingValue.trades`, Twelve Data and the fallback removed)
- [X] T002 [P] Update `docs/diagrams/sequences/07-investments-and-net-worth.md` per plan.md: the intro, 07-S01 (quantities, the replay on every trade write reading `INV#` with a consistent query, a back-dated sale refused), 07-S02 (value formula, claim and budget, no Twelve Data participants or branch), 07-S02a (valuation then liquidation, the error state), 07-S04 (`quantityE8 271234`), and a new **07-S07 — Remove an investment transaction** diagram with the confirmation, the replay, the refused removal naming the sale, and the success
- [X] T003 [P] Update `docs/diagrams/sequences/README.md`: the index row for 07-S07, the `InvestmentTx` keys without the **ticker** index, the `#INV` sums, `PRICE#<ticker>` with `SK = LATEST`, and the market prices note without Twelve Data
- [X] T004 [P] Update `docs/diagrams/architecture.md` (the Data stack note: `InvestmentTransactions` without an index and the TTL on `Aggregates`; the price APIs and SSM boxes and the market price note without Twelve Data, with the refresh budget and pause) and `docs/diagrams/context.md` (the market price feed: Yahoo Finance only, in the diagram and the table) (research R1, R6, R7)
- [X] T005 Parse every Mermaid block changed by T001–T004 in `docs/diagrams/` with a scratch validator outside the repository (`mermaid@11` and `jsdom` from `https://registry.npmjs.org/`, running `mermaid.parse` on each block) and fix any syntax error (constitution, Definition of Done)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Features 001 to 006 already hold sign-in, the API shell, the UI kit, and the
tables this feature adds items to. US1 builds everything else it needs, so this phase only
confirms the baseline (constitution V).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T006 Confirm feature 006's baseline: its tasks are checked, `npm test` and `npm run typecheck` pass on this branch, the 006 stacks are deployed, and `api/test/unit/outbound-calls.test.ts` exists (006 research R9); record the baseline commit in `specs/007-investments-and-net-worth/demo.md`

**Checkpoint**: Foundation ready; user story work can begin

---

## Phase 3: User Story 1 - 07-S01 Record what I hold (Priority: P1) 🎯 MVP

**Goal**: Add a broker by name, record buys and sells by hand with units to 8 decimals, look up
a ticker's name and price, see each holding's units and cost and each broker's cash, and
correct a trade, with every buy or sell write replaying the holding and refusing a sale larger
than what was held on its date. The write also adds each transaction's monthly sums
(`MONTH#<yyyy-mm>#INV`), although only US4's chart reads them: they belong to the
transaction's one `TransactWriteItems`, and adding them later would leave earlier
transactions out of the monthly figures (research R4).

**Independent Test**: With no brokers, open Portfolio, add a broker, record a buy of 0.6533
units of VT, see the holding with its units, broker, and cost; correct the units to 0.6534;
record a sale of part of it; and see a back-dated sale refused (quickstart.md §3 rows 1, 5, 8,
14–16, 19, with a broker added without fees).

### Tests for User Story 1 ⚠️

> Write these first, and see each one fail before the phase's implementation tasks run
> (constitution IV).

- [X] T007 [P] [US1] Write `shared/units.test.ts`: `parseUnits` turns "0.6533" into 65330000 and "0.00271234" into 271234 exactly, refuses a 9th decimal, a negative, and more than 9 × 10¹⁵; `formatUnits` drops trailing zeros (S1.5, FR-004, SC-008; research R2; `data-model.md` InvestmentTransaction.quantityE8)
- [X] T008 [P] [US1] Extend `shared/money.test.ts` with `roundHalfEven` for numbers and `BigInt` (2.5 → 2, 3.5 → 4, negatives), and write `shared/fees.test.ts` for `fee({flatCents, percentBps}, base)`: flat plus percentage of the base, rounded half to even once (FR-024, SC-002; research R5; `data-model.md` Broker.fees)
- [X] T009 [P] [US1] Write `shared/schemas/investment.test.ts` for the `BUY` and `SELL` arms of `NewInvestmentTransaction` (ticker trimmed, upper-cased, `/` → `-`; `quantityE8` and `grossCents` bounds; `commissionCents` optional), `InvestmentChanges` (at least one field besides `version`), and `NewBroker` (name trimmed, 1 to 40 characters; fees default to zero) (FR-001, FR-002, FR-009; contracts/api.md "Request schemas"; `data-model.md` InvestmentTransaction.ticker, InvestmentTransaction.quantityE8, InvestmentTransaction.grossCents, InvestmentTransaction.commissionCents, Broker.name)
- [X] T010 [P] [US1] Write `api/test/unit/holding-calculator.test.ts`: `replay` applies buys (units, gross + fee of cost) and sells (`roundHalfEven(costBasis × sold ÷ quantity)` removed, gain = gross − fee − cost removed) in date order, buys before sells on one date, then by id; a sale larger than the units held on its date throws `SaleTooLargeError` with the sale's id, date, and units, even when today's units would cover it; average cost is exact at 9 × 10¹⁵ units (`BigInt`); the steps add up to the cost and realized gain; `cashDelta` and `monthDelta` of a buy and a sell (S1.6–S1.9, FR-003, FR-005, FR-006; research R3, R4; `data-model.md` Holding.quantityE8, Holding.costBasisCents, Holding.realizedGainCents)
- [X] T011 [P] [US1] Extend `api/test/unit/dynamo-store.test.ts`: `query(table, cond, {consistent: true})` sends `ConsistentRead: true` and a query without it does not (research R1)
- [X] T012 [P] [US1] Write `api/test/unit/investment-tx-repository.test.ts`: items under `USER#<sub>` with `SK = INV#<localDate>#<id>`; `listTrades(userId, brokerId, ticker)` and `get(userId, id)` are consistent queries of `INV#` filtered to the broker and ticker, or to the id; `listAll` returns newest first; `putItem` refuses an existing key; `updateItem` and `deleteItem` carry the `version` condition; a moved date gives a delete of the old key and a put of the new one (research R1; `data-model.md` InvestmentTransaction.localDate, InvestmentTransaction.version)
- [X] T013 [P] [US1] Write `api/test/unit/aggregate-repository.investments.test.ts`: `getHolding` reads `HOLDING#<brokerId>#<ticker>` with `ConsistentRead`; `holdingItem` is a whole `Put` of it conditioned on the stored `version` (or on no item for a first buy); `deleteHoldingItem`; `cashDelta` and `investMonthDelta` are `ADD` updates of `CASH#<brokerId>` and `MONTH#<yyyy-mm>#INV`; `getHoldings` and `getCash` query the user's partition; `getPrice` and `putPrice` read and write `PK = PRICE#<ticker>`, `SK = LATEST` with `ttl` 30 days ahead (research R3, R4, R7; `data-model.md` Holding.version, Broker cash `balanceCents`, Investment month, Price.ttl)
- [X] T014 [P] [US1] Write `api/test/unit/broker-service.test.ts` and `api/test/unit/reference-repository.brokers.test.ts` (new; there is no reference repository test yet): `create(userId, name)` stores `BROKER#<id>` with every fee `{0, 0}` and `version` 1; `list` returns the user's brokers by name; another user's brokers are never read (S1.1, FR-001, FR-043; `data-model.md` Broker.name, Broker.version)
- [X] T015 [P] [US1] Write `api/test/unit/investment-service.test.ts` with fake repositories: recording a `BUY` and a `SELL` writes the transaction, the replayed holding, the cash delta, and the month delta in one `TransactWriteItems`; an omitted fee is derived from the broker's (zero) schedule and stored as `rule`, a typed fee is stored as `manual`; an unknown broker is `NotFoundError`; a date after today's Costa Rica date is a `ValidationError` on record and on correct; a buy with another asset class than the holding's is a `ValidationError`, and a sale takes the holding's class; a sale larger than the units on its date is `SaleTooLargeError`; correcting date, units, gross, or fee replays the holding, a moved date moves the item, and a correction that would make a later sale too large is refused; a holding `version` conflict is replayed once, then `ConflictError`; a stale transaction `version` is `ConflictError`; recording, correcting, and adding a broker never call the price client, so they work while the price source is down; no write touches a `MONTH#…#TOTAL`, `CAT#`, `TAG#`, `SLICE#`, or `CURRENCY#` item (S1.2, S1.6–S1.10, S1.11, FR-002, FR-003, FR-005–FR-013, EC; research R3, R13, R14, R16; `data-model.md` InvestmentTransaction.brokerId, InvestmentTransaction.type, InvestmentTransaction.localDate, InvestmentTransaction.assetClass, InvestmentTransaction.commissionSource, Holding.assetClass)
- [X] T016 [P] [US1] Write `api/test/unit/prices/yahoo-chart-price-provider.test.ts` with a mocked `fetch`: the request URL encodes the symbol, sends `User-Agent: Mozilla/5.0`, and aborts after 4 s; a `200` gives price, currency, market time, instrument type, and name; `404`, and a `200` whose result has no `regularMarketPrice` (a symbol Yahoo lists without a quote, such as VTX), are `NOT_FOUND`; `429`, `5xx`, a timeout, and a body with no result or that is not JSON are `UNAVAILABLE` (S1.3, S1.4; research R6)
- [X] T017 [P] [US1] Write `api/test/unit/prices/price-client.quote.test.ts`: `quote` uses a cached price under 15 minutes old without a call, refreshes an older one and puts the item, sets `assetClass` `CRYPTO` for `CRYPTOCURRENCY` and `SECURITY` otherwise, converts a CAD quote with `USDCAD=X` (cached as its own item) and a `GBp` quote after dividing by 100, gives `UNSUPPORTED_CURRENCY` without a pair, asks a `NOT_FOUND` ticker again at most once an hour, and computes `priceMicros` as `Math.round(price × 10⁶)` (S1.3, S1.4; research R6, R7; `data-model.md` Price.priceMicros, Price.nativePrice, Price.nativeCurrency, Price.fxRate, Price.marketTime, Price.retrievedAt, Price.lastError)
- [X] T018 [P] [US1] Write `api/test/unit/investments-router.test.ts` (`POST` and `GET /api/investments/transactions`, `PATCH /api/investments/transactions/{id}`), `brokers-router.test.ts` (`GET`, `POST /api/brokers`), and `portfolio-router.test.ts` (`GET /api/portfolio/quote`: `200`, `400` without a ticker, `404` "No instrument {ticker} on Yahoo Finance", `503`; `GET /api/portfolio/valuation` returning holdings, units, cost, and cash, and not a holding whose units are zero after a sale of every unit): status codes and bodies of contracts/api.md "Routes", including `409 SALE_TOO_LARGE` with `sale`, and every route needing the user's token (FR-011, FR-043)
- [X] T019 [P] [US1] Write `app/lib/portfolio-labels.test.ts` for the US1 lines: the two empty states, the ticker hint, units shown with `formatUnits`, the negative cash banner, the buy saved toast, "Sale too large", "Future date", "Asset class fixed", the page error, and the nav item (S1.1, S2.9, S2.11; contracts/api.md "Wording added"; class diagram §2d Portfolio)
- [X] T020 [P] [US1] Extend `infra/test/synth.test.ts`: an `InvestmentTransactions` table (`PK`/`SK`, on-demand, PITR, `RETAIN`, no global secondary index); `Aggregates` with `TimeToLiveSpecification` on `ttl`; `ApiFn` with `INVESTMENT_TX_TABLE` and read and write on the new table; no new `ssm:` permission; still no `AWS::SSM::Parameter` (research R1, R6, R7)
- [X] T021 [P] [US1] Add `api/src/prices/yahoo-chart-price-provider.ts` to the allowed list of `api/test/unit/outbound-calls.test.ts` and see the test fail until the provider exists with its `fetch` (research R17)

### Implementation for User Story 1

- [X] T022 [P] [US1] In `infra/lib/data-stack.ts`, add the `InvestmentTransactions` table (no index) and `timeToLiveAttribute: 'ttl'` on `Aggregates`; in `infra/lib/api-stack.ts` and `infra/lib/app.ts`, pass the table to the Api stack, add `INVESTMENT_TX_TABLE` to `ApiFn` and grant it read and write (research R1, R7)
- [X] T023 [P] [US1] Add `shared/units.ts`, `roundHalfEven` to `shared/money.ts`, `shared/fees.ts` with `fee`, the investment, broker, holding, price, and valuation types to `shared/types.ts`, and `shared/schemas/investment.ts` with `Fee`, `FeeSchedule`, `NewBroker`, the `BUY` and `SELL` arms of `NewInvestmentTransaction`, and `InvestmentChanges` (`data-model.md` InvestmentTransaction, Broker, Holding, Price; contracts/api.md "Request schemas"; FR-042) Fields: `data-model.md` InvestmentTransaction.type, InvestmentTransaction.brokerId, InvestmentTransaction.localDate, InvestmentTransaction.ticker, InvestmentTransaction.assetClass, InvestmentTransaction.quantityE8, InvestmentTransaction.grossCents, InvestmentTransaction.commissionCents, InvestmentTransaction.commissionSource, InvestmentTransaction.version, Broker.name, Broker.fees, Broker.version, Holding.quantityE8, Holding.costBasisCents, Holding.realizedGainCents, Price.priceMicros, Price.marketTime, Price.retrievedAt, Price.lastError.
- [X] T024 [P] [US1] Add `SaleTooLargeError` (a `ConflictError` with `code` `SALE_TOO_LARGE` and `extra.sale`) and `PriceUnavailableError` (503) to `api/src/errors.ts`, `investmentTxTable` to `api/src/config.ts`, and the `inv`, `holding`, `cash`, `investMonth`, `price`, and `broker` keys to `api/src/repositories/keys.ts` (research R11)
- [X] T025 [P] [US1] Give `DynamoStore.query` a `consistent` option in `api/src/repositories/dynamo-store.ts` (research R1)
- [X] T026 [US1] Implement `api/src/repositories/investment-tx-repository.ts` (depends on T024, T025; research R1) Fields: `data-model.md` InvestmentTransaction.id, InvestmentTransaction.localDate, InvestmentTransaction.version, InvestmentTransaction.createdAt.
- [X] T027 [US1] In `api/src/repositories/aggregate-repository.ts`, add `holdingItem`, `deleteHoldingItem`, `cashDelta`, `investMonthDelta`, `getHoldings`, `getCash`, `getPrice`, and `putPrice`; in `api/src/repositories/reference-repository.ts`, add the broker reads and writes (depends on T024) Fields: `data-model.md` Holding.assetClass, Holding.quantityE8, Holding.costBasisCents, Holding.realizedGainCents, Holding.version, Broker cash.balanceCents, Price.priceMicros, Price.marketTime, Price.retrievedAt, Price.ttl, Broker.id, Broker.name, Broker.fees, Broker.version.
- [X] T028 [P] [US1] Implement `api/src/investments/holding-calculator.ts`: `replay(trades) → {holding, steps}`, `cashDelta(tx)`, `monthDelta(tx)` (depends on T023, T024; research R3, R4, R10) Fields: `data-model.md` Holding.assetClass, Holding.quantityE8, Holding.costBasisCents, Holding.realizedGainCents, Holding.name, Investment month.month, Investment month.boughtCents, Investment month.soldCents.
- [X] T029 [US1] Implement `api/src/services/broker-service.ts` with `create` and `list` (depends on T027) Fields: `data-model.md` Broker.id, Broker.name, Broker.fees, Broker.version.
- [X] T030 [P] [US1] Implement `api/src/prices/market-price-provider.ts` (the interface and `PriceError`) and `api/src/prices/yahoo-chart-price-provider.ts` (research R6)
- [X] T031 [US1] Implement `api/src/prices/price-client.ts` with `quote(ticker)` and `toUsd` (depends on T027, T030; research R6, R7) Fields: `data-model.md` Price.priceMicros, Price.nativePrice, Price.nativeCurrency, Price.fxRate, Price.instrumentType, Price.marketTime, Price.retrievedAt, Price.lastAttemptAt, Price.lastError, Price.ttl, Price.name, Price.provider.
- [X] T032 [US1] Implement `api/src/services/investment-service.ts` with `record`, `correct`, and `list` for buys and sells, the replay of research R3, one retry on a holding `version` conflict, and logs with the transaction id and type only (depends on T026–T029; research R3, R5, R13, R14, R16, R18) Fields: `data-model.md` InvestmentTransaction.id, InvestmentTransaction.brokerId, InvestmentTransaction.type, InvestmentTransaction.localDate, InvestmentTransaction.assetClass, InvestmentTransaction.commissionCents, InvestmentTransaction.commissionSource, InvestmentTransaction.version, InvestmentTransaction.name, Holding.assetClass, Holding.version.
- [X] T033 [US1] Implement `api/src/services/valuation-service.ts` with `quote` and a first `value` that returns the holdings with units above zero (units, cost, broker name) and each broker's cash, with no price yet (depends on T027, T031)
- [X] T034 [US1] Add `api/src/routers/investments.ts`, `brokers.ts`, and `portfolio.ts` with the US1 routes of T018, include them in `api/src/handlers/api.ts`, and add `investmentService`, `brokerService`, `valuationService`, and `priceClient` to `api/src/factory.ts` (depends on T029, T032, T033)
- [X] T035 [P] [US1] Implement the US1 functions of `app/lib/portfolio-labels.ts` (contracts/api.md "Wording added")
- [X] T036 [US1] Add `app/actions/investments.ts` with `listBrokers`, `createBroker`, `listInvestments`, `recordInvestment`, `correctInvestment`, `quote`, and `getValuation`, each write revalidating `/portfolio` (contracts/api.md "Server Actions")
- [X] T037 [US1] Add Portfolio as the fifth primary item in `app/(app)/ReviewNavSlot.tsx`; add `app/(app)/portfolio/page.tsx` with the three tabs, the two empty states, the Overview's `app/(app)/portfolio/HoldingsTable.tsx` (holding, broker, units, paid, and a cash row per broker), the negative cash banner, and the Transactions tab's `app/(app)/portfolio/InvestmentTable.tsx` (date, type, broker, holding, units, amount, fee with "edited" for `manual`), plus `loading.tsx` (skeleton in the page's shape) and `error.tsx` ("The portfolio could not load." with "Try again") (S1.1, S1.2, S1.11, S2.9, S2.11, FR-010, FR-022a)
- [X] T038 [US1] Add the client components `RecordInvestmentButton.tsx`, `InvestmentForm.tsx` (Buy and Sell tabs; ticker lookup on leaving the field with name, type, price, asset class pre-selected, and the gross pre-filled; the asset class shown and disabled when the holding exists; units to 8 decimals; date defaulting to today and no later; a fee field sent only when typed; "Correct a transaction" mode), `InvestmentRowActions.tsx` (Edit), `BrokerButton.tsx`, and `BrokerFeesForm.tsx` (name only for now) in `app/(app)/portfolio/` (S1.2–S1.9, FR-008, FR-009)
- [X] T039 [US1] Confirm every test of T007–T021 was seen to fail first; build, run all tests and `npm run typecheck`, deploy, run quickstart.md §3 with a broker added without fees: rows 1, 5, 14, 15, and 19; row 8 up to "the buy is saved" (its reason and banner come with US2); and row 16 with the fee unchanged at $0.00 (fees come with US3); time three saves from "Save" to the toast and check each is under 1 second (SC-001); check that after a record and a correction the Overview shows the change without reloading the page (SC-009, FR-040); and record the demo steps in `specs/007-investments-and-net-worth/demo.md`

**Checkpoint**: A user can record and correct buys and sells by hand and see each holding's units and cost

---

## Phase 4: User Story 2 - 07-S02 See my holdings at current prices (Priority: P2)

**Goal**: Value each holding at a shared price that refreshes when the page opens, show the
market time with its date, label a stale price with its age, leave unpriced holdings out of the
totals with their reason, and degrade to last known prices when the source is down.

**Independent Test**: With holdings of VT and BTC-USD, open Portfolio and see each price with
its market time, the value, the gain, the totals, and "What I hold"; open it again after
15 minutes and see the prices refreshed (quickstart.md §3 rows 9, 20–23).

### Tests for User Story 2 ⚠️

- [X] T040 [P] [US2] Write `api/test/unit/prices/price-client.prices.test.ts`: one `BatchGet` of the `PRICE#` items; a price under 15 minutes old used as is; older ones refreshed at most 4 at a time; a lost claim uses the stored price; refreshes stop at the 7-second budget and the rest keep their stored price; no call within 2 minutes of an `UNAVAILABLE`; a `NOT_FOUND` asked at most once an hour; a failure keeps the price and sets `lastError`, `lastAttemptAt`, and `ttl`; a price whose `retrievedAt` is over 30 days old is missing; two users' reads within 15 minutes cause one call (S2.3–S2.7, FR-016–FR-021, SC-003, SC-004, SC-005; research R7; `data-model.md` Price.lastAttemptAt, Price.lastError, Price.ttl)
- [X] T041 [P] [US2] Extend `api/test/unit/aggregate-repository.investments.test.ts`: `getPrices` is one `BatchGet`; `claimPriceRefresh` is a conditional update of `lastAttemptAt` (`attribute_not_exists` or older than 20 s) that answers `false` when the condition fails; `markPriceFailure` updates only `lastError`, `lastAttemptAt`, and `ttl` (research R7)
- [X] T042 [P] [US2] Write `api/test/unit/valuation-service.value.test.ts`: each holding's value is `roundHalfEven(quantityE8 × priceMicros ÷ 10¹²)` with `BigInt` (half a bitcoin at $100,000); gain, `gainBps` (0 at zero cost), and `shareBps`; `stale` and its age; `priceTime` is the oldest market time; a holding with no price or a price over 30 days old is in `unpriced` with its reason and in no total; a holding with zero units is in no row, total, share, or "What I hold" part (spec Edge Cases, "A sale of every unit"); 100 holdings valued well under 1 second (S2.1, S2.2, S2.4–S2.6, S2.8, FR-014, FR-015, FR-017–FR-019, FR-022, FR-042, SC-003, SC-006; research R8)
- [X] T043 [P] [US2] Extend `api/test/unit/portfolio-router.test.ts`: `GET /api/portfolio/valuation` answers the full `Valuation` and never fails because the price source is down (FR-021)
- [X] T044 [P] [US2] Extend `app/lib/portfolio-labels.test.ts` for "Prices as of {time}" in Costa Rica time with its date, "Some prices are older", "from {age} ago", the three reasons, the unpriced banner, the tile labels and captions, and "{ticker} is your only holding."; write `app/lib/segments.test.ts` for the parts of a `SegmentedBar` (at most six, zero parts dropped, drawn only with two parts above zero) (S2.1, S2.2, S2.4, S2.5, S2.8; class diagram §2b `SegmentedBar`)

### Implementation for User Story 2

- [X] T045 [US2] Add `getPrices`, `claimPriceRefresh`, and `markPriceFailure` to `api/src/repositories/aggregate-repository.ts` (research R7) Fields: `data-model.md` Price.lastAttemptAt, Price.lastError, Price.ttl.
- [X] T046 [US2] Add `prices(tickers)` to `api/src/prices/price-client.ts` with the claim, the budget, and the pauses of research R7 (depends on T045) Fields: `data-model.md` Price.retrievedAt, Price.lastAttemptAt, Price.lastError, Price.ttl.
- [X] T047 [US2] Complete `ValuationService.value` in `api/src/services/valuation-service.ts` with prices, values, gains, shares, staleness, `priceTime`, and `unpriced`, leaving out holdings with zero units (depends on T046; research R8)
- [X] T048 [P] [US2] Add `app/lib/segments.ts` and the server chart `app/ui/charts/SegmentedBar.tsx` (tall and thin, with its legend) per class diagram §2b
- [X] T049 [US2] In `app/(app)/portfolio/`, add to the page the header subtitle and "Some prices are older" badge; add `PortfolioOverview.tsx` with the tiles Market value, Paid, fees included, and Gain or loss and "What I hold", above `HoldingsTable.tsx`; add the price, value, and gain columns of `HoldingsTable` with the stale badge or the reason, and the unpriced banner; extend `loading.tsx` to the full shape; add the US2 functions to `app/lib/portfolio-labels.ts` (S2.1, S2.2, S2.4, S2.5, S2.8, S2.10, FR-022)
- [X] T050 [US2] Confirm every test of T040–T044 was seen to fail first; build, run all tests, deploy, run quickstart.md §3 row 9 for the header, the tiles of US2, each price with its market time, and "What I hold" ("Value against what I paid" comes with US4 and the selling estimate with US5), the rest of row 8 (the reason and the banner), and rows 20–23, and record the demo steps in `specs/007-investments-and-net-worth/demo.md`

**Checkpoint**: Holdings are valued at shared prices that are never presented as current when they are not

---

## Phase 5: User Story 3 - 07-S03 Describe my broker's fees (Priority: P3)

**Goal**: Give each broker six editable fees, show them in a table, suggest each buy and sell
fee from them with its explanation, and keep stored fees unchanged when the schedule is edited.

**Independent Test**: Add Hapi with its fees, see the six fees; record a VT buy and a BTC-USD buy
and see $0.15 and 1% suggested; edit the crypto fee and see the earlier buy keep its fee
(quickstart.md §3 rows 2, 6, 7, 13, 24, 25).

### Tests for User Story 3 ⚠️

- [X] T051 [P] [US3] Extend `shared/fees.test.ts` with `suggest` (the fee for the type and asset class), `explain` ("Hapi buy fee, crypto: 1% of $200.00 = $2.00", "Hapi buy fee, stocks and ETFs: $0.15 flat"), and `parsePercent` ("1.55" → 155, at most two decimals, 0 to 99.99) (S3.2, FR-023, FR-024, FR-026, SC-002; research R5)
- [X] T052 [P] [US3] Extend `shared/schemas/investment.test.ts` with `FeeSchedule` and `BrokerFees`: a negative flat amount or a percentage of 100% or more is refused with the fee's path (S3.4, FR-023; `data-model.md` Broker.fees)
- [X] T053 [P] [US3] Extend `api/test/unit/broker-service.test.ts`: `create` with fees; `update(userId, id, fees, version)` saves, refuses a stale `version` with `ConflictError`, and changes no stored investment transaction (S3.1, S3.3, S3.5, FR-025; `data-model.md` Broker.version)
- [X] T054 [P] [US3] Extend `api/test/unit/investment-service.test.ts`: an omitted fee is derived with the broker's fee for the type and asset class; a correction of a `rule` transaction whose gross changes derives it again from the current schedule, one whose gross does not keeps it, and a `manual` fee stays (S1.6, S3.2, S3.3, FR-009, FR-025; research R5)
- [X] T055 [P] [US3] Extend `api/test/unit/brokers-router.test.ts` with `PUT /api/brokers/{id}` (`200`, `400`, `404`, `409`) and `POST` with fees
- [X] T056 [P] [US3] Extend `app/lib/portfolio-labels.test.ts` for the fee table's rows and columns, the fee field label and hint, "Broker added", "Fees saved", and the field error naming the fee (S3.1, S3.4, S3.6)

### Implementation for User Story 3

- [X] T057 [P] [US3] Add `suggest`, `explain`, and `parsePercent` to `shared/fees.ts`, and the full `FeeSchedule` validation to `shared/schemas/investment.ts` Fields: `data-model.md` Broker.fees.
- [X] T058 [US3] Add `update` to `api/src/services/broker-service.ts` and `PUT /api/brokers/{id}` to `api/src/routers/brokers.ts`; derive buy and sell fees by asset class and apply the correction rule in `api/src/services/investment-service.ts` (depends on T057; research R5) Fields: `data-model.md` Broker.fees, Broker.version, InvestmentTransaction.commissionCents, InvestmentTransaction.commissionSource.
- [X] T059 [US3] Add `updateBroker` to `app/actions/investments.ts`; add the six fee fields to `BrokerFeesForm.tsx`, "Edit fees" to `BrokerButton.tsx`, and `BrokerFeesTable.tsx` on the "Brokers and fees" tab with "Add a broker"; add the US3 functions to `app/lib/portfolio-labels.ts` (S3.1, S3.4–S3.6)
- [X] T060 [US3] In `InvestmentForm.tsx`, suggest the buy and sell fee with `shared/fees.ts` on every change of broker, type, asset class, or gross, with the explanation under the field; stop overwriting once the user edits it; on a correction, suggest again only when the gross changes and the fee was not typed (S3.2, FR-026, FR-028, FR-029; research R5)
- [X] T061 [US3] Confirm every test of T051–T056 was seen to fail first; build, run all tests, deploy, run quickstart.md §3 rows 2, 6, 7, 13, 24, and 25, and record the demo steps in `specs/007-investments-and-net-worth/demo.md`

**Checkpoint**: Every buy and sell fee comes from the broker's schedule unless the user types it

---

## Phase 6: User Story 4 - 07-S04 Record a contribution with the fees it incurred (Priority: P4)

**Goal**: Record deposits (from the amount sent or the amount that arrived) and withdrawals
with their fees, keep the deposit fee out of every holding's cost, show deposits and
withdrawals by month, each holding's value against what it cost, and how each holding's cost
and gain are worked out.

**Independent Test**: At Hapi, deposit $300.00 and see $4.65 and $295.35; deposit with $295.35
arriving and see $300.00 sent; buy BTC-USD for $200.00 and see $202.00 of cost; open VT's
breakdown (quickstart.md §3 rows 3, 4, 10, 12, 26–28).

### Tests for User Story 4 ⚠️

- [x] T062 [P] [US4] Extend `shared/fees.test.ts` with `grossUp`: $295.35 at 1.55% gives $300.00 and a $4.65 fee; a flat part is added before grossing up (S4.2, FR-027, SC-002; research R5)
- [x] T063 [P] [US4] Extend `shared/schemas/investment.test.ts` with the `DEPOSIT` and `WITHDRAWAL` arms (`amountCents` > 0) (FR-002; `data-model.md` InvestmentTransaction.amountCents)
- [x] T064 [P] [US4] Extend `api/test/unit/holding-calculator.test.ts` and `investment-service.test.ts`: a deposit adds amount − fee to cash, a withdrawal subtracts the amount, both add their month sums and fee; the deposit fee is in no holding's cost; the write result of a deposit carries the broker's cash; `monthlyFlows(userId, 12)` returns 12 months ending with the current one, a month without activity as zeros (S4.3, S4.4, S4.6, S4.7, S4.10, FR-007, FR-030–FR-032; research R4; `data-model.md` Investment month)
- [x] T065 [P] [US4] Extend `api/test/unit/aggregate-repository.investments.test.ts` with `getInvestmentMonths` (one `BatchGet` of the months asked for)
- [x] T066 [P] [US4] Extend `api/test/unit/valuation-service.value.test.ts`: each `HoldingValue.trades` lists the holding's buys and sells with units, gross, fee, fee explanation or source, cost added or removed, and realized gain, and adds up to the stored `HOLDING#` cost and realized gain (S4.11, FR-039; research R10; `data-model.md` HoldingStep)
- [x] T067 [P] [US4] Extend `api/test/unit/investments-router.test.ts` with deposits and withdrawals on `POST`, and `GET /api/investments/flows?months=` (`200`, `400` outside 1–24)
- [x] T068 [P] [US4] Extend `app/lib/portfolio-labels.test.ts` for the deposit choices, "{net} arrives at {broker}", the deposit, withdrawal, and sale toasts, "Deposits and withdrawals by month" with its caption and the under-three-months sentence, and `flowMonths`, which keeps the months from the first one with a deposit or withdrawal and counts how many have activity, the "Paid {amount}" marker, and the breakdown title, rows, and total (S4.1, S4.6, S4.7, S4.9–S4.11)

### Implementation for User Story 4

- [x] T069 [P] [US4] Add `grossUp` to `shared/fees.ts` and the `DEPOSIT` and `WITHDRAWAL` arms to `shared/schemas/investment.ts`; add their cash and month deltas to `api/src/investments/holding-calculator.ts` Fields: `data-model.md` InvestmentTransaction.amountCents.
- [x] T070 [US4] In `api/src/services/investment-service.ts`, record, correct, and list deposits and withdrawals and add `monthlyFlows`; add `getInvestmentMonths` to `api/src/repositories/aggregate-repository.ts` and `GET /api/investments/flows` to `api/src/routers/investments.ts` (depends on T069) Fields: `data-model.md` InvestmentTransaction.amountCents, Investment month.month, Investment month.depositedCents, Investment month.withdrawnCents, Investment month.boughtCents, Investment month.soldCents, Investment month.commissionsCents.
- [x] T071 [US4] Add `trades` to each `HoldingValue` in `api/src/services/valuation-service.ts`, from one query of the user's `INV#` items replayed per holding (research R10)
- [x] T072 [US4] Add `getFlows` to `app/actions/investments.ts`; add the Deposit and Withdrawal tabs to `InvestmentForm.tsx` with the two deposit amount choices and the gross-up; suggest the fee as the amount is typed (the deposit fee on the amount sent, with "{net} arrives at {broker}" under it, and the withdrawal fee on the amount withdrawn), each with the calculator's explanation under the field and no longer overwritten once the user edits it; and the type's toast after each save (S4.1, S4.2, S4.5–S4.8, FR-026, FR-028, FR-029)
- [x] T073 [US4] In `app/(app)/portfolio/PortfolioOverview.tsx`, add "Value against what I paid" (`BarList` with the cost marker and each row's `Delta`), "What I have put in" (`ColumnChart` over the months `flowMonths` keeps, or the sentence under three months with activity), and each holding's "How this is worked out" `Disclosure` in `HoldingsTable.tsx`; add the US4 functions to `app/lib/portfolio-labels.ts` (S4.9–S4.11)
- [x] T074 [US4] Confirm every test of T062–T068 was seen to fail first; build, run all tests, deploy, run quickstart.md §3 rows 3, 4, 10, 12, and 26–28, and record the demo steps in `specs/007-investments-and-net-worth/demo.md`

**Checkpoint**: Deposits, buys, and withdrawals carry their real fees, and every holding's cost can be traced

---

## Phase 7: User Story 5 - 07-S05 See what I would receive if I sold everything today (Priority: P5)

**Goal**: Compute, per broker, what selling everything would bring to the bank after the sell
and withdrawal fees, itemise every deduction, and state the price time.

**Independent Test**: With priced holdings and cash at Hapi, read "You would receive {amount}"
and check "How this is calculated" by hand to the cent (quickstart.md §3 rows 11, 29).

### Tests for User Story 5 ⚠️

- [x] T075 [P] [US5] Write `api/test/unit/valuation-service.liquidation.test.ts`: per broker, each priced holding's value less its sell fee for its asset class, plus cash, less the withdrawal fee once when the proceeds are above zero; `grossCents = netToBankCents + sellFeesCents + withdrawalFeeCents`; every deduction carries its explanation; `negativeCash`; unpriced holdings left out and listed; `priceTime` the oldest market time; `totalCents` the sum; it reads prices with `PriceClient.cached` and never calls the price provider, even for a stale price; the selling estimate of 100 holdings at three brokers is computed well under 1 second (S5.1–S5.7, FR-033–FR-036, SC-005, SC-006, SC-007; research R7, R8; `data-model.md` BrokerExit, HoldingExit, Liquidation)
- [x] T076 [P] [US5] Extend `api/test/unit/portfolio-router.test.ts` with `GET /api/portfolio/liquidation`
- [x] T077 [P] [US5] Write `app/lib/portfolio-loader.test.ts`: the loader requests the valuation before the selling estimate, and the brokers and flows in parallel with both (research R7); extend `app/lib/portfolio-labels.test.ts` for the "If sold today" tile, "You would receive {amount}", "Prices as of {time}. Before taxes. An estimate, not a recommendation.", the legend, and the lines of "How this is calculated" (S5.2–S5.4)

### Implementation for User Story 5

- [x] T078 [US5] Add `cached(tickers)` (stored prices only, no refresh) to `api/src/prices/price-client.ts`, `liquidation(userId)` using it to `api/src/services/valuation-service.ts`, and `GET /api/portfolio/liquidation` to `api/src/routers/portfolio.ts` (research R7, R8)
- [x] T079 [US5] Add `getLiquidation` to `app/actions/investments.ts` and `app/lib/portfolio-loader.ts`, and make `app/(app)/portfolio/page.tsx` read through the loader (research R7)
- [x] T080 [US5] Add `LiquidationSection.tsx` (headline, statement, a `SegmentedBar` per broker or its lines without a bar when cash is negative, and the `Disclosure` "How this is calculated") and the "If sold today" tile in `PortfolioOverview.tsx`; add the US5 functions to `app/lib/portfolio-labels.ts` (S5.1–S5.7)
- [x] T081 [US5] Confirm every test of T075–T077 was seen to fail first; build, run all tests, deploy, run quickstart.md §3 rows 11 and 29, and record the demo steps in `specs/007-investments-and-net-worth/demo.md`

**Checkpoint**: The page states what would reach the bank, every deduction shown

---

## Phase 8: User Story 6 - 07-S07 Remove an investment transaction (Priority: P6)

**Goal**: Remove any investment transaction after a confirmation, reversing its effect, and
refuse a removal that would leave a later sale larger than the holding.

**Independent Test**: Remove a buy recorded by mistake and see the holding and figures return;
try to remove a buy a later sale depends on and see it refused naming the sale (quickstart.md §3
rows 17, 18, 30).

### Tests for User Story 6 ⚠️

- [x] T082 [P] [US6] Extend `api/test/unit/investment-service.test.ts` with `remove`: a deposit or withdrawal reverses its cash and month deltas; a buy or sell is dropped and the holding replayed; the only trade's removal deletes the holding; a removal that leaves a later sale larger than the units on its date is `SaleTooLargeError` and changes nothing; a stale `version` is `ConflictError` (S6.1–S6.3, S6.5, FR-037, FR-038; research R9)
- [x] T083 [P] [US6] Extend `api/test/unit/investments-router.test.ts` with `DELETE /api/investments/transactions/{id}?version=n`: `204`, `400` without a version, `404`, `409`, `409 SALE_TOO_LARGE` with `sale`
- [x] T084 [P] [US6] Extend `app/lib/portfolio-labels.test.ts` for the Remove confirmation (title, consequence naming type, amount, date, and broker, button) and "Transaction removed" (S6.1)

### Implementation for User Story 6

- [x] T085 [US6] Add `remove` to `api/src/services/investment-service.ts` and the `DELETE` route to `api/src/routers/investments.ts` (research R9)
- [x] T086 [US6] Add `removeInvestment` to `app/actions/investments.ts`; add Remove to `InvestmentRowActions.tsx` through `ConfirmDialog`, with the toast or the refusal message; add the US6 functions to `app/lib/portfolio-labels.ts` (S6.1, S6.3, S6.4)
- [x] T087 [US6] Confirm every test of T082–T084 was seen to fail first; build, run all tests, deploy, run quickstart.md §3 rows 17, 18, and 30, checking that after each removal the tiles, the holdings, and the selling estimate change without reloading the page (SC-009, FR-040), and record the demo steps in `specs/007-investments-and-net-worth/demo.md`

**Checkpoint**: A transaction entered by mistake can be removed, and every figure it counted in changes

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Checks that span the feature

- [x] T088 [P] Extend `api/test/unit/logging.test.ts`: price refreshes log only the ticker, provider, HTTP status, and error code, and investment writes only the transaction id and type; no log carries units, prices, amounts, fees, or broker names (constitution VII; research R18)
- [ ] T089 Check `/portfolio` (`app/(app)/portfolio/page.tsx`) at 360 × 640 px on each tab, with no brokers, with brokers and no transactions, with holdings, with a stale price, and with an unpriced holding: no horizontal scrolling, nothing cut off, contrast 4.5:1, the loading and error states shown (class diagram 2b rules 7 and 8), and no text that recommends or projects (FR-041, SC-010); fix what fails in the page's own files
- [ ] T090 On the deployed app, run every row of quickstart.md §3 with a new test user, including those no story phase recorded; time a save of each type and confirm each is under 1 second, and time one buy of a known ticker from opening the form to the toast and confirm it takes under one minute (SC-001); and record the results in `specs/007-investments-and-net-worth/demo.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No code dependencies. T001–T005 come before any code, so the code
  never goes beyond the design (`process.md` §7)
- **Foundational (Phase 2)**: Depends on Setup and on feature 006 being done; blocks every story
- **US1 (Phase 3)**: Depends on Foundational. Builds the table, the replay, the price lookup,
  and the page every later story extends
- **US2 (Phase 4)**: Depends on US1 (holdings and the price client)
- **US3 (Phase 5)**: Depends on US1 (brokers and the form); independent of US2
- **US4 (Phase 6)**: Depends on US3 (the fee suggestions it extends to deposits and
  withdrawals) and on US2 for the value-against-cost view and the breakdown
- **US5 (Phase 7)**: Depends on US2 (prices) and US3 (sell and withdrawal fees)
- **US6 (Phase 8)**: Depends on US1 only; its demo rows use US2–US4's data
- **Polish (Phase 9)**: Depends on every story

### Within Each User Story

- Tests first, each seen to fail
- Shared code and schemas, then repositories, then the calculator and services, then routers
  and the factory; infrastructure at any point before the deploy
- The app's pure functions, then the actions, then the page and its client components
- The phase's last task deploys and records the demo

### Parallel Opportunities

- T001–T004 touch different documents
- Every test task of a phase
- In US1: T022, T023, T024, T025, T028, T030, and T035 together
- US3 can run beside US2 once US1 is done; US6 beside US5

---

## Parallel Example: User Story 1

```bash
# All US1 tests together:
Task: "shared/units.test.ts"                     Task: "shared/fees.test.ts and money.test.ts"
Task: "shared/schemas/investment.test.ts"        Task: "api/test/unit/holding-calculator.test.ts"
Task: "api/test/unit/investment-tx-repository.test.ts"   Task: "api/test/unit/investment-service.test.ts"
Task: "api/test/unit/prices/yahoo-chart-price-provider.test.ts"
Task: "api/test/unit/prices/price-client.quote.test.ts"  Task: "app/lib/portfolio-labels.test.ts"
Task: "infra/test/synth.test.ts extension"

# Then the independent building blocks:
Task: "infra/lib/data-stack.ts and api-stack.ts"   Task: "shared/units.ts, fees.ts, schemas"
Task: "api/src/errors.ts, config.ts, keys.ts"      Task: "api/src/repositories/dynamo-store.ts"
Task: "api/src/investments/holding-calculator.ts"  Task: "api/src/prices/yahoo-chart-price-provider.ts"
Task: "app/lib/portfolio-labels.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Setup (diagrams first) and the Foundational check
2. US1: tests, then the back end, then the page. **Stop and validate** on the deployed app
3. Add US2 (prices) and US3 (fees), then US4, US5, and US6, each deployed and demonstrated on
   its own

### Incremental Delivery

Each story phase ends deployed with its demo recorded: US1 records what is held, US2 values it,
US3 applies broker fees, US4 adds contributions and the cost breakdown, US5 the selling
estimate, and US6 removal.

### Two-Person Strategy

- Person A: Setup's diagram updates, then the back end of each story
- Person B: the page, its client components, and `portfolio-labels.ts` of each story
- After US1, US3 and US2 can be split between the two, then US6 and US5

---

## Notes

- [P] tasks touch different files and do not depend on incomplete tasks
- Each story phase leaves the app building, every test passing, and the demo recorded
- If a task shows that spec.md, plan.md, or this file is wrong, fix the artifact in a
  `revise(implement)` commit before the code goes beyond it (`process.md` §7)
- Commit after each task or logical group; the raw output of `/speckit-implement` is
  committed per phase as `speckit(implement): …` (`process.md` §3)
- No test calls Yahoo or AWS; the deployed checks use a test user's own data

## Phase 10: Convergence

- [x] T091 [MEDIUM] Read the portfolio's holdings, cash, investment months, transaction list and brokers with strongly consistent reads (add a `consistent` option to `DynamoStore.batchGet` for `getInvestmentMonths`; set it in `getHoldings`, `getCash`, `InvestmentTxRepository.listAll` and `listBrokers`), with unit tests that assert `ConsistentRead` is sent, so every figure reflects a record, correction or removal on the next view per FR-040 and SC-009 (partial)
- [x] T092 [MEDIUM] Make `PriceClient.quote` and the `USD{CUR}=X` conversion in `toUsd` claim the refresh with `claimPriceRefresh` and honour the 2-minute UNAVAILABLE pause before calling the provider, with tests in `api/test/unit/prices/price-client.quote.test.ts` that two concurrent lookups of one ticker retrieve it once, per FR-020, SC-004 and research R7 (partial)
- [x] T093 [LOW] (moved to the backlog as `TECH-13` in `docs/backlog.md`, not built in 007) Show "Before taxes. An estimate, not a recommendation." in `LiquidationSection` whenever the estimate is shown, including when no holding is priced and `priceTime` is null, and show "Prices as of" only when a price time exists, with a case in `app/lib/portfolio-labels.test.ts`, per FR-035 (partial)
- [x] T094 [HIGH] Give the `Quote` that `PriceClient.quote` returns `stale` and `staleAgeMinutes` (its `retrievedAt` over 15 minutes old, as `ValuationService` sets them on `HoldingValue`), and show the buy form's ticker hint in `InvestmentForm` with `quoteHint` in `app/lib/portfolio-labels.ts`: the name, type, price, "at {market time}" with its date, and, for a stale price, `staleAge`'s "from {age} ago", with tests in `api/test/unit/prices/price-client.quote.test.ts` (a lost claim and the 2-minute pause return a stale price with its age) and `app/lib/portfolio-labels.test.ts`, per FR-015, FR-017, SC-003 and research R7 (analyze 2026-12-04 finding I1)
