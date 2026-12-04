# Quickstart: Investments and Net Worth

How to prove feature 007 works: automated tests locally, then the stories' scenarios on the
deployed app. Routes and wording are in [contracts/api.md](contracts/api.md), and the shapes
in [data-model.md](data-model.md). Prerequisites, install, deploy, and local development are
those of [001's quickstart](../001-accounts-and-transaction-ingestion/quickstart.md)
(sections 1 to 3); `<aws-env>` means the AWS variables of `docs/aws-environment.md`.

Feature 007 is implemented after feature 006's tasks are done (constitution V, dependency
order). It needs no backfill: no investment data exists before it, and no parameter: the
price source needs no key (research R6).

## 1. Automated tests

```sh
npm test                    # all projects; includes the 007 unit tests
npm run typecheck
```

Expected (every external call mocked; constitution IV):

- `shared/fees.ts`: 1.55% of $300.00 is 465; `grossUp` of 29535 at 155 bps is 30000; $0.15 flat
  is 15; 1% of $200.00 is 200; half a cent rounds to even; `explain` gives the design's
  sentences (SC-002).
- `shared/units.ts`: "0.00271234" → 271234 exactly, a 9th decimal refused, `formatUnits`
  drops trailing zeros (SC-008).
- `InvestmentTxRepository.listTrades` and `get` send `ConsistentRead: true` (R1).
- `HoldingCalculator.replay`: average cost on a sale, exact at the schema's largest quantity
  (`BigInt`); buys before sells on one date; a
  back-dated sale larger than the units held on its date refused with that sale named; the
  steps add up to the cost and realized gain (research R3, R10).
- `InvestmentService`: each type's cash, holding, and month deltas; a derived fee stored as
  `rule` and equal to the form's suggestion; a typed fee stored as `manual`; a correction
  re-derives a `rule` fee only when the amount changes; a corrected date moves the item; a
  removal reverses everything and is refused when a later sale would exceed the holding; a
  version conflict retried once; a future date and a different asset class refused; no
  spending rollup touched (R3, R5, R9, R13, R14, R16).
- `BrokerService`: six fees validated; a fee edit leaves stored commissions unchanged;
  `409` on a stale version.
- `PriceClient`: a fresh price used without a call; a stale one refreshed; a `NOT_FOUND`
  ticker not asked again within an hour; no call within 2 minutes of an `UNAVAILABLE`; a lost
  claim uses the stored price; the 7-second budget leaves the rest stale; a CAD quote
  converted with `USDCAD=X`; a `GBp` quote divided by 100; a price over 30 days old treated as
  missing (R6, R7).
- `YahooChartPriceProvider` on mocked responses: 200, 404, a 200 without
  `regularMarketPrice` (`NOT_FOUND`), 429, 5xx, a timeout, and a body with no result.
- `ValuationService`: values with `BigInt` for half a bitcoin; `priceTime` is the oldest
  market time; unpriced holdings out of the totals; the selling estimate's per-broker
  invariant; no withdrawal fee at zero or less; 100 holdings valued well under 1 second
  (SC-006, SC-007).
- Routers: each route of the contract, including `409 SALE_TOO_LARGE` with its `sale` and the
  `DELETE` without a version.
- `portfolio-labels.ts`: every line of the wording table.
- The `infra` synth test finds the `InvestmentTransactions` table with no secondary index,
  `Aggregates` with TTL on `ttl`, `ApiFn` allowed to read and write the new table, no new
  SSM permission, and still no `AWS::SSM::Parameter`.
- Feature 006's outbound-calls test passes with the Yahoo provider on its allowed list
  (R17).

## 2. Deploy

The Data stack adds the `InvestmentTransactions` table and turns on TTL for `Aggregates`
(updated in place). The Api stack adds the table's name to `ApiFn`'s environment and its grant.
The Web stack deploys the new page. Deploy the three stacks in order, as in 001's quickstart, one at a time.

## 3. Scenarios on the deployed app

Sign in as a test user with no brokers. Use the design's broker Hapi: deposit 1.55%,
withdrawal $25.00 flat, buy and sell stocks and ETFs $0.15 flat, buy and sell crypto 1%.

