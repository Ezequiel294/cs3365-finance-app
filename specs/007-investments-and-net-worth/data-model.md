# Data Model: Investments and Net Worth

Phase 1 of [plan.md](plan.md). Money is integer cents (USD), units are integer
hundred-millionths (`quantityE8`, research R2), prices are integer millionths of a dollar
(`priceMicros`), and percentages are basis points (`percentBps`, 1.55% = `155`). Every user
item has `PK = USER#<sub>`; repositories strip `PK` and `SK` before returning items.

## New table: `InvestmentTransactions`

Data stack, as the other tables: `PK`/`SK` strings, on-demand, PITR, `RETAIN`, no physical
name. No secondary index: a holding's trades are read with a strongly consistent query of
the user's `INV#` items (research R1).

### InvestmentTransaction — `SK = INV#<localDate>#<id>`

| Field | Type | Rules |
|---|---|---|
| `id` | string | ULID |
| `brokerId` | string | An existing `BROKER#` of the user |
| `type` | `DEPOSIT` \| `WITHDRAWAL` \| `BUY` \| `SELL` | |
| `localDate` | `yyyy-mm-dd` | On or before today's Costa Rica date (R13) |
| `amountCents` | integer > 0 | `DEPOSIT` (amount sent from the bank) and `WITHDRAWAL` (amount taken out) only |
| `ticker` | string | `BUY`, `SELL`: upper-cased, `/` → `-`, 1 to 20 characters |
| `assetClass` | `SECURITY` \| `CRYPTO` | `BUY`, `SELL`: the holding's (R14) |
| `quantityE8` | integer > 0 | `BUY`, `SELL`: at most 9 × 10¹⁵ |
| `grossCents` | integer > 0 | `BUY`, `SELL`: units × price, before fees |
| `commissionCents` | integer ≥ 0 | Every type |
| `commissionSource` | `rule` \| `manual` | `manual` when the user typed the fee (R5) |
| `name` | string? | The instrument's name from the quote, for a buy |
| `createdAt`, `updatedAt` | ISO time | |
| `version` | integer ≥ 1 | Incremented on each correction |

What each type does (class diagram §10a, "What each type records"):

| Type | Fee base | Broker cash | Holding | Month (`MONTH#…#INV`) |
|---|---|---|---|---|
| `DEPOSIT` | amount sent | + (amount − fee) | — | `depositedCents` + amount, `commissionsCents` + fee |
| `BUY` | gross | − (gross + fee) | + units, + (gross + fee) of cost | `boughtCents` + gross, `commissionsCents` + fee |
| `SELL` | gross | + (gross − fee) | − units, − average cost | `soldCents` + gross, `commissionsCents` + fee |
| `WITHDRAWAL` | amount | − amount | — | `withdrawnCents` + amount, `commissionsCents` + fee |

The deposit fee is not part of any holding's cost ("Cost of a holding (07-S04)").

## Items in `Reference`

### Broker — `SK = BROKER#<id>`

| Field | Type | Rules |
|---|---|---|
| `id` | string | ULID |
| `name` | string | Trimmed, 1 to 40 characters; not unique (R15) |
| `fees` | `FeeSchedule` | Below |
| `createdAt`, `updatedAt` | ISO time | |
| `version` | integer ≥ 1 | `PUT` carries it; a mismatch is `409` |

`FeeSchedule` is `{deposit, withdrawal, buy: {security, crypto}, sell: {security, crypto}}`,
and each `Fee` is `{flatCents, percentBps}`: `flatCents` an integer ≥ 0, `percentBps` an
integer from 0 to 9999. A fee left blank is `{0, 0}`.

## Items in `Aggregates`

`Aggregates` gains `timeToLiveAttribute: 'ttl'` (research R7). Only `PRICE#` items carry
`ttl`.

### Holding — `SK = HOLDING#<brokerId>#<ticker>`

| Field | Type | Rules |
|---|---|---|
| `brokerId`, `ticker` | string | |
| `assetClass` | `SECURITY` \| `CRYPTO` | Set by the first buy (R14) |
| `name` | string? | From the first buy that had one |
| `quantityE8` | integer ≥ 0 | |
| `costBasisCents` | integer ≥ 0 | Gross + buy fees, less the average cost removed by sales |
| `realizedGainCents` | integer | Sum over its sales |
| `version` | integer ≥ 1 | Written as a whole `Put` from a replay, with a `version` condition (R3) |

Deleted when its last trade is removed; kept with zero units while trades remain, and then
not listed.

### Broker cash — `SK = CASH#<brokerId>`

`balanceCents` (integer, may be negative), written with `ADD` deltas in the same
transaction as each investment transaction.

