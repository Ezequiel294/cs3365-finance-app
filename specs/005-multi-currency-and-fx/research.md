# Research: Multi-Currency and FX

**Feature**: `specs/005-multi-currency-and-fx/spec.md` | **Date**: 2026-12-02

Every unknown in the plan's Technical Context is resolved here. The design sources are
`docs/diagrams/sequences/05-multi-currency-and-roles.md`, `docs/diagrams/class-diagram.md`
(§1a, §2d Transactions and Settings, §3a, §3c, §4, §9), `docs/diagrams/architecture.md`,
`docs/aws-environment.md` ("Configuration in Parameter Store"), and the decisions of features
001 to 004 this feature builds on (001-R1: no rate on a transaction; 002-R1 and 004-R1: the
rollup planner; 003-R9: the `PROFILE` item).

## R1. Which BCCR rate, and from where

- **Decision**: The BCCR's reference **buy** rate (*tipo de cambio de referencia, compra*),
  indicator `317` (verified during implementation, see below), read through the endpoint of
  class diagram §9:
  `{endpoint}/{indicator}/series?fechaInicio=yyyy/mm/dd&fechaFin=yyyy/mm/dd&idioma=ES` with
  `Authorization: Bearer <token>`. `endpoint` and `token` stay in Parameter Store under
  `/FinanceApp/bccr/*` as `docs/aws-environment.md` lists them, and are read at runtime. The
  series is set by Part 3's own stack, as the environment variable `BCCR_INDICATOR=317` of
  `ApiFn`, not read from the `/FinanceApp/bccr/indicator` parameter: that parameter holds
  `318`, the sell rate Part 2 chose, and the Part 2 stacks' Lambdas still read it, so changing
  it would change Part 2's rate. The code does not hard-code the series; the stack is the one
  place it is set. The figure names its source as "BCCR buy rate".
- **Rationale**: Spec FR-007, FR-010, and the assumption on the buy rate (the rate a bank
  pays for dollars changed into colones, the direction of the personas' own exchanges).
  **Unverified**: that `317` is the buy rate and `318` the sell rate is common knowledge
  among the BCCR service's users, but planning found no source that states it: the web
  search reached the service's pages but not its list of indicators, and the only public
  client example found uses `318` without naming it. Two checks settle it before the first
  deployment (quickstart §2): the BCCR's published list of indicators, and the value the
  service returns for `317` on a recent date compared with the buy rate on the BCCR's
  website for that date.
  **Verified (2026-12-03, implementation)**: one request each to the real service for
  `2026-11-26` to `2026-12-03` answered `200` with `datos[0].nombreIndicador` "Tipo cambio
  compra" for `317` (₡440.51 on 2026-12-03) and "Tipo cambio venta" for `318` (₡445.01 the
  same day), eight entries each, one per calendar day including the weekend, with
  `valorDatoPorPeriodo` a JSON number. The `/FinanceApp/bccr/indicator` parameter holds
  `318`, so the buy rate is set in the stack instead (Decision). **That check broke
  constitution VII**: to send the two requests, an agent's scratch script decrypted the
  token into its own process (it printed and stored nothing of it; the owner had allowed a
  status-and-rate-only check for this run, but VII forbids any read of the value by a person
  or an agent). It is recorded in `demo.md` (Phase 4), and the series name it returned is not
  the basis of this decision on its own: the deployed `ApiFn`, which reads the token at
  runtime as VII allows, obtained ₡440.51 for `317` on 2026-12-03, the same figure, and the
  check that stands without the breach is a person's comparison of that rate with the BCCR
  website's buy rate for the date (quickstart §2), which is still open.
- **Alternatives considered**: The sell rate `318` (rejected in the spec). The Ministerio de
  Hacienda endpoint in the 1-pager (rejected: `requirements-changes.md` names the BCCR, and
  one source keeps provenance simple). Hard-coding `317` in the code (rejected: the stack's
  environment keeps it configuration, next to `BCCR_PARAMETER_PATH`). Reading the
  `indicator` parameter (rejected during implementation: it holds Part 2's `318`, Part 2
  still reads it, and this feature writes no parameter). A second parameter for Part 3
  (rejected: no stack may create an `AWS::SSM::Parameter`, and the agent may not write one).