| # | Steps | Expected | Spec |
|---|---|---|---|
| 1 | Open Portfolio | "Start with your broker" with the three steps and "Add a broker"; Portfolio is in the navigation | 07-S01 sc. 1 |
| 2 | Add Hapi with its fees; open "Brokers and fees" | Six fees shown as entered | 07-S03 sc. 1, 6 |
| 3 | Record a deposit: "The amount I sent from my bank" $300.00 | Fee pre-filled $4.65 with "Hapi deposit fee: 1.55% of $300.00 = $4.65" and "$295.35 arrives at Hapi"; toast "Deposit saved: $300.00 sent, $4.65 fee, $295.35 now in cash at Hapi" | 07-S04 sc. 1, 6 |
| 4 | Record a deposit with "The amount that arrived at Hapi" $295.35 | $300.00 sent and $4.65 fee worked out | 07-S04 sc. 2 |
| 5 | Record a buy: ticker VT, leave the field | Name, type, and current price shown; stocks and ETFs pre-selected; gross pre-filled from units × price | 07-S01 sc. 3 |
| 6 | Units 0.6533, gross $101.22, save | Fee $0.15; toast "VT: 0.6533 units, cost $101.37 including $0.15 in fees" | 07-S01 sc. 2, 07-S03 sc. 2 |
| 7 | Record a buy of BTC-USD, 0.00271234 units, gross $200.00 | Crypto pre-selected; fee $2.00; cost $202.00; units shown as 0.00271234 | 07-S01 sc. 5, 07-S04 sc. 4 |
| 8 | Record a buy of VTX | The ticker is flagged and the buy is saved; the holding shows "VTX is not a Yahoo Finance ticker" and the banner names it | 07-S01 sc. 4, 07-S02 sc. 5 |
| 9 | Open the Overview | Header "Prices as of {market time with date}"; tiles; each holding's price with its market time; "What I hold" and "Value against what I paid"; no figure says buy, sell, or hold | 07-S02 sc. 1, 2, 8; 07-S04 sc. 9; SC-010 |
| 10 | Open VT's "How this is worked out" | Its buy with units, gross, fee and rule, cost added; value − paid = gain | 07-S04 sc. 11 |
| 11 | Read "If I sold everything today" and open "How this is calculated" | Each holding's value, sell fee with its rule, net; cash; the $25.00 withdrawal fee; the lines add up to "You would receive {amount}" to the cent; "Prices as of … Before taxes. An estimate, not a recommendation." | 07-S05 sc. 1–4 |
| 12 | Change the fee on a new crypto buy to $3.00 and save; open Transactions | The row shows $3.00 with "edited" | 07-S04 sc. 5 |
| 13 | Edit Hapi's crypto buy fee to 2% | The earlier crypto buy still shows $2.00; a new suggestion uses 2% | 07-S03 sc. 3 |
| 14 | Record a sale of 1 VT | Refused: larger than the holding | 07-S01 sc. 8 |
| 15 | Record a sale of VT dated before the VT buy | Refused, naming the sale and its date | 07-S01 sc. 9 |
| 16 | Correct the VT buy's units to 0.6534 | Holding and figures change; the fee stays $0.15 | 07-S01 sc. 6 |
| 17 | Record a sale of 0.3 VT; then try to remove the VT buy | Sale saved, units and cost go down; the removal is refused naming that sale | 07-S01 sc. 7, 07-S07 sc. 3 |
| 18 | Remove the VTX buy | Confirmation names it; after it the holding is gone and the banner too, without a reload | 07-S07 sc. 1, 4, 5 |
| 19 | Try a date tomorrow | "The date can't be after today." | FR-002 |
| 20 | Open Portfolio twice within 15 minutes; check the `ApiFn` logs | One refresh per ticker; the logs carry tickers and codes, no amounts | SC-004, research R18 |
| 21 | Wait more than 15 minutes and open Portfolio again; check the logs | Each price refreshed without asking, and shown as current with its market time | 07-S02 sc. 3 |
| 22 | Record a buy of SHOP.TO | Its price and value are in US dollars, converted from Canadian dollars | 07-S02 sc. 6 |
| 23 | Open Portfolio on a slow connection (browser network throttling) | A placeholder in the page's shape, with no figures, until the page arrives | 07-S02 sc. 10 |
| 24 | On Hapi's fees, enter 100% for the crypto sell fee and save | Refused with a message naming that fee; nothing saved | 07-S03 sc. 4 |
| 25 | Open Hapi's fees in two tabs; save in the first, then in the second | The second is refused with "reload and try again"; the first edit is kept | 07-S03 sc. 5 |
| 26 | On the Transactions tab, read the VT buy and compare its fee with row 6's suggestion | Date, units, and amount shown; the stored fee equals the suggested $0.15 | 07-S04 sc. 3, 8 |
| 27 | Record a withdrawal of $500.00 from Hapi | Cash at Hapi down by $500.00; toast "Withdrawal saved: $500.00 taken out, $25.00 fee, $475.00 to your bank" | 07-S04 sc. 7 |
| 28 | Record deposits dated in two earlier months, then one in a third | With two months, the sentence "You deposited … A chart appears after three months."; with three, "Deposits and withdrawals by month" with "Fees paid in this period" | 07-S04 sc. 10 |
| 29 | Add a broker "Test" with only a $5.00 withdrawal fee and no deposit; record a buy of 0.5 VT with a gross value of $150.00, above what it is worth | The warning "Cash at Test is −$150.00. Record the deposits that paid for these buys."; in the selling estimate Test's holding and cash add up to less than zero, so no withdrawal fee is charged, and its lines show without a bar | 07-S01 sc. 11, 07-S05 sc. 5, 6 |
| 30 | Record a second VT buy dated before the first, record a sale smaller than both, then remove the earlier buy | The removal is accepted; in VT's breakdown the sale's cost removed and its gain change | 07-S07 sc. 2 |

Three scenarios are shown by the unit tests with mocked responses rather than on the
deployment, since the deployed app cannot make Yahoo fail or answer slowly on demand: a stale
price that could not be refreshed (07-S02 sc. 4, SC-005), the page's error state (07-S02 sc.
11), and recording while the price source is down (07-S01 sc. 10).