### Investment month — `SK = MONTH#<yyyy-mm>#INV`

`month`, `depositedCents`, `withdrawnCents`, `boughtCents`, `soldCents`, `commissionsCents`,
written with `ADD` deltas. `realizedGainCents` is not kept here (research R4). A correction
that changes the month, amount, or fee subtracts the old contribution and adds the new one.

### Price (global) — `PK = PRICE#<ticker>`, `SK = LATEST`

| Field | Type | Rules |
|---|---|---|
| `ticker` | string | Also `USD{CUR}=X` exchange-rate pairs |
| `priceMicros` | integer | USD × 10⁶; absent until a first success |
| `nativePrice`, `nativeCurrency` | string | As quoted |
| `fxRate` | string? | The pair's rate when `nativeCurrency` is not USD |
| `instrumentType`, `name`, `provider` | string | |
| `marketTime` | ISO time | The quote's `regularMarketTime`: the time shown to the user |
| `retrievedAt` | ISO time | Freshness (15 minutes) and the age of a stale price |
| `lastAttemptAt` | ISO time | The refresh claim and the retry pauses (R7) |
| `lastError` | `NOT_FOUND` \| `UNAVAILABLE` \| `UNSUPPORTED_CURRENCY`? | Cleared by a success |
| `ttl` | epoch seconds | 30 days after the last write |

Holds no user data.

## Derived shapes (not stored)

Defined in `shared/types.ts` and returned by the API ([contracts/api.md](contracts/api.md)).

- **Quote**: `symbol`, `name`, `instrumentType`, `assetClass`, `currency`, `priceMicros`
  (USD), `marketTime`, `stale` (its `retrievedAt` is over 15 minutes old: a lookup that lost
  the refresh claim or fell within the 2-minute pause after an outage, research R7), and
  `staleAgeMinutes` (the age of a stale price, otherwise `null`), as on `HoldingValue`.
- **HoldingStep** (research R10): `transactionId`, `localDate`, `type` (`BUY` \| `SELL`),
  `quantityE8`, `grossCents`, `commissionCents`, `commissionSource`, `feeExplained`,
  `costChangeCents` (+ for a buy, − for a sale), `realizedGainCents` (sales only),
  `quantityAfterE8`, `costBasisAfterCents`.
- **HoldingValue**: `holding`, `brokerName`, `price` (`priceMicros`, `marketTime`,
  `retrievedAt`) or `null`, `marketValueCents`, `unrealizedGainCents`, `gainBps`, `shareBps`,
  `priceTime`, `stale`, `staleAgeMinutes`, `unpricedReason`, and `trades: HoldingStep[]`.
- **Valuation**: `holdings`, `cash: {brokerId, brokerName, balanceCents}[]`,
  `totalValueCents`, `totalCostBasisCents`, `unrealizedGainCents`, `gainBps`, `priceTime`,
  `unpriced: {ticker, brokerId, reason}[]`.
- **HoldingExit**: `ticker`, `marketValueCents`, `sellFeeCents`, `sellFeeExplained`,
  `netCents`, `unrealizedGainCents`.
- **BrokerExit**: `brokerId`, `brokerName`, `holdings`, `cashCents`, `grossCents`,
  `sellFeesCents`, `proceedsCents`, `withdrawalFeeCents`, `withdrawalFeeExplained`,
  `netToBankCents`, `negativeCash`. Invariant: `grossCents = netToBankCents + sellFeesCents +
  withdrawalFeeCents`.
- **Liquidation**: `brokers`, `totalCents`, `priceTime`, `unpriced`.
- **FeeSuggestion**: `commissionCents`, `netCents`, `explanation`.
- **InvestmentWriteResult**: `transaction`, and for a buy or sell `holding`; for a deposit
  `cashCents` (the broker's cash after it), so the toast can say what is now in cash.

## State transitions

```text
Holding:   (none) --first BUY--> held (units > 0)
           held --SELL of every unit--> empty (units = 0, not listed)
           empty --BUY--> held
           held | empty --last trade removed--> (none, item deleted)

Price:     (none) --refresh ok--> fresh (retrievedAt < 15 min)
           fresh --15 min pass--> stale (shown with its age)
           stale --refresh ok--> fresh
           stale --refresh fails--> stale (lastError set, price kept)
           stale --30 days without a success--> missing (not shown, out of totals; TTL deletes it)
           (none) --refresh fails--> missing with reason (lastError)

Investment transaction: recorded (version 1) --correct--> recorded (version + 1)
                        recorded --remove--> (deleted)
                        a correct or remove that would make a sale larger than the units
                        held on its date is refused, and nothing changes
```