## R2. When the rate is obtained, and what is kept

- **Decision**: On demand, with one shared item. `Aggregates` holds one global item,
  `PK = FX#USD-CRC`, `SK = LATEST`, with the latest rate the product obtained (`rateText`,
  `rateDate`), the Costa Rica date it was last checked (`checkedOn`), when it was obtained
  (`obtainedAt`), and the time of the last failed attempt (`failedAt`). `FxService.latest(today)`:
  1. Reads `LATEST`. If `checkedOn = today`, returns it: the BCCR is not called again that
     day.
  2. If `failedAt` is less than 10 minutes ago, returns the item as it is (or none).
  3. Otherwise asks the provider for the series from `today − 7` to `today` in **one**
     request, and takes the entry with the latest `fecha` on or before today whose value is a
     positive number. On success it puts `LATEST` (`checkedOn = today`), unless the stored
     `rateDate` is newer; on failure it sets `failedAt` and returns the stored item.
  The caller gets the rate and its date; whether it is fresh, aged, or too old is decided
  where it is shown (R5), from the date. Two first views at the same moment, in different
  Lambda containers, may both call the BCCR; the put's condition keeps the newer `rateDate`,
  so the worst case is one extra call that day.
- **Rationale**: Spec FR-008, FR-010 to FR-012. `docs/aws-environment.md` forbids
  EventBridge, so nothing can fetch on a schedule; the first page that needs the rate each
  day checks it (spec FR-010, revised during planning from "at least once per business day",
  and `requirements-changes.md`, "Exchange rate freshness"). The BCCR publishes one rate per
  date, so a day's rate, once obtained, is not asked for again. One request for eight days covers a weekend or holiday without the design's second
  request ("Request the 7 days before"). The design's per-date cache
  (`FX#USD-CRC#<date>`) served the per-transaction conversion the spec rejects; an estimate
  uses only the latest rate, so nothing reads a past date's rate (constitution V). The
  10-minute pause keeps an outage from adding a slow call to every page view.
- **Alternatives considered**: A scheduled Lambda (rejected: EventBridge not allowed). The
  per-date items of the design (rejected: built ahead of need). Retrying on every view during
  an outage (rejected: each view would wait up to the timeout of R3).

## R3. The 2-second limit

- **Decision**: The provider's request uses `AbortSignal.timeout(1500)`. The Parameter Store
  read happens once per Lambda container, before the first request. Both pages that read the
  rate, Transactions and Settings, call `GET /api/fx/rate` only through the server-only
  `app/lib/fx-loader.ts`, which applies `AbortSignal.timeout(2000)`; a timeout or any error
  is treated as "no rate". The Transactions page then shows the unavailable line, and the
  Settings page shows "The BCCR rate couldn't be loaded." under "Combined figures in", which
  can still be saved. `ApiFn`'s 15-second timeout is unchanged.
- **Rationale**: Spec FR-012 and Clarification 2 (the page never waits more than 2 seconds);
  SC-006. 1.5 seconds leaves room for the `LATEST` read, the write, and the round trip from
  the Next.js server within the page's 2 seconds.
- **Alternatives considered**: Never waiting, with a background refresh (rejected in
  Clarification 2; also, a Lambda cannot keep working after it has answered).

## R4. Exact conversion and rounding

- **Decision**: A pure function in `shared/fx.ts`,
  `combine(ownMinor, otherMinor, rateText, target)`, where `ownMinor` is already in `target`
  and `otherMinor` in the other currency. The rate is kept as the decimal text the BCCR
  published (`"503.12"`) and turned into an exact fraction `n / 10^d` with `BigInt`. In
  minor units, 1 cent is worth `rate` céntimos, so:
  - target CRC: `céntimos = ownMinor + otherMinor × n / 10^d`, rounded half to even to a
    multiple of 100 (a whole colón);
  - target USD: `cents = ownMinor + otherMinor × 10^d / n`, rounded half to even to a whole
    cent.
  The sum is formed as one fraction and rounded once. The rate text is read from the JSON
  response's source text (`JSON.parse` with a reviver reading `context.source` for
  `valorDatoPorPeriodo`, available in Node.js 24), so no binary floating point touches it.
  If the value arrives as a JSON string, the string is used as it is. A provider test fails
  if the source text is unavailable, so a runtime without it is caught before deployment
  rather than rounded silently.
- **Rationale**: Spec FR-009, SC-004, and the 1-pager's "Arithmetic precision" (rates to at
  least 6 decimals: the text is kept whole, so every published decimal is kept). Constitution
  VI: integer minor units.
- **Alternatives considered**: A rate in micro-units (rejected: a rate published with more
  than 6 decimals would be truncated). Converting each transaction and summing (rejected:
  one rounding per transaction, and the spec rounds once).

## R5. Where the estimate is computed and shown

- **Decision**: In the Next.js page, from figures it already has. The Transactions page
  already sums the month per currency in `app/lib/transaction-summary.ts`. A new pure module,
  `app/lib/combined-estimate.ts`, takes that summary, the rate (or none), the chosen currency,
  and today, and returns one of: nothing (one currency, or a currency whose spent and money
  in are both zero, spec FR-005), an estimate (spent and money in,
  the rate text, date, and age in days), "too old" (age > 7 days), or "unavailable". It also
  builds the line's wording (R9). The page reads the rate and the setting only when each
  currency of the summary has a spent or money in figure other than zero.
- **Rationale**: Spec FR-005, FR-011, FR-012; constitution VI (computed when shown, never
  stored); class diagram §2b (presentation decisions are pure functions in `app/lib/`, as
  004's `breakdown.ts`). Summing a month of 5,000 transactions is a single pass the page
  already makes (SC-006).
- **Measured (2026-12-03, T045a)**: the page as a whole is not shown within 1 second for a
  month of 5,000 transactions, and the estimate is not the cause. On the deployed app, with the rate already
  held, `GET /api/transactions` for a month of 5,001 transactions (001's list read, which the
  page made before this feature) took 1,684 to 1,852 ms inside `ApiFn`; the two reads the
  estimate adds, in parallel, took 123 to 200 ms (`GET /api/settings`) and 5 to 44 ms
  (`GET /api/fx/rate`); `summarize`, `combinedEstimate`, and `estimateLine` over the answer took
  3 to 17 ms. So the estimate adds at most about 0.2 s, and the page's time is the list read's,
  which grows with the month's transactions. The decision above stands for the estimate.
  SC-006 was amended (T048) to the 1-pager's "Conversion performance", converting and
  totalling 5,000 transactions across two currencies for display within 1 second, which the
  estimate meets; showing a 5,000-transaction month faster needs a faster month read for the
  transaction list (feature 001's route and `ApiFn`'s size), which this feature does not
  change. A real month is far smaller (the BAC sample has 65 rows).
- **Alternatives considered**: An API route that returns the converted totals (rejected:
  the page already holds the per-currency figures, and a route would repeat them). Storing
  the estimate (rejected: constitution VI).

## R6. "Combined figures in", and who sees it

- **Decision**: `PROFILE` gains `combinedCurrency` (`CRC` by default when absent).
  `PUT /api/settings` accepts `{weekStart?, combinedCurrency?}` (at least one) and merges
  them into the stored item, so a form that shows only the week start saves only that.
  `GET /api/settings` returns the stored settings plus `currencies`: the currencies of the
  user's accounts together with every currency in which the user has at least one
  transaction (R7). The Settings page shows the field and the rate line only when
  `currencies` holds both.
- **Rationale**: Spec FR-006, FR-013, Clarification 1, and Clarification 3 (the setting
  changes only combined estimates, so the dashboard's opening rule of 004 is untouched).
- **Alternatives considered**: A separate route for the currencies (rejected: the Settings
  page already reads `/api/settings`, and both answers concern the same field).

## R7. Knowing every currency a user has a transaction in

- **Decision**: A per-user count item in `Aggregates`, `SK = CURRENCY#<currency>`, with
  `count`: the number of the user's transactions in that currency, counted or not
  (transfers and card payments included). `RollupPlanner` adds `+1` when a transaction is
  recorded and `−1` when one is deleted or merged away, netted with its other deltas in the
  same `TransactWriteItems`. A one-time script, `api/scripts/backfill-currency-counts.ts`,
  puts each count from one scan of `Transactions` after the first 005 deployment, as 004's
  month-total backfill does. Write size: at most 1 more item per write; 004-R3's worst-case
  merge goes from 74 to 75 items, under DynamoDB's 100.
  - **Every kind counts.** The planner's `contribution(t)` returns nothing for `excluded`
    kinds (transfers between own accounts, card payments), so the `CURRENCY` delta is a
    separate term of `plan(old, next)`, one per transaction on each side, added for every
    kind. Netting gives the right count with no special case: a create is `+1`, a delete
    `−1`, an edit `0` (the currency cannot change), a merge of two transactions into one
    `−1`, and an import row merged into an existing transaction `0`.
  - **Imports.** `IngestPipeline.planWrites` (001-R8) writes alone each row that touches no
    rollup item and groups the others by the set of items they touch. With the count, every
    new row touches its file's one `CURRENCY` item, so excluded rows (58 of the BAC sample's
    65) are grouped by that one key, up to 49 rows per write, instead of written alone. The
    rows that add to rollups already share the month's `TOTAL` item since 004, so every
    concurrent write of a file now shares one more item; exact matches are still written
    alone. The quickstart re-times the 5,000-row import against 001's SC-004 (15 seconds)
    after the first 005 deployment, and the timing is recorded as 004's was.
- **Rationale**: Clarification 1 shows the setting to a user with "any transaction in the
  currency none of their accounts uses", and the edge case hides it again once those are all
  deleted. 004's `TOTAL` items count only counted transactions, and reading all of a user's
  month items to find a currency would grow with every month.
- **Alternatives considered**: A set of currencies on `PROFILE` (rejected: it cannot shrink
  when the last transaction in a currency is deleted). Querying every `MONTH#…#TOTAL#` item
  (rejected: misses transfers and grows with time).

## R8. Keeping each route's currency (05-S01, 05-S06)

- **Decision**: No change to how 001 records currency: a BAC statement takes `Moneda`, a
  Banco Nacional statement takes the account's currency, an alert takes the currency in its
  amount line, and a manual entry takes the currency chosen. This feature adds tests only:
  - the golden tests assert every amount and currency of the four samples equals the file
    (SC-002);
  - a dollar alert fixture, `api/test/golden/fixtures/bac-card-alert-usd.eml`, is
    `bac-card-alert.eml` with only its amount line changed to `Monto: USD 12.00`; it is a
    test beside the golden tests, not one of them (spec assumption);
  - an import into "BAC dólares" holding a ₡2,000 manual entry records 65 dollar rows and is
    neither refused nor converted (US3 scenario 6, FR-017);
  - after every create, update, merge, and delete in the service tests, the stored
    transaction has the same `amountMinor` and `currency` and no attribute holding a
    converted amount or a rate (FR-002, SC-001);
  - every place US1 scenario 1 names shows the amount in its own currency with nothing
    beside it: the transaction row and detail view (`transaction-row.ts`), the review
    inbox rows (`duplicate-pair.ts` and the "To categorize" row), and the import result's
    totals, each by a unit test of the function that formats it, with a colones amount and a
    dollar amount.
- **Rationale**: 001 already keeps currencies (001-R1); the stories in this feature that
  rest on it need proof, not code. Constitution IV: golden tests on the real samples.
- **Alternatives considered**: A colones statement fixture (rejected: no real sample exists;
  01-S11 stays in the backlog).

## R9. Wording

| Where | Text |
|---|---|
| Estimate | "In {colones \| dollars}, both currencies together: Spent ≈ {amount} · In ≈ {amount}. Estimate at ₡{rate} per dollar, BCCR buy rate of {date}." |
| Estimate, rate dated before today | The same, ending "BCCR buy rate of {date} ({n} day old \| {n} days old)." |
| Rate too old | "No combined estimate: the latest BCCR rate is from {date}, more than 7 days old." |
| No rate | "No combined estimate: the BCCR rate couldn't be loaded." |
| Settings field | "Combined figures in" · options "Colones", "Dollars" |
| Settings hint | "Used only where colones and dollars are added together. Every amount still shows in its own currency." |
| Settings rate line | "Latest rate: ₡{rate} per dollar, BCCR buy rate of {date}." (with the age as above when the date is before today) · "The BCCR rate couldn't be loaded." |
| Saved | Toast "Settings saved" (003) |

`{rate}` is the published text with two decimals ("510.95"); `{date}` is written
"Dec 2, 2026"; amounts use `formatMoney`, a colones estimate with no céntimos. The estimate
line sits under the summary line in secondary text.

## R10. BCCR terms of use, and the token

- **Decision**: The BCCR web service requires a free registration with a name and email,
  which issues the token; it is meant to be called from a server (browser calls are refused
  by its cross-origin rules). Its "Términos de Uso" page was found but its text was not
  retrieved during planning, so the phase that adds the provider ends with a person reading
  that page and recording here what it permits. The product's use is small and does not grow
  with users: at most one successful call per day for everyone (R2), and at most one retry
  every 10 minutes during an outage.
- **Token**: read with one `GetParameters` call for `endpoint` and `token`, with
  decryption, once per container; only the parameter path is passed as an environment
  variable (`BCCR_PARAMETER_PATH`), with the series (`BCCR_INDICATOR`, R1). The token and
  the `Authorization` header are never logged; the provider logs only the HTTP status, the
  duration, and the `rateDate` it found. `ApiFn` gets only `ssm:GetParameters`, on exactly
  the two parameters it reads (`/FinanceApp/bccr/endpoint` and `/FinanceApp/bccr/token`),
  least privilege rather than the `/FinanceApp/bccr/*` wildcard and `ssm:GetParameter` that
  `docs/aws-environment.md` allows; the SecureString uses the AWS-managed
  `aws/ssm` key, whose policy allows decryption through Parameter Store, so no KMS key or
  grant is created (KMS keys are not allowed).
- **Rationale**: Spec assumption on the 1-pager's unverified terms; constitution VII.
- **Sources**: [BCCR web service](https://www.bccr.fi.cr/indicadores-economicos/servicio-web),
  [usage guide](https://www.bccr.fi.cr/indicadores-economicos/servicio-web/guía-de-uso),
  [token recovery](https://www.bccr.fi.cr/indicadores-economicos/servicio-web/recuperar-token),
  [a public client's README](https://unpkg.com/bccr-indicadores-economicos@2.1.3/README.md).

## R11. Testing the rate without the BCCR

- **Decision**: `BccrRateProvider` takes `fetch` and the parameter reader by injection.
  Its tests use canned responses: a series ending today, one ending on Friday read on
  Sunday, an empty series, a non-`200` status, a non-positive value, a malformed body, and a
  request that never answers (aborted at 1.5 s with fake timers); each checks the URL, the
  dates, and that the `Authorization` header is sent and never logged. `FxService` tests use
  a fake provider and the fake aggregates store of 001. Parameter Store is mocked with
  `aws-sdk-client-mock`.
- **Rationale**: Constitution IV (external services tested with mocked HTTP, never live
  credentials) and VII.
