# Class Diagram

## What this diagram shows

This is the class model needed to implement every in-scope
[sequence diagram](sequences/README.md). Every participant in a sequence diagram is a class
here, and every message is a method. The model is split into one diagram per layer or
module so each stays readable:

| Section | Contents |
|---|---|
| [1. Domain model](#1-domain-model) | Entities, value objects, enums, and how they relate |
| [2. Next.js layer](#2-nextjs-layer) | Server Actions (UI controllers) and session handling; the app shell, UI kit, and design tokens; the chart components; and every page's layout, states, and wording |
| [3. API shell and data access](#3-api-shell-and-data-access) | Lambda entry points, routers, errors, configuration, repositories |
| [4. Transactions core](#4-transactions-core) | The single save path every source uses, and the rollup planner |
| [5. Module 01: Accounts and Ingestion](#5-module-01-accounts-and-ingestion) | Accounts, statement import, Gmail connection and ingest, bank templates, duplicates, review |
| [6. Module 02: Categorization and Rules](#6-module-02-categorization-and-rules) | Normalizer, categorizer, rules, the category and tag catalog, user settings |
| [7. Module 03: Budgets](#7-module-03-budgets) | Budgets, matching, periods, progress |
| [8. Module 04: Dashboard](#8-module-04-dashboard) | Spending analytics |
| [9. Module 05: Multi-Currency](#9-module-05-multi-currency) | FX service and the BCCR rate provider |
| [10. Module 07: Investments](#10-module-07-investments) | Investment transactions, broker fee schedules, holdings, prices, valuation |
| [11. Gmail Apps Script](#11-gmail-apps-script) | The script that runs in the user's Google account |

Module 06 (Security and Data Control) has no classes of its own in this iteration. Its one
in-scope story, seeing and withdrawing access (06-S02), is handled by `ConnectionService` in
module 01: `revoke` refuses the key and then deletes the held alert emails, `heldEmails`
counts them for the Connections page, and `purgeHeldEmails` ("Delete them now") deletes them
without touching the connection ([section 5b](#5b-gmail-connection-and-review-inbox)).

## Why this diagram is valuable to the design

- **It is the build list.** A code generator can create one file per class and one function
  per method, and the sequence diagrams say in which order those methods are called.
- **It fixes the boundaries.** Routers only parse and validate, services hold the business
  rules, and repositories are the only classes that touch DynamoDB, S3, or SSM. Each rule
  of the design has exactly one class that owns it.
- **It makes reuse explicit.** All three ingestion routes end in `TransactionService`, and all
  rollup arithmetic is in `RollupPlanner`, so spending totals and budgets cannot drift apart.
- **It specifies the screen, not only the data.** Section 2 gives every page its components,
  layout, states, charts, and wording, so the front end is built from the design the same way
  the services are, instead of being improvised from the last line of each sequence diagram.

## Conventions

- **Money is integer minor units.** `amountMinor` is in the original currency. Fields ending
  in `Cents` are USD cents. Quantities are `quantityE8` (hundred-millionths of a unit) and market
  prices are `priceMicros` (millionths of a dollar). Percentages are `percentBps` (basis
  points, 1.55% = 155). No floating point is used for money; products that can exceed
  `2^53` use `BigInt`.
- **Code layout.** `app/` is the Next.js application: one folder per page, `app/ui/` for the
  UI kit, and `app/ui/charts/` for the charts (section 2). `shared/` holds the Zod schemas and
  types used by both the Next.js app and the API. `api/src/` holds routers, services, repositories, `keys.ts`, and factories. Both
  Lambdas (`ApiFn`, `ImportWorkerFn`) are built from the same `api/` bundle.
- **Dependency injection.** `ServiceFactory` builds each client, repository, and service once
  per Lambda container and passes dependencies through constructors. Services depend on
  interfaces where an external system is involved (`FxRateProvider`, `MarketPriceProvider`,
  `Clock`), so tests can pass fakes.
- **Arrows.** `-->` is "uses", `..|>` is "implements", `--|>` is "extends", `*--` is
  "contains", and multiplicities are written on the line. `$` marks a static method.

---
## 1. Domain model

These are the records stored in DynamoDB and passed between layers. Key formats are listed
in the [sequence diagram conventions](sequences/README.md#keys-and-indexes-used-in-these-diagrams).

### 1a. Spending, budgets, and currency

```mermaid
classDiagram
    direction LR
    class Currency {
        <<enumeration>>
        USD
        CRC
    }
    class TransactionKind {
        <<enumeration>>
        purchase
        refund
        income
        sinpe_sent
        sinpe_received
        payment_sent
        transfer
        card_payment
    }
    class Flow {
        <<enumeration>>
        expense
        refund
        income
        excluded
    }
    class Bank {
        <<enumeration>>
        BAC
        BN
    }
    class Direction {
        <<enumeration>>
        out
        in
    }
    class TransactionSource {
        <<enumeration>>
        manual
        gmail
        csv
    }
    class CategorizedBy {
        <<enumeration>>
        user
        rule
    }
    class BudgetPeriod {
        <<enumeration>>
        WEEKLY
        MONTHLY
        QUARTERLY
        YEARLY
        CUSTOM
    }
    class BudgetState {
        <<enumeration>>
        running
        upcoming
        ended
    }
    class Pace {
        <<enumeration>>
        on
        ahead
        under
    }
    class Transaction {
        +string id
        +string userId
        +string accountId
        +string localDate
        +string occurredAt
        +Direction direction
        +TransactionKind kind
        +Currency currency
        +number amountMinor
        +string categoryId
        +string[] tagIds
        +CategorizedBy categorizedBy
        +string merchantRaw
        +string merchantKey
        +TransactionSource[] sources
        +SourceRefs sourceRefs
        +string statementRef
        +string possibleDuplicateOf
        +string reviewPK
        +string reviewSK
        +string uncatPK
        +string uncatSK
        +string[] declinedDuplicateIds
        +string[] userSetFields
        +string createdAt
        +number version
        +flow() Flow
        +countsAsSpending() boolean
    }
    class Account {
        +string id
        +string name
        +Bank bank
        +string type
        +Currency currency
        +string iban
        +string[] cardLast4s
        +number transactionCount
        +number version
    }
    class SourceRefs {
        +string csv
        +string gmail
    }
    class UserSettings {
        +string userId
        +string weekStart
        +Currency combinedCurrency
    }
    class Category {
        +string id
        +string name
        +string scope
    }
    class Tag {
        +string id
        +string name
        +string scope
    }
    class Rule {
        +string merchantKey
        +string categoryId
        +string[] tagIds
        +TransactionKind kind
        +string updatedAt
    }
    class Budget {
        +string id
        +string name
        +string nameKey
        +Currency currency
        +string[] categoryIds
        +string[] tagIds
        +BudgetPeriod period
        +number limitMinor
        +string startDate
        +string endDate
        +string createdAt
        +number version
    }
    class SpendingSlice {
        +string localDate
        +Currency currency
        +string categoryId
        +string[] tagIds
        +string tagsetKey
        +number spentMinor
        +number count
    }
    class SpendingRollup {
        +string bucket
        +string dimension
        +string dimensionId
        +Currency currency
        +number expenseMinor
        +number incomeMinor
        +number count
    }
    class FxRate {
        +string rateText
        +string rateDate
        +string source
        +string checkedOn
        +string obtainedAt
        +string failedAt
    }
    class CurrencyCount {
        +Currency currency
        +number count
    }
    Transaction "*" --> "1" Account : on
    Transaction "*" --> "0..1" Category : filed as
    Transaction "*" --> "*" Tag : tagged
    Transaction ..> TransactionKind
    TransactionKind ..> Flow : decides
    Transaction *-- SourceRefs
    Account ..> Bank
    Rule "*" --> "0..1" Category : sets
    Rule "*" --> "*" Tag : sets
    Budget "*" --> "*" Category : targets
    Budget "*" --> "*" Tag : targets any of
    Budget ..> BudgetPeriod
    Budget ..> SpendingSlice : sums matching
    SpendingSlice ..> Transaction : sums spending
    SpendingRollup ..> Transaction : sums
    CurrencyCount ..> Transaction : counts every kind
```

`amountMinor` is always positive. Which way the money moved, and whether it counts, follows
from the kind through `Transaction.flow()`:

| Kind | Meaning | Flow | Effect on rollups and budgets |
|---|---|---|---|
| `purchase` | Card purchase, bill, or any other spending | `expense` | Adds to `expenseMinor` (per currency) and to the transaction's spending slice |
| `sinpe_sent` | SINPE Móvil payment to someone else | `expense` | Same as `purchase` |
| `payment_sent` | Bank transfer (TEF) to someone else's account | `expense` | Same as `purchase` |
| `refund` | Money back from a merchant | `refund` | Subtracts from `expenseMinor` and from the transaction's spending slice |
| `income` | Salary, interest, a client's payment | `income` | Adds to `incomeMinor`; no spending slice |
| `sinpe_received` | SINPE from someone else | `income` | Same as `income` |
| `transfer` | Between the user's own accounts, or to their broker | `excluded` | None |
| `card_payment` | Paying the user's own credit card | `excluded` | None |

`direction` (`out` or `in`) is stored with every transaction; for the kinds above it is
implied by the kind, and it says which side a `transfer` was on. Amounts are never converted
when money is received or spent: a transaction has no USD amount or rate of its own
(feature 001, research R1), and totals are kept per currency. `sourceRefs` names the claims
behind each source (`csv`: the row fingerprint, `gmail`: the Message-ID), so a merge and a
delete know them. `reviewPK` and `reviewSK` (`DUPLICATE#<localDate>#<id>`) are set only while
the transaction waits in the review inbox as a possible duplicate, which replaces the earlier
`status` and `reviewReason` fields. `declinedDuplicateIds` lists the transactions the user
said are different purchases (01-S04), and `userSetFields` the fields typed by hand, which a
merge keeps and no automatic process changes; from feature 002 it also holds `categoryId`,
`tagIds`, and `kind` when the user sets them. `Account.transactionCount` counts the
account's transactions so its bank and currency are locked once it has any (section 5c).

`categoryId` is a built-in or the user's own category; once set it can change but never
becomes empty again. `tagIds` are the user's tags, at most 20. `categorizedBy` is `user` when
the user chose the category, `rule` when the user's rule set it, and absent while there is
no category. `merchantKey` is `Normalizer.normalize(merchantRaw)` (section 6). `uncatPK`
(`USER#<id>`) and `uncatSK` (`<localDate>#<id>`) are the keys of the sparse
**uncategorized** index: they are set exactly while the transaction has no category and its
flow is not `excluded`, so it waits in the review inbox's "To categorize" list (02-S06).
They are separate from `reviewPK`, because a transaction can be uncategorized and a
possible duplicate at the same time. The design's `status` (`confirmed`, `pending_review`) is
not stored: waiting is the presence of these keys.

`countsAsSpending()` is true for the `expense` and `refund` flows. `SpendingRollup` covers the
`MONTH#` items; `dimension` is `TOTAL`, `UNTAGGED`, `CAT`, or `TAG`. Every rollup is kept in
one currency: `expenseMinor` and `incomeMinor` are minor units of `currency`, never
converted. Feature 002 writes the `CAT` and `TAG` items,
`MONTH#<yyyy-mm>#CAT#<id>#<currency>` and `MONTH#<yyyy-mm>#TAG#<id>#<currency>`. Feature 04
adds the month total `MONTH#<yyyy-mm>#TOTAL#<currency>` (`incomeMinor`, `expenseMinor`, and
`count` of every counted transaction, whatever its category) and the month's spending
without tags, `MONTH#<yyyy-mm>#UNTAGGED#<currency>` (`expenseMinor` and `count` of the
`expense` and `refund` transactions with no tag; `incomeMinor` always 0); neither has a
`dimensionId`. Uncategorized spending is the `TOTAL` item's `expenseMinor` minus the month's
`CAT` items in the same currency, so it has no item. No `DAY#` total is kept: no view reads a
day.
`UserSettings` is the `PROFILE` item in `Reference` and holds `weekStart` (default
`MONDAY`, feature 03) and `combinedCurrency` (default `CRC`, feature 05), the currency of the
Transactions page's combined estimate; it changes no stored amount, total, or budget, and not
the dashboard's currency. There is no base currency. It has no `timeZone`: each transaction's
`localDate` is its Costa Rica date (`America/Costa_Rica`), taken from the clock when the
transaction is recorded, not from a setting.

`FxRate` is the one global `Aggregates` item `PK = FX#USD-CRC`, `SK = LATEST` (feature 05):
the latest BCCR buy rate the product obtained, as the decimal text the BCCR published
(`rateText`, colones per dollar), the date the BCCR gives it (`rateDate`), `source` ("BCCR
buy rate"), the Costa Rica date of the last successful check (`checkedOn`), when it was
obtained (`obtainedAt`), and the last failed attempt (`failedAt`, optional). It holds no user
data. `CurrencyCount` is the per-user `Aggregates` item `CURRENCY#<currency>`: the number of
the user's transactions in that currency, of every kind, counted or not, so Settings knows
whether the user has both currencies.

A `SpendingSlice` is the `Aggregates` item `SLICE#<localDate>#<currency>#<categoryId or
->#<tagsetKey>` (feature 003, research R3). It sums the `expense` and `refund` transactions
of one day, currency, category, and tag set (`spentMinor` is expenses minus refunds and may
be below zero; `count` is the number of transactions). `tagsetKey` is a short hash of the
sorted `tagIds`, or `-` when there are none. A slice depends on no budget, so creating,
editing, or deleting a budget, or changing the week-start day, writes none; a budget's
spending is the sum of its matching slices in its period, read when the page is shown.

`Account.iban` is optional: the account's Costa Rican IBAN (`CR` followed by 20 digits). A
Costa Rican IBAN contains the bank's local account number, so when a statement row names a
destination by its local number (BAC prints `TEF A : <number>`), the row is a transfer
between the user's own accounts if that number appears inside the IBAN of any account the
user registered. Nothing is specific to one user: a transfer to an account that is not
registered stays a payment (see
[bank formats](bank-formats.md#4-transaction-kind-from-a-statement-row)).
`Account.cardLast4s` lists the last four digits of every card linked to the account; card
alert emails name a card, never an account, so they are routed by these digits. A `Rule` is
always the user's own (there are no global rules) and has at least one of `categoryId` and
`kind`. `Rule.kind` is optional; when set, it replaces the kind a template derived for that
merchant on statement rows and alerts, and never the type of a manual entry (02-S05).
`Category` and `Tag` have no `archived` flag: archiving and renaming stay in the backlog.

### 1b. Ingestion and investments

```mermaid
classDiagram
    direction LR
    class InvestmentType {
        <<enumeration>>
        DEPOSIT
        WITHDRAWAL
        BUY
        SELL
    }
    class AssetClass {
        <<enumeration>>
        SECURITY
        CRYPTO
    }
    class CommissionSource {
        <<enumeration>>
        rule
        manual
    }
    class InvestmentTransaction {
        +string id
        +string userId
        +string brokerId
        +InvestmentType type
        +string localDate
        +string ticker
        +AssetClass assetClass
        +number quantityE8
        +number grossCents
        +number amountCents
        +number commissionCents
        +CommissionSource commissionSource
        +string name
        +string createdAt
        +number version
    }
    class Broker {
        +string id
        +string name
        +FeeSchedule fees
        +number version
        +feeFor(type, assetClass) Fee
    }
    class FeeSchedule {
        +Fee deposit
        +Fee withdrawal
        +AssetFees buy
        +AssetFees sell
    }
    class AssetFees {
        +Fee security
        +Fee crypto
    }
    class Fee {
        +number flatCents
        +number percentBps
    }
    class Holding {
        +string brokerId
        +string ticker
        +AssetClass assetClass
        +string name
        +number quantityE8
        +number costBasisCents
        +number realizedGainCents
        +number version
    }
    class BrokerCash {
        +string brokerId
        +number balanceCents
    }
    class InvestmentMonthRollup {
        +string month
        +number depositedCents
        +number withdrawnCents
        +number boughtCents
        +number soldCents
        +number commissionsCents
    }
    class Price {
        +string ticker
        +number priceMicros
        +string nativePrice
        +string nativeCurrency
        +string fxRate
        +string instrumentType
        +string name
        +string provider
        +string marketTime
        +string retrievedAt
        +string lastAttemptAt
        +string lastError
        +number ttl
        +isFresh(now) boolean
    }
    class Connection {
        +string id
        +string type
        +string status
        +string tokenPrefix
        +string lastSeenAt
        +isStale(now) boolean
    }
    class IngestToken {
        +string tokenHash
        +string userId
        +string connectionId
    }
    class IngestMessage {
        +string messageId
        +string status
        +string reason
        +string templateId
        +string transactionId
        +string rawRef
        +string receivedAt
        +string claimedAt
    }
    class UnparsedEntry {
        +string messageId
        +string reason
        +string receivedAt
        +number ttl
    }
    class FileClaim {
        +string fileHash
        +string importId
        +string status
        +string updatedAt
    }
    class ImportJob {
        +string id
        +string accountId
        +string fileHash
        +string fileName
        +string status
        +string updatedAt
        +string failureReason
        +string templateId
        +string statementIban
        +string statementDate
        +string holderName
        +number imported
        +number merged
        +number skipped
        +number transfers
        +ChecksumResult checksum
        +RowError[] rowErrors
    }
    class ChecksumResult {
        +number expectedOutMinor
        +number expectedInMinor
        +number actualOutMinor
        +number actualInMinor
        +number expectedOutCount
        +number expectedInCount
        +number actualOutCount
        +number actualInCount
        +boolean ok
    }
    class RowError {
        +number line
        +string reason
    }
    class ParsedTransaction {
        +string accountId
        +string cardLast4
        +string localDate
        +string occurredAt
        +string direction
        +TransactionKind kind
        +Currency currency
        +number amountMinor
        +string merchantRaw
        +string statementRef
        +string bankCode
        +string authorization
        +TransactionSource source
        +string sourceRef
        +number line
    }
    InvestmentTransaction "*" --> "1" Broker : at
    InvestmentTransaction ..> AssetClass
    Broker "1" *-- "1" FeeSchedule
    FeeSchedule *-- AssetFees
    FeeSchedule *-- Fee
    AssetFees *-- Fee
    Holding "*" --> "1" Broker : held at
    BrokerCash "1" --> "1" Broker : cash at
    Holding ..> Price : valued with
    InvestmentMonthRollup ..> InvestmentTransaction : sums
    IngestToken "1" --> "1" Connection : authenticates
    IngestMessage ..> ParsedTransaction : parsed into
    IngestMessage "1" --> "0..1" UnparsedEntry : listed while not understood
    FileClaim "1" --> "1" ImportJob : latest import
    ImportJob "1" *-- "*" RowError
    ImportJob "1" *-- "0..1" ChecksumResult
    ImportJob ..> ParsedTransaction : rows parsed into
```

`ParsedTransaction` is what a template produces, before duplicate matching (and, from
feature 02, categorization) turns it into a `Transaction`. A statement row carries the
`accountId` chosen for the import and its `line` number; a card alert carries `cardLast4`
instead, which is resolved to an account. `direction` is `out` or `in`.

**Investment fields per type.** `DEPOSIT` and `WITHDRAWAL` use `amountCents` (the gross amount
sent to, or taken from, the broker). `BUY` and `SELL` use `ticker`, `assetClass`,
`quantityE8` (8 decimals), and `grossCents` (units × price, before fees). Every type stores
`commissionCents`; `commissionSource` says whether it was derived from the broker's fee
schedule (`rule`) or typed by the user (`manual`).

**Fees.** A broker has one `Fee` per operation, and buys and sells have one per asset class:
`SECURITY` (stocks, ETFs, mutual funds) and `CRYPTO`. A `Fee` is a flat amount plus a
percentage: `percentBps` is basis points, so 1.55% is `155` (0 to 9999). Both default to 0.
`Broker.feeFor(type, assetClass)` picks the entry; `FeeCalculator` (section 10) does the
arithmetic.

**Prices.** `Price` is the shared item with `PK = PRICE#<ticker>`, `SK = LATEST`. `priceMicros` is the USD price ×
10⁶, so assets worth less than a cent are still exact. `nativePrice` and `nativeCurrency`
are what the provider quoted, and `fxRate` is the conversion used when that currency is not
USD. `isFresh(now)` is true when `retrievedAt` is under 15 minutes old; an older price is
shown as stale with its age. `lastError` is `NOT_FOUND`, `UNAVAILABLE`, or
`UNSUPPORTED_CURRENCY` from the latest failed attempt, so the UI can say why a price is
missing.

**Email records.** `IngestMessage` is the `MSG#<Message-ID>` item. It has no TTL and holds
no email content, so it stays as the permanent record that an email was processed and a
re-sent email is never recorded twice, even after the raw email expired from S3 (30 days).
A claim still `processing` whose `claimedAt` is more than a minute old belongs to a request
that has ended (`ApiFn` stops at 15 s), so it can be claimed again, and when processing
throws the claim is deleted before the `5xx`, so the script's resend is processed instead of
being answered `duplicate`. `transactionId` is the transaction saved or merged into.
`UnparsedEntry` is the `UNPARSED#<receivedAt>#<Message-ID>` item listed under "Emails not
understood", with a DynamoDB TTL of `receivedAt` + 30 days; an entry older than 30 days is
treated as gone even before the TTL removes it.

**Import records.** `FileClaim` is the `FILE#<sha256>` item: it points at the latest import
of that file and copies its status and `updatedAt`, so a file whose import `FAILED` can be
uploaded again, and so can one whose claim is stuck: `UPLOADING` for more than 5 minutes
(the upload link has expired), `PROCESSING` for more than 2 minutes (`ImportWorkerFn` stops
at 60 s), or not `DONE` and without `updatedAt`. `ImportJob` keeps the uploaded file's name,
the statement's IBAN, date, and holder name when the file states them (BAC), the counts shown
in the summary, and the result of comparing the imported totals with the totals the bank
printed in the file. Its `updatedAt` is set on every status change, and `getImport` reports
a job stuck in `UPLOADING` or `PROCESSING` past those limits as `FAILED`. The four `...Count`
fields of `ChecksumResult` are set only for BAC, whose `Total` line also prints the number of
debits and credits; `ok` then needs the counts to match as well as the sums.

---
## 2. Next.js layer

This section is the front end. It has four parts, and a page is not finished until it
follows all four:

| Part | What it fixes |
|---|---|
| [2a. Controllers and session](#2a-controllers-and-session) | Which Server Action or loader each page calls |
| [2b. App shell and UI kit](#2b-app-shell-and-ui-kit) | Navigation, the shared components, the colour and type tokens, and the rules every page follows |
| [2c. Charts](#2c-charts) | The chart components, their geometry, and which question each chart answers |
| [2d. Pages](#2d-pages) | For every page: its layout (wireframe), its sections in order, its states, and its exact wording |

**Why the screens are specified.** The sequence diagrams describe one story at a time. A
screen shows several stories at once, and nothing else in the design says which one leads,
what is a chart and what is a table, or what the page says when there is no data. Without
this section a generator stacks the stories in the order they are numbered and prints each
diagram's last message as a line of text.

### 2a. Controllers and session

Pages are React Server Components. Server Actions are the UI controllers: they read the
session, call the API through `ApiClient`, and return data or errors to the page.
`ApiClient` uses the request and response types from `shared/`, so the UI and `ApiFn` agree
on the contract.

```mermaid
classDiagram
    direction LR
    class SessionService {
        +getSession(cookies) Session
        +requireIdToken(cookies) string
        +refresh(session) Session
        +signOut(cookies) void
    }
    class Session {
        +string userId
        +string idToken
        +string refreshToken
        +number expiresAt
    }
    class ApiClient {
        -string baseUrl
        +get(path, token) Response
        +post(path, body, token) Response
        +patch(path, body, token) Response
        +put(path, body, token) Response
        +delete(path, token) Response
    }
    class AuthActions {
        <<Server Actions>>
        +signUp(email, password) void
        +confirmSignUp(email, code) void
        +signIn(email, password) void
        +signOut() void
    }
    class TransactionActions {
        <<Server Actions>>
        +createTransaction(input) Transaction
        +updateTransaction(id, changes) TransactionUpdate
        +listTransactions(from, to) TransactionList
        +deleteTransaction(id, version) void
    }
    class AccountActions {
        <<Server Actions>>
        +listAccounts() Account[]
        +createAccount(input) Account
        +updateAccount(id, changes) Account
    }
    class ImportActions {
        <<Server Actions>>
        +startImport(accountId, fileName, sha256, size) ImportStart
        +getImport(id) ImportJob
        +reportUploadFailed(id) void
    }
    class ReviewActions {
        <<Server Actions>>
        +listReview() ReviewList
        +mergeDuplicate(keepId, dropId, keepVersion, dropVersion) void
        +dismissDuplicate(id, version) void
        +retryMessage(messageId) IngestResult
        +saveRule(merchantKey, categoryId, tagIds, kind) RuleSaved
    }
    class ConnectionActions {
        <<Server Actions>>
        +connectGmail() GmailSetup
        +listConnections() ConnectionView[]
        +rotateGmail(id) GmailSetup
        +revokeConnection(id) void
    }
    class BudgetActions {
        <<Server Actions>>
        +createBudget(input) Budget
        +updateBudget(id, changes) Budget
        +deleteBudget(id, version) void
        +getProgress() BudgetProgress[]
        +getBurndown(id) BurndownSeries
    }
    class InvestmentActions {
        <<Server Actions>>
        +recordInvestment(input) InvestmentTransaction
        +correctInvestment(id, changes) InvestmentTransaction
        +removeInvestment(id, version) void
        +listInvestments() InvestmentTransaction[]
        +listBrokers() Broker[]
        +createBroker(name, fees) Broker
        +updateBroker(id, fees, version) Broker
        +quote(ticker) Quote
        +getValuation() Valuation
        +getLiquidation() Liquidation
        +getFlows(months) InvestmentMonthRollup[]
    }
    class CatalogActions {
        <<Server Actions>>
        +listCatalog() Catalog
        +createCategory(name) Category
        +createTag(name) Tag
    }
    class SettingsActions {
        <<Server Actions>>
        +getSettings() SettingsView
        +updateSettings(changes) SettingsView
    }
    class AnalyticsLoader {
        <<server-side data loader>>
        +spendingByCategory(month, currency) CategoryBreakdown
        +spendingByTag(month, currency) TagBreakdown
        +monthlyTotals(from, to) SpendingSummary
    }
    SessionService --> Session
    AuthActions --> SessionService
    TransactionActions --> SessionService
    TransactionActions --> ApiClient
    AccountActions --> ApiClient
    ImportActions --> ApiClient
    ReviewActions --> ApiClient
    ConnectionActions --> ApiClient
    BudgetActions --> ApiClient
    InvestmentActions --> ApiClient
    CatalogActions --> ApiClient
    SettingsActions --> ApiClient
    AnalyticsLoader --> SessionService
    AnalyticsLoader --> ApiClient
```

Every Server Action and the `AnalyticsLoader` call `SessionService` first; only one of those
edges is drawn to keep the diagram readable. `SessionService` keeps the Cognito tokens in
`HttpOnly`, `SameSite=Strict` cookies and gives `ApiClient` the ID token to send as a bearer
token, so browser JavaScript never sees it. The CSV upload itself goes from the browser
straight to S3 using the presigned form returned by `startImport`.

`AuthActions` are the only actions that do not call `ApiClient`: the sign-up, confirm, and
sign-in pages (`/sign-up`, `/sign-up/confirm`, `/sign-in`) call Cognito directly
(`SignUp`, `ConfirmSignUp`, `InitiateAuth` with `USER_PASSWORD_AUTH`), because there is no
user token yet and they touch no user data. `signIn` hands the tokens to `SessionService`;
`signOut` clears its cookies. `proxy.ts` sends a request without a session cookie to
`/sign-in`. `deleteTransaction` (01-S10) sends the version the dialog was opened with.
`updateTransaction` sends no version and returns `TransactionUpdate {transaction,
offerRule}`; `offerRule` is `{merchantKey}` when the remember question should be asked, and
`null` otherwise. `saveRule` returns `RuleSaved {rule, filed}`, where `filed` is the number of
waiting transactions the new rule filed (02-S05).

A Server Action never throws to the page. It returns `{ok: true, data}` or
`{ok: false, code, message, fields}`, where `fields` maps a field name to its message for a
`ValidationError`. The form shows `fields` under the matching `FormField` and anything else in
a `Toast` (section 2b). The loaders of a page's list (`listTransactions`, `listReview`,
`listConnections`) are the exception: a failed call throws, so the page's `error.tsx` renders
instead of an empty list, and the shell's stale-connection check shows its own error line
("The Gmail connection could not be checked. Reload the page to try again.").

### 2b. App shell and UI kit

Every signed-in page is rendered inside `AppShell`, and every page is built only from the
components below. They live in `app/ui/`, are styled with Tailwind CSS utilities that read
the `Theme` tokens, and use no component library.

```mermaid
classDiagram
    direction LR
    class AppShell {
        <<server component, app/(app)/layout.tsx>>
        +number reviewCount
        +ConnectionView staleConnection
        +render(children) Element
    }
    class PrimaryNav {
        <<client component>>
        +NavItem[] primary
        +NavItem[] more
        +string currentPath
    }
    class NavItem {
        +string label
        +string href
        +number badge
    }
    class QuickAddTransaction {
        <<client component>>
        +Account[] accounts
        +Catalog catalog
        +submit() void
    }
    class PageHeader {
        +string title
        +string subtitle
        +Tabs tabs
        +Element primaryAction
    }
    class Section {
        +string title
        +string description
        +Element action
    }
    class StatTile {
        +string label
        +string value
        +Delta delta
        +string caption
        +string href
    }
    class Delta {
        +number amountMinor
        +string currency
        +number bps
        +boolean upIsGood
    }
    class Money {
        +number amountMinor
        +string currency
        +boolean signed
    }
    class DataTable {
        +Column[] columns
        +Row[] rows
        +string caption
    }
    class Tabs {
        +TabItem[] items
        +string current
    }
    class MonthPicker {
        +string month
        +string latestMonthWithData
        +string currentMonth
        +string earliestMonth
    }
    class Dialog {
        <<client component>>
        +string title
        +open() void
        +close() void
    }
    class ConfirmDialog {
        <<client component>>
        +string title
        +string consequence
        +string confirmLabel
    }
    class FormField {
        +string label
        +string hint
        +string error
    }
    class Button {
        +string variant
        +boolean pending
    }
    class ChipSelect {
        <<client component>>
        +Option[] options
        +string[] selected
    }
    class CopyField {
        <<client component>>
        +string label
        +string value
        +boolean multiline
    }
    class Stepper {
        +string[] steps
        +number current
    }
    class Badge {
        +string label
        +string tone
    }
    class StatusBadge {
        +string status
        +string label
    }
    class Disclosure {
        +string summary
    }
    class EmptyState {
        +string title
        +string body
        +Element[] actions
    }
    class ErrorState {
        +string message
        +retry() void
    }
    class Skeleton {
        <<loading.tsx of each route>>
    }
    class Toast {
        <<client component>>
        +string message
        +string tone
        +Element action
    }
    class Theme {
        <<design tokens, app/globals.css>>
    }
    AppShell *-- PrimaryNav
    AppShell *-- QuickAddTransaction
    AppShell *-- Toast
    PrimaryNav *-- NavItem
    PageHeader o-- Tabs
    PageHeader o-- MonthPicker
    PageHeader o-- Button
    StatTile o-- Delta
    StatTile ..> Money
    Delta ..> Money
    DataTable ..> Money
    QuickAddTransaction *-- Dialog
    ConfirmDialog --|> Dialog
    Dialog o-- FormField
    Dialog o-- Button
    Section o-- EmptyState
    AppShell ..> Theme
```

**`AppShell`.** One layout for every signed-in route. It calls `ReviewActions.listReview()`
for the badge count and `ConnectionActions.listConnections()` for the stale banner.

```mermaid
block-beta
    columns 6
    brand["Finance App"] nav["Dashboard · Transactions · Review (3) · Budgets · Portfolio"]:3 more["More"] add["Add transaction"]
    banner["Banner, only while the Gmail connection is stale: 'Bank emails stopped arriving on Oct 29.' Reconnect"]:6
    page["Page content: PageHeader, then Sections on a 2-column grid, max width 1200 px, centred"]:6
```

| Element | Rule |
|---|---|
| Brand | "Finance App", links to `/dashboard` |
| Primary items | Dashboard `/dashboard`, Transactions `/transactions`, Review `/review`, Budgets `/budgets`, Portfolio `/portfolio`, in that order |
| Review badge | `ReviewList.count` next to "Review"; hidden at 0 |
| More menu | Accounts `/accounts`, Import a statement `/import`, Connections `/connections`, Settings `/settings`, Sign out |
| Current item | The item whose `href` starts the current path has `aria-current="page"`, bold text, and a 2 px accent underline. "Money in and out" (`/cashflow`) marks Dashboard as current |
| Add transaction | `secondary` `Button` at the right of the bar on every page. Opens `QuickAddTransaction` in a `Dialog`, so an entry never leaves the page it started from (01-S03) |
| Phone (under 640 px) | The top bar keeps the brand, "Add", and "More". The five primary items move to a fixed bottom tab bar of five text labels; targets are at least 44 px high |
| Stale banner | Shown on every page while any connection `isStale` (01-S09), with a "Reconnect" link to `/connections` |

**UI kit.** One row per component: what it is for and the rule that keeps pages consistent.

| Component | Use | Rule |
|---|---|---|
| `PageHeader` | Top of every page | Title (one `h1`), optional one-line subtitle, optional `Tabs` or `MonthPicker`, and at most **one** primary `Button` at the right |
| `Section` | A titled card | White card on the page plane, 1 px border, 8 px radius, 24 px padding, `h2` title. A section never contains another card |
| `StatTile` | One headline number | Label above (sentence case), value at 28 px semibold in proportional figures, optional `Delta`, optional one-line caption. Tiles sit in a row of 2 on phones and 4 from 1024 px |
| `Delta` | A gain, loss, or difference | Always a sign, an arrow (▲ or ▼), and the amount or percent: "▲ +$3.87 (+1.3%)". Positive tone when the direction is good, negative when it is bad, never colour alone |
| `Money` | Every amount | `Intl.NumberFormat`: `$1,234.56` for USD, `₡14,000` for CRC (no decimals). Negative amounts use a minus sign, "−$52.30". `signed` adds "+" to positive amounts |
| `DataTable` | Any list with columns | Text columns left, numbers right in tabular numerals, header row in secondary text. Under 640 px each row becomes a stacked card with the first column as its title. No horizontal scrolling |
| `Tabs` | Views of one page | Links, not buttons: the current tab is in the URL (`?tab=`), so a tab can be opened directly and works without client JavaScript |
| `MonthPicker` | Every month-based page | "‹ Oct 2026 ›". Opens on the current month. When the current month has no data it opens on `latestMonthWithData` instead. The next arrow is disabled on the current month, and the previous arrow on `earliestMonth` when one is given (the dashboard's first month with any transaction). The month is in the URL (`?month=2026-10`), with the page's other parameters kept |
| `Dialog` | Every create and edit form | Native `<dialog>` opened with `showModal()`: title, fields, then "Cancel" (secondary) and one primary button at the bottom right. Closes on success and shows a `Toast`. Full screen under 640 px |
| `ConfirmDialog` | Every destructive action | States the consequence in one sentence and names the action on its button ("Disconnect"), never "OK" |
| `FormField` | Every input | Visible label above, optional hint under the label in secondary text, error under the input in negative tone with `aria-describedby`. Placeholders are examples, never the label |
| `Button` | Every action | Variants `primary` (accent fill), `secondary` (border), `destructive` (negative text and border, never a filled red block), `link`. One height (36 px; 44 px on phones), width fits the label, never the width of the page. While its action runs it is disabled and reads "Saving…" |
| `ChipSelect` | Choosing several categories or tags | Each option is a toggle chip (`aria-pressed`). Replaces native multi-select list boxes. An empty option list shows a hint and a link to create one |
| `CopyField` | A value the user must copy | Read-only monospace value with a "Copy" button that changes to "Copied" for 2 s. `multiline` shows a code block capped at 8 lines with "Show all" |
| `Stepper` | A task with ordered steps | Numbered steps with the current one marked (`aria-current="step"`) |
| `Badge` | A category, tag, or type on a row | Small pill, neutral tone by default |
| `StatusBadge` | A state | Icon, label, and tone together: ● Working (good), ◔ Waiting (neutral), ▲ Stopped (critical), ◷ Older price (warning) |
| `Disclosure` | Detail that is not needed at first glance | Native `<details>`. Used for "How this is calculated", "Show as table", and long tails |
| `EmptyState` | A page or section with no data | Title that says what is missing, one sentence that says what fills it, and one or two actions. A page with no data at all shows **one** `EmptyState` in place of its sections, not one empty card per section |
| `ErrorState` | A failed load (`error.tsx`) | The API's `message` in plain words and a "Try again" button |
| `Skeleton` | A loading route (`loading.tsx`) | Grey blocks in the shape of the page's tiles and sections. Shown only on first load, never when data refreshes |
| `Toast` | The result of an action | Bottom of the screen, `role="status"`, disappears after 5 s, may carry one action |

**`Theme`.** The tokens are CSS custom properties declared once in `app/globals.css` and
exposed to Tailwind with `@theme`. Components use the role, never a raw hex value. The
application is light only in this iteration: `:root` sets `color-scheme: light` and the
starter template's `prefers-color-scheme: dark` block is removed, so a device in dark mode
does not get a half-dark page.

| Token | Value | Used for |
|---|---|---|
| `--color-page` | `#f9f9f7` | Page background |
| `--color-surface` | `#fcfcfb` | Cards, dialogs, the chart surface |
| `--color-text` | `#0b0b0b` | Primary text, values (19.2:1 on surface) |
| `--color-text-secondary` | `#52514e` | Labels, hints, table headers, axis labels (7.7:1) |
| `--color-border` | `#e1e0d9` | Card borders, table rules, chart gridlines |
| `--color-axis` | `#c3c2b7` | Chart baselines, disabled controls, muted bars |
| `--color-accent` | `#256abf` | Primary buttons, links, current nav item (white text on it is 5.4:1) |
| `--color-positive` | `#006300` | Text and arrow of a good `Delta` (7.4:1) |
| `--color-negative` | `#b42828` | Text and arrow of a bad `Delta`, field errors, destructive buttons (6.3:1) |
| `--color-good` | `#0ca30c` | Fill of a "good" `StatusBadge` icon |
| `--color-warning` | `#fab219` | Fill of a "warning" icon and the tint of warning banners; its label is always primary text |
| `--color-critical` | `#d03b3b` | Fill of a "critical" icon and of an exceeded `Meter` |
| `--color-series-1` … `-6` | `#2a78d6`, `#eb6834`, `#1baf7a`, `#eda100`, `#e87ba4`, `#008300` | Chart series, always in this order (section 2c) |
| `--color-series-1-track` | `#cde2fb` | Unfilled part of a `Meter` |
| Font | `system-ui, -apple-system, "Segoe UI", sans-serif`; monospace only in `CopyField` and IBANs | One family, no display face |
| Type scale | 13, 14 (body), 16, 20 (`h2`), 24 (`h1`), 28 (tile value) px | Nothing smaller than 13 px |
| Spacing | 4, 8, 12, 16, 24, 32 px | Gaps between sections 24 px, inside a section 16 px |
| Radius | 8 px cards and dialogs, 6 px inputs and buttons, 999 px chips and badges | |

Status colours (`good`, `warning`, `critical`) are reserved for states and are never used
as a chart series; series colours are never used for a state.

**Rules every page follows**

| # | Rule |
|---|---|
| 1 | **The answer comes first.** Order on every page: `PageHeader`, then `StatTile` row, then charts, then tables. A user who reads only the top of the page has the page's answer |
| 2 | **Forms open in a `Dialog`.** A create or edit form is never permanently open on a page and never sits under the data it adds to. It opens from the header's primary button or from a row's "Edit". The one exception is a single-field add (a new category or tag on `/settings`), which may sit inline in its own section |
| 3 | **One primary action per page**, in the `PageHeader`. Everything else, including the shell's "Add transaction", is `secondary` or `link`. Destructive actions are `destructive` and always confirmed |
| 4 | **Three states per route.** `loading.tsx` renders the `Skeleton`, `error.tsx` renders `ErrorState`, and a page with no data renders one `EmptyState` |
| 5 | **Months.** Month pages use `MonthPicker` and its default. A month is written "Oct 2026" everywhere, including chart axes; a day is "Oct 14" (with the year only when it is not the current year); a time is "3:00 PM" in Costa Rica time |
| 6 | **Money.** Every amount goes through `Money`, in its own currency (`amountMinor` in minor units of `currency`), with no amount in another currency beside it; totals are kept per currency and a page shows one currency at a time (`requirements-changes.md`, "Dashboard currency"). The one exception is the Transactions page's combined estimate (feature 05): it follows the per-currency figures it combines, never replaces them, marks each figure "≈", and states its rate, the rate's date, and its source on the same line. A gain or loss goes through `Delta`, signed with + or − |
| 7 | **Layout.** Content is centred with a maximum width of 1200 px. Sections sit on a 2-column grid from 1024 px and in one column below it, in the order of the page's wireframe read left to right, top to bottom. At 360 px nothing scrolls sideways and no figure is cut off |
| 8 | **Accessibility.** Text contrast is at least 4.5:1. Nothing is told by colour alone: states have an icon and a label, chart series have a label. Every input has a visible label, focus is always visible, and every action is reachable by keyboard |
| 9 | **Feedback.** Every action shows that it is running (rule on `Button`), and ends in a `Toast` or in field errors. A row that was acted on is removed or updated without reloading the page |
| 10 | **Wording.** Interface text comes from the copy tables in section 2d. Words from this design never appear on screen: no "ingest token", "rebuild", "rollup", "kind", "MiB", "priced holdings", or "none selected = all" |

### 2c. Charts

Charts are hand-written SVG and HTML components in `app/ui/charts/`. There is no chart
library. They are rendered on the server from their props, so a chart is on the page as
soon as it loads and is readable without any interaction (04-S01). `scale` holds the only
arithmetic, as pure functions with unit tests.

A chart is drawn only when it answers a question a story asks, and it shows only recorded
or current figures: nothing is projected or recommended (one-pagers 04 and 07).

```mermaid
classDiagram
    direction LR
    class ChartFrame {
        +string title
        +string summary
        +LegendItem[] legend
        +TableData table
        +number minPoints
        +string notEnoughData
    }
    class LegendItem {
        +string label
        +number seriesSlot
    }
    class BarList {
        +BarRow[] rows
        +number maxRows
        +string tailLabel
    }
    class BarRow {
        +string label
        +number valueMinor
        +number shareBps
        +number markerMinor
        +string markerLabel
        +boolean muted
    }
    class SegmentedBar {
        +Segment[] parts
        +string variant
    }
    class Segment {
        +string label
        +number valueCents
        +number seriesSlot
    }
    class ColumnChart {
        +string[] months
        +ColumnSeries[] series
    }
    class ColumnSeries {
        +string label
        +number seriesSlot
        +number[] valuesCents
    }
    class LineChart {
        +string[] dates
        +LineSeries[] series
        +ReferenceLine limit
    }
    class LineSeries {
        +string label
        +number[] valuesCents
        +boolean context
    }
    class ReferenceLine {
        +string label
        +number valueCents
    }
    class Meter {
        +Currency currency
        +number valueMinor
        +number limitMinor
        +number markerMinor
        +string markerLabel
    }
    class scale {
        <<pure functions, scale.ts>>
        +linear(domainMax, rangePx)$ Function
        +niceTicks(max, count)$ number[]
        +bandPositions(count, widthPx)$ number[]
    }
    ChartFrame o-- BarList
    ChartFrame o-- SegmentedBar
    ChartFrame o-- ColumnChart
    ChartFrame o-- LineChart
    ChartFrame *-- LegendItem
    BarList *-- BarRow
    SegmentedBar *-- Segment
    ColumnChart *-- ColumnSeries
    LineChart *-- LineSeries
    LineChart o-- ReferenceLine
    ColumnChart ..> scale
    LineChart ..> scale
    BarList ..> scale
```

**Which chart answers which question**

| Chart | Page | Question it answers | Story | Component | Data |
|---|---|---|---|---|---|
| Where the money went | Dashboard | Which categories (or tags) took the largest share of what I spent? | 04-S01, 04-S03 | `BarList` | `CategoryShare[]` or `TagTotal[]` |
| Budgets | Dashboard, Budgets | How much of each budget have I used, and am I ahead of an even pace? | 03-S11 | `Meter` | `BudgetProgress` (amounts in the budget's currency) |
| Burn-down | Budgets | When in the period did this budget's money go? | 03-S11 | `LineChart` | `BurndownSeries` (amounts in the budget's currency) |
| Money in and out | Dashboard, Money in and out | When did money arrive, and how did spending track it? | 04-S06 | `ColumnChart` | `MonthTotal[]` |
| What I hold | Portfolio | How is my money split across my holdings? | 07-S02 | `SegmentedBar` | `HoldingValue.marketValueCents`, `shareBps` |
| Value against what I paid | Portfolio | Is each holding worth more or less than it cost me, fees included? | 07-S02, 07-S04 | `BarList` with marker | `HoldingValue` |
| If I sold everything today | Portfolio | How much of the market value would reach my bank, and what takes the rest? | 07-S05 | `SegmentedBar` | `BrokerExit` |
| What I have put in | Portfolio | How much have I deposited each month, and what did fees cost? | 07-S04 | `ColumnChart` | `InvestmentMonthRollup[]` |

**`ChartFrame`** wraps every chart: an `h3` title, a one-sentence `summary` that states the
answer in words ("Groceries took 34% of Oct 2026"), the legend, the chart, and a
`Disclosure` "Show as table" holding the same numbers in a `DataTable`. The chart is a
`<figure>` whose SVG has `role="img"` and `aria-label` equal to the summary. When the data
has fewer points than `minPoints`, the frame shows the `notEnoughData` sentence and the
table instead of the chart, never an empty or one-point chart.

**Rules for every chart**

- **Responsive.** SVG charts use a `viewBox` and `width: 100%` with a fixed height that
  includes the axis labels (`ColumnChart` 240 px, `LineChart` 220 px).
- **Text is never in a series colour.** Labels, values, and legends use the text tokens; the
  coloured mark or swatch beside them carries identity. Axis ticks use tabular numerals.
- **Series colours follow the thing, in a fixed order.** A series keeps its slot whatever
  its rank. Fixed slots: money in 1, spending 2; deposited 1, withdrawn 2; to your bank 1,
  selling fees 2, withdrawal fee 3. Holdings take slots 1 to 6 in alphabetical order of
  ticker. Past six parts, the smallest fold into "Other" in `--color-axis`.
- **Never colour alone.** Two or more series always have a legend of swatch plus label
  above the chart; a single series has no legend because the title names it.
- **Marks.** Bars and columns are at most 24 px thick with a 4 px radius on the data end
  and a square end on the baseline. Lines are 2 px with round joins. Touching marks are
  separated by a 2 px gap in the surface colour, never by an outline. Gridlines are 1 px
  solid in `--color-border`.
- **Labels are sparing.** Label the latest or the largest point; the axis and the table
  carry the rest. A label that does not fit inside its mark moves outside it or is dropped,
  and is never clipped.
- **Every mark has a `<title>`** with its name, amount, and share, which gives a native
  hover tooltip and an accessible name without client JavaScript. The tooltip is never the
  only place a value can be read.
- **No dual axes, no pie or donut, no animation.**

**Geometry of each component**

| Component | How it is drawn |
|---|---|
| `BarList` | HTML rows on a CSS grid: label, bar, share, amount. The bar column takes all the remaining width (at least 40% of the row); under 640 px the bar drops under the label at full width. Bar length is `value ÷ scale maximum`, where the scale maximum is the largest value or marker in the list, so the largest fills the track and a marker is never outside it. Bars are 12 px thick in `--color-series-1` (one hue: the rows are ranked, not different series); `muted` rows use `--color-axis`. Rows come in the order the page gives them (the dashboard's from `app/lib/breakdown.ts`: largest first, rows below zero after them with their amount and no bar, `muted` rows last). Only `maxRows` (6) are shown; the rest are summed in one line, "9 smaller categories · ₡382,100", that opens them in a `Disclosure`; for tags, whose amounts overlap, the line is "{n} more tags" with no amount. A row with `markerMinor` draws a 2 px tick in `--color-text` at `marker ÷ scale maximum` across the track, with `markerLabel` in its `<title>` and printed under the row's label ("Paid $300.15", "Limit $300") |
| `SegmentedBar` | One whole split into at most six parts, widths proportional to the values, 2 px gaps. `tall`: 28 px high, 4 px corners, the share ("46%") printed in white inside a block that is at least 48 px wide (near-black on slot 4), and a legend listing each part's name, amount, and share. `thin`: 8 px, fully rounded, no text. A part of zero draws nothing. It is drawn only when there are at least two parts above zero |
| `ColumnChart` | Months on the x axis, one group of columns per month, a 2 px gap between the columns of a group. The y axis starts at 0 and has four `niceTicks` with gridlines; tick labels are whole units of the currency shown ("₡100,000", "$1,000"). X labels are the short month ("Oct"), with the year under the first month and under every January. A zero value draws no column and prints "₡0" or "$0" on the baseline, so a month without income reads as zero and not as a gap (04-S06). Only the latest month's columns carry a value label. `minPoints` is 3 months with data |
| `LineChart` | Days on the x axis from the period start to the period end, labelled at the start, today, and the end. The main series is a 2 px line in `--color-series-1` that ends today in an 8 px dot with a 2 px surface ring and the label "Spent $136". A `context` series (the even pace) is a 2 px line in `--color-axis` labelled "Even pace" at its end. `limit` is a 1 px line in `--color-text-secondary` across the plot, labelled "Limit $90" above its right end. The y axis covers the larger of the limit and the amount spent |
| `Meter` | A thin bar for one ratio against a limit: 8 px, fully rounded, track in `--color-series-1-track`, fill in `--color-series-1` for `min(value ÷ limit, 1)`. At or over the limit the fill is `--color-critical` and the row gains a ▲ icon. `markerCents` draws a 2 px tick in `--color-text` (the even pace for today). The figures are always printed beside it: "$136 of $90 · 151% · $46 over". The bar is never the only carrier of the number (03-S11) |

### 2d. Pages

Each page is a class that composes its own components (in the page's folder) from the UI
kit and the charts, and reads its data through the controllers of section 2a.

```mermaid
classDiagram
    direction LR
    class DashboardPage {
        <<page /dashboard>>
        +string month
        +string groupBy
    }
    class CashflowPage {
        <<page /cashflow>>
    }
    class TransactionsPage {
        <<page /transactions>>
        +string month
    }
    class ReviewPage {
        <<page /review>>
        +string tab
    }
    class BudgetsPage {
        <<page /budgets>>
        +string open
    }
    class PortfolioPage {
        <<page /portfolio>>
        +string tab
    }
    class AccountsPage {
        <<page /accounts>>
    }
    class ImportPage {
        <<page /import>>
    }
    class ConnectionsPage {
        <<page /connections>>
    }
    class SettingsPage {
        <<page /settings>>
    }
    class SignInPage {
        <<page /sign-in>>
    }
    class SignUpPage {
        <<page /sign-up>>
    }
    class ConfirmSignUpPage {
        <<page /sign-up/confirm>>
    }
    class SpendingBreakdown {
        +CategoryBreakdown byCategory
        +TagBreakdown byTag
    }
    class BudgetStrip {
        +BudgetProgress[] budgets
    }
    class TransactionTable {
        +Transaction[] transactions
    }
    class TransactionRow {
        <<client component>>
        +Transaction transaction
        +open() void
    }
    class TransactionDialog {
        <<client component>>
        +Transaction transaction
        +Catalog catalog
        +submit() void
        +offerRule() void
        +delete() void
    }
    class ReviewInbox {
        +ReviewList list
        +string tab
    }
    class UncategorizedRow {
        <<client component>>
        +string transactionId
        +file(categoryId) void
    }
    class ReviewRow {
        <<client component>>
        +string messageId
        +retry() void
    }
    class DuplicatePairs {
        +DuplicatePair[] pairs
    }
    class PairActions {
        <<client component>>
        -string keep
        +merge() void
        +keepBoth() void
    }
    class BudgetCard {
        +BudgetProgress progress
        +paceText() string
    }
    class BudgetDialog {
        <<client component>>
        +Budget budget
        +Catalog catalog
        +submit() void
    }
    class BurndownSection {
        +BurndownSeries series
    }
    class PortfolioOverview {
        +Valuation valuation
        +Liquidation liquidation
        +InvestmentMonthRollup[] flows
    }
    class HoldingsTable {
        +HoldingValue[] holdings
        +BrokerCash[] cash
        +breakdown(holding) Disclosure
    }
    class LiquidationSection {
        +Liquidation liquidation
    }
    class InvestmentTable {
        +InvestmentTransaction[] transactions
    }
    class RecordInvestmentButton {
        <<client component>>
        +open() void
    }
    class BrokerButton {
        <<client component>>
        +Broker broker
        +open() void
    }
    class InvestmentRowActions {
        <<client component>>
        +InvestmentTransaction transaction
        +edit() void
        +remove() void
    }
    class InvestmentForm {
        <<client component>>
        -string type
        -FeeSuggestion suggestion
        -boolean feeEdited
        +onTypeChange(type) void
        +onTickerBlur(ticker) void
        +recalculate() void
        +submit() void
    }
    class BrokerFeesForm {
        <<client component>>
        +submit(broker) void
    }
    class FeeCalculator {
        <<shared pure functions>>
    }
    class AccountButton {
        <<client component>>
        +Account account
        +open() void
    }
    class AccountDialog {
        <<client component>>
        +submit() void
    }
    class ImportWizard {
        <<client component>>
        +number step
        +hashFile() string
        +upload() void
        +poll() void
    }
    class ResultView {
        +ImportJob job
    }
    class GmailActions {
        <<client component>>
        +string activeId
        +boolean reconnect
        +GmailSetup setup
        +connect() void
        +replaceKey() void
        +disconnect() void
    }
    class PreferencesForm {
        <<client component>>
        +UserSettings settings
        +submit() void
    }
    class CatalogEditor {
        <<client component>>
        +Catalog catalog
        +addCategory(name) void
        +addTag(name) void
    }
    DashboardPage --> AnalyticsLoader
    DashboardPage --> BudgetActions
    DashboardPage *-- SpendingBreakdown
    DashboardPage *-- BudgetStrip
    CashflowPage --> AnalyticsLoader
    TransactionsPage --> TransactionActions : list with latestMonthWithData
    TransactionsPage --> AccountActions
    TransactionsPage --> CatalogActions
    TransactionsPage *-- TransactionTable
    TransactionTable *-- TransactionRow
    TransactionRow *-- TransactionDialog
    TransactionDialog --> TransactionActions : updateTransaction, deleteTransaction
    TransactionDialog --> ReviewActions : saveRule
    SignInPage --> AuthActions
    SignUpPage --> AuthActions
    ConfirmSignUpPage --> AuthActions
    ReviewPage --> ReviewActions
    ReviewPage --> CatalogActions
    ReviewPage *-- ReviewInbox
    ReviewInbox *-- UncategorizedRow
    UncategorizedRow --> TransactionActions : updateTransaction
    UncategorizedRow --> ReviewActions : saveRule
    ReviewInbox *-- ReviewRow
    ReviewInbox *-- DuplicatePairs
    DuplicatePairs *-- PairActions
    ReviewRow --> ReviewActions : retryMessage
    PairActions --> ReviewActions : mergeDuplicate, dismissDuplicate
    BudgetsPage --> BudgetActions
    BudgetsPage --> CatalogActions
    BudgetsPage *-- BudgetCard
    BudgetsPage *-- BudgetDialog
    BudgetsPage *-- BurndownSection
    PortfolioPage --> InvestmentActions
    PortfolioPage *-- PortfolioOverview
    PortfolioPage *-- InvestmentTable
    PortfolioPage *-- InvestmentForm
    PortfolioPage *-- BrokerFeesForm
    PortfolioPage *-- RecordInvestmentButton
    PortfolioPage *-- BrokerButton
    InvestmentTable *-- InvestmentRowActions
    RecordInvestmentButton *-- InvestmentForm : opens
    BrokerButton *-- BrokerFeesForm : opens, empty or for one broker
    InvestmentRowActions --> InvestmentForm : Edit
    InvestmentRowActions --> ConfirmDialog : Remove
    InvestmentRowActions --> InvestmentActions : removeInvestment
    PortfolioOverview *-- HoldingsTable
    PortfolioOverview *-- LiquidationSection
    InvestmentForm --> FeeCalculator : live fee suggestion
    InvestmentForm --> InvestmentActions : quote, record
    BrokerFeesForm --> InvestmentActions : create, update broker
    AccountsPage --> AccountActions
    AccountsPage *-- AccountButton
    AccountButton *-- AccountDialog
    ImportPage --> AccountActions
    ImportPage --> ImportActions
    ImportPage *-- ImportWizard
    ImportPage *-- ResultView : a past import by id
    ImportWizard *-- AccountDialog : no account yet
    ConnectionsPage --> ConnectionActions
    ConnectionsPage *-- GmailActions
    GmailActions --> ConnectionActions : connectGmail, rotateGmail, revokeConnection
    SettingsPage --> SettingsActions
    SettingsPage --> CatalogActions
    SettingsPage *-- PreferencesForm
    SettingsPage *-- CatalogEditor
```

The classes of sections 2a to 2c that appear here (`AnalyticsLoader`, the `...Actions`) are
the same ones; they are not redrawn with their members. A class without a stereotype is a
server component. A page renders its lists on the server and keeps only the part that needs
the browser in a small client component (a row's own content is rendered on the server and
passed in as its children):
`TransactionRow` (opens the detail), `ReviewRow` ("Try again"), `PairActions` (the keep
choice and the two decisions), `GmailActions` (Connect, Replace the key, Disconnect, their
confirmations, and the one-time key), `AccountButton` ("Add an account", "Edit"), and the Portfolio's
`RecordInvestmentButton`, `BrokerButton`, and `InvestmentRowActions`
(constitution III; feature 001 T163, T178). Feature 02's "To categorize" rows follow the same
pattern: `UncategorizedRow` holds the row's category select. Each page below has the same four
parts: the question it answers, a wireframe (blocks are in reading order; a row of blocks
is one row of the desktop grid and stacks top to bottom on a phone), a table of its
sections, and a table of its wording. Text in the wording tables is used as written;
`{braces}` mark values.

#### Dashboard `/dashboard`

**Question:** where did this month's money go, and am I inside my budgets?
**Data:** three calls (04-S01a, 004 research R5). `monthlyTotals` for the 12 months ending
with the current month, which returns both currencies, `firstMonth`, `accountCurrencies`,
and, when none of the twelve has data, `latestEarlierMonth`; `spendingByCategory(month,
currency)` or `spendingByTag(month, currency)`; and `getProgress()`. The pure function
`app/lib/dashboard-view.ts` picks the currency (the URL's; else the only one with data in the
twelve months; else the one all accounts share; else colones) and the month (the URL's,
clamped to `firstMonth` … the current month; else the current month if it has data; else the
latest of the twelve that has; else `latestEarlierMonth`). The switch "Colones | Dollars"
appears only when both currencies have data in the twelve months; nothing is remembered.
The tiles and the six-month chart are read from the same rows; a month older than the twelve
adds one call for the six months ending with it.

```mermaid
block-beta
    columns 4
    hdr["PageHeader: Dashboard · Tabs: Spending | Money in and out · MonthPicker · Colones | Dollars"]:4
    t1["StatTile<br/>Spent"] t2["StatTile<br/>Money in"] t3["StatTile<br/>Left over"] t4["StatTile<br/>To review"]
    brk["Section: Where the money went<br/>headline sentence · Category | Tag<br/>BarList"]:2 bud["Section: Budgets<br/>Meter per budget<br/>link: All budgets"]:2
    six["Section: Last 6 months<br/>ColumnChart: money in and spending · link: See 12 months"]:4
```

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader`, `Tabs`, `MonthPicker`, currency switch | Tabs "Spending" (`/dashboard`) and "Money in and out" (`/cashflow`); the `MonthPicker` (with `earliestMonth`) and, for a user with both currencies, the switch "Colones | Dollars" on one row, with the other-currency notice under it |
| 2 | Tiles | 4 × `StatTile` | Spent = `expenseMinor`; Money in = `incomeMinor` (the month's `MonthTotal` in the currency shown); Left over = income − spent as a `Delta`; To review = `ReviewList.count`, linking to `/review` |
| 3 | Where the money went | `SpendingBreakdown` → `ChartFrame` + `BarList` | Category view: the rows of `CategoryBreakdown`, ordered and folded by `app/lib/breakdown.ts` (largest share first, six rows and the tail, rows below zero after them, "Other" (`categoryId` `other`) and "Uncategorized" `muted` and last), share and amount at the right. Tag view (`?groupBy=tag`): one row per `TagTotal`, ranked by amount, six rows then "{n} more tags", with `markerMinor = limitMinor` only where exactly one monthly budget in the currency shown targets that tag alone |
| 4 | Budgets | `BudgetStrip` → `Meter` | The four running budgets in the currency shown with the highest `percent`, each with its name, `Meter`, and figures |
| 5 | Last 6 months | `ChartFrame` + `ColumnChart` | Money in (slot 1) and spending (slot 2) per month |

The headline comes from `app/lib/breakdown.ts`: it names the largest row that is neither
"Other" nor "Uncategorized": "Groceries took 10% of Oct 2026". A catch-all is never the
headline. When there is an "Uncategorized" row, a second line says how much is waiting and
links to Review.

| Where | Text |
|---|---|
| Tiles | "Spent", "Money in", "Left over", "To review" |
| To review at 0 | Value "0", caption "All caught up" |
| Headline | "{category} took {share}% of {month}" |
| Uncategorized line | "{share}% of {month} is not filed yet. Review {n} transactions" |
| Tag view note | "A purchase with two tags counts in both, so tags can add up to more than the total." |
| Tail row | "{n} smaller categories · {amount}" |
| Budgets, none | "No budgets yet" · "Set a limit for a category or a tag to see it here." · button "Create a budget" |
| Last 6 months, under 3 months of data | "Trends appear after three months of data. You have {n} so far." |
| Whole page, no transactions at all | "Nothing to show yet" · "Import a statement, connect Gmail, or add a transaction to see where your money goes." · buttons "Import a statement", "Connect Gmail" |
| Currency switch | "Colones", "Dollars" |
| Other currency | "You also have dollar transactions in {month}." · "You also have colones transactions in {month}." |
| Month with nothing spent | "Nothing spent in {month}." |
| No headline | "No category stands out in {month}: everything is in Other or not filed yet." |
| Tag tail | "{n} more tags" |
| Untagged | "{amount} of {month}'s spending has no tag." |
| Tag limit | "Limit {amount}" |
| Budgets caption | "Each budget shows its current period." |
| Budgets, other currency only | "No budgets in {colones \| dollars}" · link "All budgets" |
| Error | "Your figures couldn't be loaded." · button "Try again" |
| Footnote | "All amounts in {colones \| dollars}. Transfers between your own accounts and card payments are not counted." |

#### Money in and out `/cashflow`

**Question:** when did money arrive, and how did spending track it?
**Data:** `monthlyTotals` for the last 12 months, with the dashboard's currency rule and
switch (`?currency=`). The page shows the months from the first one with data in the
currency shown to the current one, so months before the user had any data are not drawn.

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader`, `Tabs`, currency switch | Same tabs as the dashboard, "Money in and out" current; the switch "Colones | Dollars" for a user with both currencies |
| 2 | Tiles | 3 × `StatTile` | Money in, Spent, Left over for the months shown, with the range as caption ("Aug 2026 – Nov 2026") |
| 3 | Money in and out | `ChartFrame` + `ColumnChart` | Two labelled series, money in (slot 1) and spending (slot 2); a month without income prints "₡0" or "$0" |
| 4 | By month | `DataTable` | Month, Money in, Spent, Left over (a `Delta`), newest first, only the months shown |

| Where | Text |
|---|---|
| Chart title | "Money in and spending by month" |
| Under 3 months of data | "Trends appear after three months of data. You have {n} so far." (the tiles and the table are still shown) |
| No data | "Nothing to show yet" · same actions as the dashboard |
| Footnote | Same as the dashboard, naming the currency shown |

#### Transactions `/transactions`

**Question:** what exactly did I spend and receive this month?
**Data:** `listTransactions(from, to)` for the month, which also returns
`latestMonthWithData` for the `MonthPicker` default, `listAccounts()`, and `listCatalog()`.
Only when each currency of the month's summary has a spent or money in figure other than
zero (feature 05): `getSettings()` and `latestRate()` (`app/lib/fx-loader.ts`, `GET
/api/fx/rate` with a 2-second limit) in parallel.

```mermaid
block-beta
    columns 4
    hdr["PageHeader: Transactions · MonthPicker · primary: Add transaction"]:4
    sum["Summary line, per currency: 42 transactions · Spent ₡52,300 · $3,314.91 · In $2,018.67"]:4
    est["Secondary text, only with both currencies: the combined estimate, or why there is none"]:4
    tbl["Section: TransactionTable, grouped by day, newest first<br/>Merchant · Category and tags · Account · Type · Amount<br/>a row (TransactionRow) opens TransactionDialog"]:4
```

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader`, `MonthPicker` | Primary "Add transaction" opens the same `QuickAddTransaction` dialog as the shell's button. No form on the page |
| 2 | Summary | One line of text | Count, then spent and money in **per currency** for the month, then one combined estimate when both currencies appear: under the summary line, in secondary text, a line from `combinedEstimate` (`app/lib/combined-estimate.ts`) that adds the month's spent and money in in the currency chosen in Settings at the latest BCCR buy rate (`combine` in `shared/fx.ts`, rounded once, half to even), or says why there is no estimate. None when one currency's spent and money in are both zero |
| 3 | List | `TransactionTable`, rendered on the server, with one `TransactionRow` per transaction | Day sub-headers ("Wed, Oct 14"). Columns: merchant or description; account; type `Badge`; amount in its own currency ("₡14,000", "$27.40"), with no converted amount under it. Money in is `signed` with positive tone; a refund reduces spent. Transfers and card payments are in secondary text with a "Not counted" badge, and their amount is still signed by its direction (+ in, − out), so the row says whether money came in or went out (FR-040). The category `Badge` and every tag `Badge` follow the merchant (an uncategorized row shows a warning-tone "Needs a category" badge) |
| 4 | Edit | `TransactionDialog`, opened by the row's `TransactionRow` | Read-only: date, account, amount, currency, merchant or description, money in or out, and sources (as in 001). Editable: category (select of the catalog, built-in then own, with no empty choice once a category is set), tags (`ChipSelect`, at most 20), and type (a select of the types of the transaction's direction only: money out offers purchase, SINPE sent, bank transfer sent, between my own accounts, credit card payment; money in offers income, SINPE received, refund, between my own accounts). A line says how it was filed. After a save whose response has `offerRule`, the dialog asks the remember question before it closes (02-S05). "Delete" (`destructive`) opens a `ConfirmDialog` naming the amount, the merchant or description, and the date (01-S10) |
| 5 | Add | `QuickAddTransaction` (owned by the shell) | Money out / Money in, amount, currency (defaults to the account's), account, date (today), merchant or description, category ("Choose automatically" by default), and a `Disclosure` "More options" with tags (`ChipSelect`). The type is not in the form in feature 002: it is changed after saving, in `TransactionDialog` |

| Where | Text |
|---|---|
| Dialog titles | "Add a transaction", "Edit transaction" |
| Fields | "Amount", "Currency", "Account", "Date", "Merchant or description", "Category", "Tags", "Type" |
| Type options | `purchase` "Purchase" · `sinpe_sent` "SINPE sent" · `payment_sent` "Bank transfer sent" · `refund` "Refund" · `income` "Income" · `sinpe_received` "SINPE received" · `transfer` "Between my own accounts" · `card_payment` "Credit card payment" |
| Category default | "Choose automatically" |
| Remember prompt, category changed | "Always file {merchant} as {category}?" · buttons "Always", "Only this one" |
| Remember prompt, type changed | "Always record {merchant} as {type}?" · same buttons |
| Remember prompt, both changed | "Always file {merchant} as {category}, recorded as {type}?" · same buttons |
| Rule saved | Toast "Rule saved." or, when waiting transactions were filed, "Rule saved. Filed {n} more from {merchant}." A rule with only a type: "Rule saved. {n} more from {merchant} no longer need a category." |
| Filed by | "Filed by you" · "Filed by your rule for {merchant}" · "Needs a category" |
| Edit refused | "This transaction changed while you were saving. Reload and try again." · deleted: "This transaction no longer exists. Reload the page." |
| Category removed | "A category can be changed but not removed." (shown only if the request is sent anyway) |
| Too many tags | "A transaction can have up to 20 tags." |
| Saved | Toast "Transaction saved" |
| Save failed | "The transaction was not saved. Check your connection and try again." |
| No account yet | "Add an account first" · "Every transaction belongs to an account." · button "Add an account" (opens `AccountDialog`; the entry continues with the new account) |
| Delete confirm | Title "Delete this transaction?" · "{amount} · {merchant or description} · {date}. It is removed from every list and total." · button "Delete" |
| Deleted | Toast "Transaction deleted" |
| Changed since opened (409) | "This transaction changed since you opened it. Reload and try again." |
| Empty month | "No transactions in {month}" · "Your latest transactions are in {latest month}." · button "Go to {latest month}" |
| Combined estimate (feature 05) | "In {colones \| dollars}, both currencies together: Spent ≈ {amount} · In ≈ {amount}. Estimate at ₡{rate} per dollar, BCCR buy rate of {date}." |
| Estimate, rate dated before today | The same, ending "BCCR buy rate of {date} ({n} day old \| {n} days old)." |
| Rate too old | "No combined estimate: the latest BCCR rate is from {date}, more than 7 days old." |
| No rate | "No combined estimate: the BCCR rate couldn't be loaded." |
| No transactions at all | Same `EmptyState` as the dashboard |

`{merchant}` in the wording is the transaction's `merchantRaw` as stored, never the
normalized `merchantKey`.

#### Review `/review`

**Question:** what needs a decision from me?
**Data:** `listReview()`, `listCatalog()`.

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader`, `Tabs` | Tabs with counts: "To categorize ({n})", "Possible duplicates ({n})", "Emails not understood ({n})". Opens on the first tab that has items |
| 2 | To categorize | `ReviewInbox` | One row per transaction waiting for a category, newest first: merchant, date, account, amount, and a category select. Transfers and card payments are never listed. Choosing a category files the row at once (02-S06); the row leaves the list and a `Toast` offers the rule. After "Always", the list and its counts are read again, because the rule may have filed other rows |
| 3 | Possible duplicates | `DuplicatePairs`, with `PairActions` per pair | The two transactions side by side with their amount, date, account, and source (01-S04). Before merging, the user chooses which of the two to keep; the kept one's date and id stay (FR-029, research R3) |
| 4 | Emails not understood | `ReviewInbox`, with `ReviewRow` per email | Date received, the reason in words, and what to do about it (01-S08c) |

When `ReviewList.count` is 0 the page shows one `EmptyState` and no tabs. `ReviewInbox`
and `DuplicatePairs` are rendered on the server; `ReviewRow` and `PairActions` hold only
the buttons and the keep choice.

| Where | Text |
|---|---|
| Title | "Review" |
| Filed toast | "Filed under {category}." · action "Always file {merchant} this way" |
| Rule saved | The rule-saved toasts of the Transactions page |
| Keep choice | "If they are the same purchase, keep" · "The first ({date})" · "The second ({date})" |
| Duplicate buttons | "Same purchase, merge them" (primary) · "Different purchases, keep both" |
| Decided | Toast "Merged into one transaction" · "Kept as two transactions" |
| Email row | "{reason}" · button "Try again" · e.g. "Card ending 1111 isn't linked to an account. Add the card to an account, then try again." |
| All clear | "All caught up" · "Transactions that need a category, look like duplicates, or could not be read will appear here." |

#### Budgets `/budgets`

**Question:** how much of each limit have I used, and am I going too fast?
**Data:** `getProgress()`, `listCatalog()`, and `getBurndown(id)` for the budget named in
`?open=`.

```mermaid
block-beta
    columns 4
    hdr["PageHeader: Budgets · summary: 3 on track, 1 over · primary: New budget"]:4
    c1["BudgetCard<br/>name · filters · period, days left<br/>Meter with pace tick<br/>$286 of $300 · 95% · $14 left"]:2 c2["BudgetCard<br/>Clothing<br/>Meter over the limit<br/>$136 of $90 · 151% · $46 over"]:2
    burn["BurndownSection for the open budget<br/>LineChart: spent, even pace, limit"]:4
```

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader` | Subtitle counts budgets on track and over; primary "New budget" opens `BudgetDialog` |
| 2 | Cards | `BudgetCard` on the 2-column grid | Name; its categories and tags as `Badge`s; period and `daysLeft`; `Meter` with `markerMinor = expectedMinor`; the figures; `paceText()`; links "Details" (`?open=id`) and "Edit". Over-limit budgets come first, and ended custom ranges are listed after the running ones |
| 3 | Burn-down | `BurndownSection` → `ChartFrame` + `LineChart` | For the open budget only: `cumulativeSpentMinor` as the main series, `paceMinor` as the `context` series, `limitMinor` as the limit line; amounts are formatted in the budget's currency |
| 4 | Dialog | `BudgetDialog` | Name, currency (`CRC` or `USD`; preselected when all the user's accounts share one, read-only when editing), limit, period (week, month, quarter, year, custom range with two dates), categories (`ChipSelect`), tags (`ChipSelect`); when editing, "Delete budget", which opens a confirmation naming the budget |

`BudgetCard.paceText()` compares `spentMinor` with `expectedMinor`. Every amount on the page is
formatted in the budget's own currency, with its cents (or céntimos) only when the amount
has them: "$300", "$286.50" (research R10). The week-start
setting is not on this page; it is in Settings.

| Where | Text |
|---|---|
| Figures | "{spent} of {limit} · {percent}% · {remaining} left" or "… · {overBy} over" |
| Pace | "On pace" (within 5% of the limit either side of the pace), "{amount} ahead of an even pace", "{amount} under an even pace" |
| Period | "Monthly · {n} days left", "Weekly · ends {day} · {n} days left", "Aug 1 – Dec 15 · {n} days left"; upcoming custom range: "Starts {date}"; ended: "Ended {date} · final figures" |
| Dialog titles | "New budget", "Edit budget" |
| Fields | "Name", "Currency", "Limit", "Period", "Start date", "End date", "Categories", "Tags" |
| Currency hint (editing) | "A budget's currency can't be changed. Create a new budget for the other currency." |
| Name taken (409) | "You already have a budget called {name}." |
| Limit reached (409) | "You can have up to 20 budgets. Delete one you no longer keep to add another." |
| Dates | "The end date must be on or after the start date." |
| Delete confirmation | Title "Delete {name}?" · "Its progress will be removed. Your transactions, categories, tags, and other budgets stay as they are." · buttons "Delete budget", "Cancel" |
| Deleted | Toast "Budget deleted" |
| Edit refused (409) | "This budget changed since you opened it. Reload and try again." |
| Hint under Categories and Tags | "Leave both empty to count all spending. With tags, a purchase counts if it has any of them." |
| No tags to choose | "You have no tags yet." · link "Create tags in Settings" |
| Burn-down title | "{budget}: spending against an even pace" |
| No budgets | "No budgets yet" · "A budget is a limit for a category, a tag, or both. For example, $300 a month for everything tagged University." · button "New budget" |

#### Portfolio `/portfolio`

**Question:** what are my investments worth, what did they cost me, and what would reach
my bank if I sold them?
**Data (Overview):** `getValuation()` followed by `getLiquidation()`, with `listBrokers()`
and `getFlows(12)` requested in parallel with both (07-S02a). Only the valuation refreshes
prices, and the liquidation reads the prices it has just stored.

The page has three tabs, so the figures, the history, and the set-up are not stacked on
one screen: "Overview" (`?tab=overview`, the default), "Transactions" (`?tab=transactions`),
and "Brokers and fees" (`?tab=brokers`).

```mermaid
block-beta
    columns 4
    hdr["PageHeader: Portfolio · subtitle: Prices as of Nov 11, 3:00 PM · Tabs: Overview | Transactions | Brokers and fees · primary: Record a transaction"]:4
    t1["StatTile<br/>Market value"] t2["StatTile<br/>Paid, fees included"] t3["StatTile<br/>Gain or loss"] t4["StatTile<br/>If sold today"]
    alloc["Section: What I hold<br/>SegmentedBar (tall) + legend"]:2 cost["Section: Value against what I paid<br/>BarList with a cost marker, Delta per row"]:2
    hold["Section: Holdings<br/>HoldingsTable: holding · broker · units · paid · price · value · gain"]:4
    liq["Section: If I sold everything today<br/>You would receive $251.87<br/>SegmentedBar (tall) per broker<br/>Disclosure: How this is calculated"]:2 flow["Section: What I have put in<br/>ColumnChart: deposited and withdrawn by month<br/>caption: fees paid"]:2
```

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader`, `Tabs` | Subtitle "Prices as of {priceTime}"; a `StatusBadge` "Some prices are older" when any holding is `stale`. Primary "Record a transaction" opens `InvestmentForm` in a `Dialog` from any tab |
| 2 | Warnings | Banner per case | Negative broker cash (`BrokerExit.negativeCash`); holdings without a price (`Valuation.unpriced`) with the reason for each |
| 3 | Tiles | 4 × `StatTile` | Market value = `totalValueCents`; Paid, fees included = `totalCostBasisCents`; Gain or loss = `Delta(unrealizedGainCents, gainBps)`; If sold today = `Liquidation.totalCents` |
| 4 | What I hold | `ChartFrame` + `SegmentedBar` (tall) | One part per priced holding by `marketValueCents`; legend rows show ticker, name, value, and `shareBps` |
| 5 | Value against what I paid | `ChartFrame` + `BarList` | One row per priced holding: bar = `marketValueCents`, `markerCents = costBasisCents` ("Paid {amount}"), and the row's `Delta` at the right |
| 6 | Holdings | `HoldingsTable` (`DataTable`) | Holding (ticker, name under it), broker, units, paid, price (with its time; a stale price shows a warning `StatusBadge` "from 3 h ago"; no price shows the reason), value, gain (`Delta`). One "Cash at {broker}" row per broker. Each holding has a `Disclosure` "How this is worked out" listing its `trades` (`HoldingStep`: date, type, units, gross value, fee with its explanation or "edited", cost added or removed, gain realized by a sale), then "Value {value} − paid {cost} = {gain}" (07-S04) |
| 7 | If I sold everything today | `LiquidationSection` → `SegmentedBar` (tall) | Headline amount; per broker a bar that splits what the holdings and cash are worth (`grossCents`) into "To your bank" (`netToBankCents`), "Selling fees" (`sellFeesCents`), and "Withdrawal fee" (`withdrawalFeeCents`). The `Disclosure` lists every holding's value, fee with its explanation, and net, then cash, the withdrawal fee with its explanation, and the total (07-S05). A broker with negative cash shows its lines without a bar |
| 8 | What I have put in | `ChartFrame` + `ColumnChart` | `depositedCents` (slot 1) and `withdrawnCents` (slot 2) per month from the first month with activity; caption sums `commissionsCents` |

"Transactions" tab: `InvestmentTable` lists every investment transaction, newest first:
date, type (`Badge`), broker, holding, units, amount, fee (with an "edited" `Badge` when
`commissionSource` is `manual`), and `InvestmentRowActions`: "Edit", which opens
`InvestmentForm` to correct it (07-S01), and "Remove", which opens a `ConfirmDialog` and then
calls `removeInvestment(id, version)` (07-S07). "Brokers and fees" tab: one `Section` per broker with its six fees in a read-only
table (rows deposit, withdrawal, buy stocks and ETFs, buy crypto, sell stocks and ETFs, sell
crypto; columns flat amount and percent) and "Edit fees", which opens `BrokerFeesForm` in a
`Dialog`; the tab's "Add a broker" button opens the same form empty (07-S03). `BrokerButton`
and `RecordInvestmentButton` are the client components that open the forms from the
server-rendered page.

**Error state.** `/portfolio` has its own `loading.tsx` (a skeleton in the page's shape) and
`error.tsx`: "The portfolio could not load." with "Try again". The navigation stays.

**`InvestmentForm`** (in a `Dialog`, tabs Deposit / Buy / Sell / Withdrawal) shows only the
fields of the chosen type (section 10, table "What each type records"). It imports
`FeeCalculator` from `shared/`, the same code the API runs, and recalculates on every change
of broker, type, asset class, or amount (on a correction, only when the amount or gross value
changes and the fee was not typed): the fee field is filled with the suggestion and
the line under it explains it, for example "Hapi deposit fee: 1.55% of $300.00 = $4.65". If
the user edits the fee, `feeEdited` is set and the suggestion stops overwriting it; the
request then sends `commissionCents`, and otherwise omits it so the API derives it. On the
Buy tab, leaving the ticker field calls `quote(ticker)`: the form shows the instrument's
name, type, and price with its market time ("$154.94 at Dec 1, 3:00 PM", and "from 3 h ago"
when `Quote.stale`), pre-selects the asset class (`CRYPTOCURRENCY` → crypto, anything
else → stocks and ETFs), and pre-fills the gross value with units × price, all editable.
Units accept up to 8 decimals. Once broker and ticker match a holding, the asset class is
shown and disabled ("{ticker} at {broker} is held as {class}."). The date defaults to today
(Costa Rica) and cannot be later. After saving, the dialog closes and a `Toast` says what was saved for that type.

| Where | Text |
|---|---|
| Tiles | "Market value", "Paid, fees included", "Gain or loss", "If sold today" |
| Tile captions | "{n} holdings at {m} brokers" · "everything you paid to buy them" · "before selling costs" · "after fees, before taxes" |
| What I hold, one holding | "{ticker} is your only holding." (no bar) |
| Holdings columns | "Holding", "Broker", "Units", "Paid", "Price", "Value", "Gain or loss" |
| Stale price | "from {age} ago" |
| No price | `NOT_FOUND` "{ticker} is not a Yahoo Finance ticker" · `UNAVAILABLE` "Price service unavailable, retrying" · `UNSUPPORTED_CURRENCY` "Prices in {currency} are not supported" |
| Unpriced banner | "{tickers} could not be priced and are left out of the totals." |
| Negative cash banner | "Cash at {broker} is {amount}. Record the deposits that paid for these buys." |
| Sell headline | "You would receive {amount}" · "Prices as of {priceTime}. Before taxes. An estimate, not a recommendation." |
| Sell legend | "To your bank", "Selling fees", "Withdrawal fee" |
| What I have put in | Title "Deposits and withdrawals by month" · caption "Fees paid in this period: {amount}" · under 3 months "You deposited {amount} and paid {fees} in fees so far. A chart appears after three months." |
| Dialog title | "Record a transaction" / "Correct a transaction" |
| Deposit amount choice | "I know" is not used. Two radio options: "The amount I sent from my bank" · "The amount that arrived at {broker}" |
| Fee field | Label "Fee (USD)" · hint is the calculator's explanation |
| Ticker hint | "As shown on Yahoo Finance, for example VT, BTC-USD, VWRA.L" |
| Saved toasts | "Deposit saved: {sent} sent, {fee} fee, {net} now in cash at {broker}" · "{ticker}: {units} units, cost {cost} including {fee} in fees" · "Withdrawal saved: {amount} taken out, {fee} fee, {net} to your bank" · "{ticker}: sold {units} units for {gross}, {fee} fee" |
| How a holding is worked out | Title "How this is worked out" · "Bought {units} for {gross} + {fee} fee: cost + {added}" · "Sold {units} for {gross} − {fee} fee: cost − {removed}, gain {gain}" · total "Value {value} − paid {cost} = {gain}" |
| Remove | Title "Remove this {type}?" · "{Type} of {amount} on {date} at {broker}. Your holdings, cash, and figures will no longer count it." · button "Remove" · toast "Transaction removed" |
| Refusals | "This would leave the sale of {units} on {date} larger than what you held on that date." · "The date can't be after today." · "{ticker} at {broker} is held as {class}." |
| Page error | "The portfolio could not load." · "Try again" |
| No brokers | "Start with your broker" · "1. Add your broker and the fees it charges. 2. Record a deposit. 3. Record what you bought." · button "Add a broker" |
| Brokers, no transactions | "No investments recorded yet" · button "Record a transaction" |

#### Accounts `/accounts`

**Question:** which bank accounts and cards does the app know about?

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader` | Primary "Add an account" (`AccountButton`) opens `AccountDialog` |
| 2 | List | `DataTable`, rendered on the server | Name, bank, currency, IBAN in monospace grouped in fours ("CR94 0102 0000 7052 3696 68"), cards as "•••• 5196", "—" when there is none, and "Edit" (`AccountButton`, opening `AccountDialog` for that account) |
| 3 | Dialog | `AccountDialog` | Name, bank (BAC Credomatic or Banco Nacional), currency, IBAN (optional), last four digits of each linked card. Bank and currency are read-only once the account has transactions |

| Where | Text |
|---|---|
| IBAN hint | "Optional. Lets transfers to this account be recognized as your own." |
| Cards hint | "Last 4 digits of each card, separated by commas. Bank alert emails name the card, so this is how they find the account." |
| Card on another account | "Card {last4} is already on {account}." |
| No accounts | "No accounts yet" · "Add the accounts your statements and bank emails come from." · button "Add an account" |

#### Import a statement `/import`

**Question:** how do I bring in a statement, and what happened to it?

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader` | Subtitle "BAC Credomatic and Banco Nacional statements in CSV" |
| 2 | Steps | `ImportWizard` with `Stepper` | "1 Account", "2 File", "3 Result" |
| 3 | Step 1 | Account select | The user's accounts; with none, an `EmptyState` whose button opens `AccountDialog` on this page, and the wizard continues with the new account selected (spec Edge Cases) |
| 4 | Step 2 | File input with drop area | Says which export to download for the chosen account's bank. The browser hashes the file, refuses one over 1 MB, uploads it, and polls `getImport` (01-S02). When the upload to S3 fails, the wizard calls `reportUploadFailed` (`POST /api/imports/{id}/upload-failed`), which frees the file's claim, so the same file can be chosen again at once |
| 5 | Step 3 | 4 × `StatTile`, `StatusBadge`, `DataTable` | Imported, Between your accounts (`transfers`), Merged with existing, Already imported (`skipped`); whether the totals match the statement (for BAC, the counts of debits and credits too); a table of the rows that could not be read (line and reason) |
| 6 | Past result | `ResultView`, rendered on the server | `/import?id={importId}`, the target of "See that import's result", shows that import's step 3 instead of the wizard |

| Where | Text |
|---|---|
| BAC help | "In BAC online banking, open the account and download 'Transacciones del mes' as CSV." |
| Banco Nacional help | "In BN online banking, open 'Consulta de saldos' for the account and download it as CSV." |
| File hint | "CSV file, up to 1 MB. Amounts keep the statement's currency." |
| Progress | "Uploading…", "Reading the statement…" |
| Totals | "Totals match the statement" (good) · "Totals do not match the statement: {detail}" (warning) |
| No account | "Add an account first" · "A statement imports into one of your accounts. Add it here, then choose the file." · button "Add an account" |
| Already imported (409) | "This file was already imported." · link "See that import's result" |
| Upload failed | "The file could not be uploaded. Try again." |
| Failed | "The statement could not be read: {reason}. Nothing was imported." · button "Choose another file" |
| Stopped (reasons of a stuck or interrupted job) | "The import stopped before it finished. Import the file again; rows already saved are skipped." · "The file was not uploaded. Choose it again." |
| After a result | Buttons "See the transactions", "Import another" |

#### Connections `/connections`

**Question:** what can the app access, what does it keep, and how do I stop it?
**Data:** `listConnections()` and `getHeldEmails()` in parallel (feature 06). A failed
`getHeldEmails()` returns `undefined` and never fails the page: the held line shows its
error text and every action stays available.

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Header | `PageHeader` | Subtitle from the wording table |
| 2 | Gmail connection | `Section` "Gmail connection", rendered on the server | `StatusBadge`; the key line (the current key's prefix, never the key); the script's last contact (`lastSeenAt`, which every config, email, and heartbeat call updates, so it is not the last email); "Can read"; the held line (`HeldEmails` count and oldest date, or its failed-count text); the retention line. With no connection, the "No connection" `EmptyState`, and the held line when `HeldEmails.count > 0`. Feature 001 builds no last-7-days counts (T112) |
| 3 | Actions and set-up | `GmailActions` | "Connect Gmail" when there is no active connection; otherwise "Replace the key" (`secondary`) and "Disconnect" (`destructive`), each through `ConfirmDialog` (06-S02); the Disconnect consequence states the held count. "Delete them now" (`destructive`, `ConfirmDialog` "Delete held emails?") whenever `HeldEmails.count > 0`, `HeldEmails.entries > 0` (entries that outlived their deleted emails), or the count failed, with or without a connection. Right after connecting or replacing the key: a warning that the key is shown once, a `CopyField` with the key, three numbered steps, and a multiline `CopyField` with the script (01-S08a). It stays at one place in the page, so the key is still shown after the page re-renders |
| 4 | Statement import | `Section`, rendered on the server | "Can read" and "Keeps" lines, and a link "Import a statement" to `/import` |
| 5 | Manual entry | `Section`, rendered on the server | "Can read" and "Keeps" lines |
| 6 | What the app doesn't have | `Section`, rendered on the server | The four "Doesn't have" lines |
| 7 | Past connections | `Disclosure` | Revoked connections as one line each (key prefix and the disconnection date), closed by default |

The wording is built by the pure functions of `app/lib/access-labels.ts` (feature 06).

| Where | Text |
|---|---|
| Subtitle | "Everything that can bring data into the app, what it keeps, and how to stop it." |
| Status | `active` "Working" · `pending` "Waiting for the first email" · stale "Stopped" |
| Key | "Key •••• {prefix}" |
| Last contact | "Last contact from your script {date and time}" · "Your script has not made contact yet" |
| Can read | "Reads only the BAC and Banco Nacional alert emails your script forwards, and has access until you disconnect. It never sees your Gmail or bank password." |
| Held | `count > 0`: "Holds {n} alert email(s), the oldest from {MMM d}." · `count = 0`: "Holds no alert emails." (with `entries > 0`: "… {e} entry/entries are still listed under Emails not understood.") · count failed: "The number of alert emails held couldn't be checked. Disconnecting still deletes all of them." |
| Retention | "Each email is deleted 30 days after it arrives. Transactions recorded from it stay." |
| Statement import | Can read "Reads only the statement files you choose. It has no access to your bank." · Keeps "Each file is deleted 30 days after you upload it. Transactions recorded from it stay." |
| Manual entry | Can read "Only what you type." · Keeps "The transactions you save, until you delete them." |
| Doesn't have | "No bank account is linked." · "No bank or email password is stored." · "Nothing is shared with anyone else." · "No transaction data is sent to any other company." |
| Key warning | "This key is shown only once. Copy it now." |
| Steps | "1. Open script.google.com, create a project, and paste the script into Code.gs." · "2. In Project Settings, under Script properties, add INGEST_TOKEN with the key above." · "3. Choose the setup function, click Run, and approve the Gmail permissions." |
| Disconnect confirm | Title "Disconnect Gmail?" · "New bank emails will stop arriving. {n} alert email(s) the app holds will be deleted, including any waiting under Emails not understood. Your transactions, statement import, and manual entry stay." (with `n = 0`: "…The app holds no alert emails, so none will be deleted. …"; count failed: "…Every alert email the app holds will be deleted, …") · button "Disconnect" |
| After Disconnect (toast) | `left = 0`: "Disconnected. {n} alert email(s) deleted." · `left > 0`: "Disconnected. {left} alert email(s) could not be deleted. Delete them from this page." · `left = null`: "Disconnected. Some alert emails may not have been deleted. Check this page." · failed: "Couldn't disconnect. The connection is still active. Try again." · `409`: "This connection was already disconnected." |
| Delete them now confirm | Title "Delete held emails?" · no connection: "{n} alert email(s) will be deleted, including any waiting under Emails not understood. Your transactions stay." · with a connection: "… Your transactions stay, and your Gmail connection keeps working." |
| Past connection | "•••• {prefix} · Disconnected {MMM d}" |
| Replace confirm | Title "Replace the key?" · "The current key stops working at once. You will need to paste the new one into your script." · button "Replace the key" |
| No connection | "Bank emails can file themselves" · "A small script in your own Google account forwards your bank's alert emails here. Statements and manual entry work without it." · button "Connect Gmail" |

#### Settings `/settings`

**Question:** how do I change how the app counts and names things?
**Data:** `listCatalog()`, and `getSettings()` from feature 03, which from feature 05 returns
`SettingsView` with `currencies`; only when `currencies` holds both, `latestRate()` with a
2-second limit. In feature 002 the page has only the Categories and Tags sections;
Preferences joins it with feature 03, the first that reads the week start.

| # | Section | Component | Shows |
|---|---|---|---|
| 1 | Preferences (feature 03) | `PreferencesForm` | Week starts on (Monday to Sunday); from feature 05, for a user with accounts or transactions in both currencies only, "Combined figures in" (Colones, Dollars) with its hint and, under it, the rate line from `rateLine`; "Save" sends both fields |
| 2 | Categories | `CatalogEditor` | Built-in categories with a "Built-in" `Badge`, then the user's own; one inline field "New category" with "Add" |
| 3 | Tags | `CatalogEditor` | The user's tags; one inline field "New tag" with "Add" |

| Where | Text |
|---|---|
| Week start hint (feature 03) | "Weekly budgets are recalculated when you change this." |
| Combined currency (feature 05) | "Combined figures in" · options "Colones", "Dollars" · hint "Used only where colones and dollars are added together. Every amount still shows in its own currency." |
| Rate line (feature 05) | "Latest rate: ₡{rate} per dollar, BCCR buy rate of {date}." (with "({n} day old \| {n} days old)" when the date is before today) · "The BCCR rate couldn't be loaded." |
| Saved (feature 03) | Toast "Settings saved" |
| Name taken (409) | "You already have a category called {name}." / "… a tag called {name}." |
| No tags | "No tags yet. Tags group purchases across categories, for example University or Trip to Panama." |

#### Sign in `/sign-in`, `/sign-up`, `/sign-up/confirm`

Pages outside the shell use the same `Theme`, `FormField`, and `Button`, centred in one
`Section` at most 400 px wide. They load no data, so they have a loading and an error state
but no empty state.

| Where | Text |
|---|---|
| Sign in | Title "Sign in" · fields "Email", "Password" · button "Sign in" · link "Create an account" |
| Sign up | Title "Create an account" · fields "Email", "Password" (hint "At least 8 characters, with a number, an upper-case and a lower-case letter.") · button "Create account" · link "I already have an account" |
| Confirm | Title "Check your email" · "We sent a code to {email}." · field "Code" · button "Confirm" |
| Errors | Cognito's reason in plain words under the field or in the form, for example "Email or password is wrong." |

---
## 3. API shell and data access

`ApiHandler` is the `ApiFn` entry point: one Powertools `Router` with one feature router
mounted per route prefix. `ImportWorkerHandler` is the `ImportWorkerFn` entry point for S3
events. The routers are the API controllers: they read `AuthContext`, validate the body
with the shared Zod schemas, call one service method, and return JSON.

### 3a. Entry points, routers, and errors

```mermaid
classDiagram
    direction LR
    class ApiHandler {
        <<Lambda entry ApiFn>>
        -Router app
        +handler(event, context) Result
        -mountRouters() void
    }
    class ImportWorkerHandler {
        <<Lambda entry ImportWorkerFn>>
        +handler(event) void
    }
    class AuthContext {
        +string userId
        +fromCognitoClaims(event)$ AuthContext
    }
    class ErrorHandler {
        +register(app) void
        +toResponse(error) Result
    }
    class AppError {
        <<abstract>>
        +string code
        +number status
        +string message
    }
    class ValidationError
    class UnauthorizedError
    class NotFoundError
    class ConflictError
    class SaleTooLargeError
    class GoneError
    class ServiceUnavailableError
    class PriceUnavailableError
    class MissingObjectError {
        <<Error, not an AppError>>
        +string key
    }
    class RequestSchemas {
        <<shared Zod schemas>>
        +NewTransaction
        +TransactionChanges
        +NewAccount
        +AccountChanges
        +NewImport
        +RuleInput
        +NewBudget
        +BudgetChanges
        +NewInvestmentTransaction
        +InvestmentChanges
        +NewBroker
        +BrokerFees
        +NewCatalogEntry
        +SettingsChanges
    }
    class TransactionsRouter
    class AccountsRouter
    class ImportsRouter
    class ReviewRouter
    class RulesRouter
    class ConnectionsRouter
    class IngestRouter
    class BudgetsRouter
    class AnalyticsRouter
    class InvestmentsRouter
    class BrokersRouter
    class PortfolioRouter
    class CatalogRouter
    class SettingsRouter
    class FxRouter
    AppError <|-- ValidationError
    AppError <|-- UnauthorizedError
    AppError <|-- NotFoundError
    AppError <|-- ConflictError
    AppError <|-- GoneError
    AppError <|-- ServiceUnavailableError
    AppError <|-- PriceUnavailableError
    ApiHandler --> ErrorHandler
    ApiHandler --> TransactionsRouter
    ApiHandler --> AccountsRouter
    ApiHandler --> ImportsRouter
    ApiHandler --> ReviewRouter
    ApiHandler --> RulesRouter
    ApiHandler --> ConnectionsRouter
    ApiHandler --> IngestRouter
    ApiHandler --> BudgetsRouter
    ApiHandler --> AnalyticsRouter
    ApiHandler --> InvestmentsRouter
    ApiHandler --> BrokersRouter
    ApiHandler --> PortfolioRouter
    ApiHandler --> CatalogRouter
    ApiHandler --> SettingsRouter
    ApiHandler --> FxRouter
    ErrorHandler ..> AppError : maps
    TransactionsRouter ..> AuthContext
    TransactionsRouter ..> RequestSchemas
```

Every router uses `AuthContext` and `RequestSchemas` the way `TransactionsRouter` does; only
that pair of edges is drawn. `IngestRouter` is the exception: it has no Cognito claims and
authenticates the Gmail ingest token through `ConnectionService` instead.
`ErrorHandler` maps `ValidationError` to 400, `UnauthorizedError` to 401, `NotFoundError` to
404, `ConflictError` to 409, `SaleTooLargeError` (a `ConflictError`, `code: SALE_TOO_LARGE`, with `extra.sale: {id, localDate, quantityE8}`) to 409, `GoneError` to 410 (an email no longer stored, 01-S08c),
`ServiceUnavailableError` to 503 `UNAVAILABLE` (the bank's DKIM key could not be looked up
right now, so the Gmail script sends the alert again), `PriceUnavailableError` to 503, and
anything else to 500, always as `{code, message}`. `MissingObjectError` (feature 06) is not
an `AppError`: `RawObjectStore.getObject` throws it for S3's `NoSuchKey`, `ReviewService.retry`
turns it into `GoneError`, and anywhere else it is a 500 like any other error. No route fails for want of an exchange
rate (feature 05): `GET /api/fx/rate` answers `200` with the stored rate or `null`.

**Routes per router.** Each route calls the service method named in its sequence diagram.

| Router | Routes | Service |
|---|---|---|
| `TransactionsRouter` | `POST /api/transactions`, `GET /api/transactions`, `DELETE /api/transactions/{id}?version=n`, `PATCH /api/transactions/{id}` | `TransactionService`, `TransactionQueryService` |
| `AccountsRouter` | `GET /api/accounts`, `POST /api/accounts`, `PATCH /api/accounts/{id}` | `AccountService` |
| `ImportsRouter` | `POST /api/imports`, `GET /api/imports/{id}`, `POST /api/imports/{id}/upload-failed` | `ImportService` |
| `ReviewRouter` | `GET /api/review`, `POST /api/review/duplicates/merge`, `POST /api/review/duplicates/dismiss`, `POST /api/review/messages/{messageId}/retry` | `ReviewService`, `TransactionService` |
| `RulesRouter` | `PUT /api/rules/{merchantKey}` | `RuleService` |
| `ConnectionsRouter` | `POST /api/connections/gmail`, `GET /api/connections`, `POST /api/connections/gmail/{id}/rotate`, `DELETE /api/connections/{id}` (`200 PurgeResult`; `409` when already disconnected), `GET /api/connections/gmail/emails` (`HeldEmails`; `503` when the bucket cannot be listed), `DELETE /api/connections/gmail/emails` (`PurgeResult`; `503` when the bucket cannot be listed) | `ConnectionService` |
| `IngestRouter` | `GET /ingest/gmail/config`, `POST /ingest/gmail`, `POST /ingest/gmail/heartbeat` | `ConnectionService`, `IngestPipeline` |
| `BudgetsRouter` | `POST /api/budgets`, `PATCH /api/budgets/{id}`, `DELETE /api/budgets/{id}?version=n` | `BudgetService` |
| `AnalyticsRouter` | `GET /api/analytics/budgets`, `GET /api/analytics/budgets/{id}?view=burndown` (feature 03); `GET /api/analytics/spending` in two shapes (feature 04): `?from=yyyy-mm&to=yyyy-mm` (at most 12 months) returns a `SpendingSummary` with both currencies, and `?month=yyyy-mm&currency=CRC\|USD&groupBy=category\|tag` a `CategoryBreakdown` or `TagBreakdown` | `BudgetAnalyticsService`, `SpendingAnalyticsService` |
| `InvestmentsRouter` | `POST /api/investments/transactions`, `GET /api/investments/transactions`, `PATCH /api/investments/transactions/{id}`, `DELETE /api/investments/transactions/{id}?version=n`, `GET /api/investments/flows?months=` | `InvestmentService` |
| `BrokersRouter` | `GET /api/brokers`, `POST /api/brokers`, `PUT /api/brokers/{id}` | `BrokerService` |
| `PortfolioRouter` | `GET /api/portfolio/valuation`, `GET /api/portfolio/liquidation`, `GET /api/portfolio/quote?ticker=` | `ValuationService` |
| `CatalogRouter` | `GET /api/catalog`, `POST /api/categories`, `POST /api/tags` | `CatalogService` |
| `SettingsRouter` | `GET /api/settings` and `PUT /api/settings`, both returning `SettingsView` (`UserSettings` plus `currencies`, feature 05) | `SettingsService` |
| `FxRouter` | `GET /api/fx/rate` (feature 05): `200 {rate: FxRate \| null}` | `FxService` |

**Request bodies that changed.** `NewAccount` is `{name, bank, currency, iban?,
cardLast4s[]}`; `iban` is `CR` plus 20 digits (spaces removed, upper-cased) and each card entry
is exactly four digits. `NewInvestmentTransaction` is
`{type, brokerId, localDate, name?}` plus, for `DEPOSIT` and `WITHDRAWAL`, `amountCents`, and
for `BUY` and `SELL`, `ticker`, `assetClass`, `quantityE8` (an integer from 1 to 9 × 10¹⁵), and `grossCents`.
`InvestmentChanges` is `{localDate?, amountCents?, quantityE8?, grossCents?, commissionCents?,
version}` with at least one field besides `version`; only the fields of the transaction's type
are accepted, and type, broker, and ticker cannot change. The date cannot be after today in
Costa Rica, and a buy cannot change the asset class of an existing holding (`ValidationError`
with `fields.localDate` or `fields.assetClass`).
`commissionCents` is **optional**: when it is missing the API derives it from the broker's fee
schedule. `NewBroker` is `{name, fees}` and `BrokerFees` is `{fees, version}`, where `fees` has
the `FeeSchedule` shape with every `flatCents` ≥ 0 and every `percentBps` from 0 to 9999.
`NewTransaction` gains `categoryId?` and `tagIds?` (at most 20). `TransactionChanges` is
`{categoryId?, tagIds?, kind?}` with at least one field; `categoryId` cannot be `null`, tags
are unique and at most 20, and `kind` must be a type of the transaction's direction (checked
by the service, because the direction is not in the request). It carries no version: the
change applies to the latest version. `PATCH /api/transactions/{id}` returns
`TransactionUpdate {transaction, offerRule}`, where `offerRule` is `{merchantKey}` when the
category or kind changed and the transaction has a merchant, and `null` otherwise; it
answers `404` for a deleted transaction and `409` after one automatic retry. `RuleInput` is
`{categoryId?, tagIds, kind?}` with at least one of `categoryId` and `kind` and at most 20
tags; `PUT /api/rules/{merchantKey}` takes the key URL-encoded and already normalized, and
returns `RuleSaved {rule, filed}`. `NewCatalogEntry` is `{name}`, trimmed, 1 to 40
characters. `NewBudget` is `{name, currency, limitMinor, period, startDate?, endDate?,
categoryIds, tagIds}`; `BudgetChanges` is `{name?, limitMinor?, period?, startDate?, endDate?,
categoryIds?, tagIds?, version}` and has no `currency` (a budget's currency is fixed at
creation). `SettingsChanges` is `{weekStart?, combinedCurrency?}` with at least one field
(feature 05), merged into the stored settings, where `weekStart` is a day name (`MONDAY` to
`SUNDAY`) and `combinedCurrency` is `CRC` or `USD`; there is no time zone setting. `GET /api/investments/flows`
takes `months` from 1 to 24 (default 12).

### 3b. Configuration and factories

```mermaid
classDiagram
    direction LR
    class Config {
        +getRequired(name)$ string
        +getOptional(name)$ string
        +string transactionsTable
        +string investmentTxTable
        +string aggregatesTable
        +string referenceTable
        +string ingestionTable
        +string rawBucket
        +string bccrParamPrefix
    }
    class ServiceFactory {
        <<singletons per Lambda container>>
        +transactionService() TransactionService
        +accountService() AccountService
        +ingestPipeline() IngestPipeline
        +importService() ImportService
        +connectionService() ConnectionService
        +reviewService() ReviewService
        +budgetService() BudgetService
        +investmentService() InvestmentService
        +brokerService() BrokerService
        +valuationService() ValuationService
        +priceClient() PriceClient
        +catalogService() CatalogService
        +settingsService() SettingsService
    }
    class Clock {
        <<interface>>
        +now() Date
        +today() string
    }
    class SystemClock
    class ApiHandler
    class ImportWorkerHandler
    Clock <|.. SystemClock
    ServiceFactory --> Config
    ServiceFactory --> Clock
    ApiHandler --> ServiceFactory
    ImportWorkerHandler --> ServiceFactory
```

`Config.getRequired` throws at start-up if an environment variable is missing, so a
misconfigured Lambda fails on its first request instead of part way through one. Environment
variables hold table names, the bucket name, and SSM parameter names, never secret values.
The price provider needs no key, so no price parameter is read.

### 3c. Repositories (database handlers)

Repositories are the only classes that call DynamoDB, S3, or SSM. There is one repository per
DynamoDB table, all built on `DynamoStore`, and every key is built by `Keys`. Methods ending
in `Item` return a `TransactItem` instead of writing, so a service can combine writes to
several tables in one `DynamoStore.transactWrite`.

```mermaid
classDiagram
    direction LR
    class DynamoStore {
        -DynamoDBDocumentClient client
        +get(table, key, options) Item
        +query(table, keyCondition, options) Page
        +put(table, item, condition) void
        +update(table, key, expression, condition) void
        +batchGet(table, keys) Item[]
        +batchWrite(table, puts, deletes) void
        +batchDelete(table, keys) Key[]
        +transactWrite(items) void
    }
    class Keys {
        <<keys.ts>>
        +user(userId)$ string
        +txn(date, id)$ string
        +inv(date, id)$ string
        +month(month, dimension, id?, currency)$ string
        +fxLatest()$ Key
        +currencyCount(currency)$ string
        +slice(localDate, currency, categoryId, tagsetKey)$ string
        +budget(id)$ string
        +holding(brokerId, ticker)$ string
        +cash(brokerId)$ string
        +fx(date)$ string
        +price(ticker)$ string
        +token(hash)$ string
        +account(id)$ string
        +broker(id)$ string
        +category(id)$ string
        +tag(id)$ string
        +rule(merchantKey)$ string
        +profile()$ string
        +file(sha256)$ string
        +rowFingerprint(hash)$ string
        +message(messageId)$ string
        +unparsed(receivedAt, messageId)$ string
        +connection(id)$ string
        +importJob(id)$ string
    }
    class TransactionRepository {
        +get(userId, id) Transaction
        +listByDate(userId, from, to) Transaction[]
        +latest(userId) Transaction
        +findNear(userId, accountId, from, to) Transaction[]
        +listReview(userId, prefix) Transaction[]
        +listUncategorized(userId) Transaction[]
        +firstLocalDate(userId) string
        +putItem(txn) TransactItem
        +updateItem(txn, expectedVersion) TransactItem
        +deleteItem(txn) TransactItem
    }
    class InvestmentTxRepository {
        +get(userId, id) InvestmentTransaction
        +listTrades(userId, brokerId, ticker) InvestmentTransaction[]
        +listAll(userId) InvestmentTransaction[]
        +putItem(tx) TransactItem
        +updateItem(tx, expectedVersion) TransactItem
        +deleteItem(tx, expectedVersion) TransactItem
        +moveItems(before, after, expectedVersion) TransactItem[]
    }
    class AggregateRepository {
        +getMonth(userId, month, dimension) SpendingRollup[]
        +getMonths(userId, months) SpendingRollup[]
        +latestMonthBefore(userId, month) string
        +getInvestmentMonths(userId, months) InvestmentMonthRollup[]
        +querySlices(userId, from, to) SpendingSlice[]
        +addItems(deltas) TransactItem[]
        +getHolding(userId, brokerId, ticker) Holding
        +getHoldings(userId) Holding[]
        +getCash(userId) BrokerCash[]
        +holdingItem(userId, holding, expectedVersion) TransactItem
        +deleteHoldingItem(userId, brokerId, ticker, expectedVersion) TransactItem
        +cashDelta(userId, brokerId, deltaCents) TransactItem
        +investMonthDelta(userId, month, delta) TransactItem
        +getFxLatest() FxRate
        +putFxLatest(rate) void
        +markFxFailure(at) void
        +getCurrencyCounts(userId) CurrencyCount[]
        +getPrice(ticker) Price
        +getPrices(tickers) Price[]
        +putPrice(price) void
        +markPriceFailure(ticker, error, at) void
        +claimPriceRefresh(ticker, now) boolean
    }
    class ReferenceRepository {
        +getSettings(userId) UserSettings
        +putSettings(userId, settings) void
        +getAccount(userId, id) Account
        +listAccounts(userId) Account[]
        +findAccountByCard(userId, last4) Account
        +putAccount(userId, account) void
        +updateAccount(userId, account, expectedVersion) void
        +getCategories(userId, ids) Category[]
        +getTags(userId, ids) Tag[]
        +listCategories(userId) Category[]
        +listTags(userId) Tag[]
        +putCategory(userId, category) void
        +putTag(userId, tag) void
        +getRule(userId, merchantKey) Rule
        +listRules(userId) Rule[]
        +putRule(userId, rule) void
        +getBudget(userId, id) Budget
        +listBudgets(userId) Budget[]
        +putBudget(userId, budget) void
        +updateBudget(userId, budget, expectedVersion) void
        +deleteBudget(userId, id, expectedVersion) void
        +getBroker(userId, id) Broker
        +listBrokers(userId) Broker[]
        +putBroker(userId, broker) void
        +updateBroker(userId, broker, expectedVersion) void
    }
    class IngestionRepository {
        +claimFile(userId, sha256, importId, now) FileClaimResult
        +setFileStatus(userId, sha256, status, at) void
        +claimMessage(userId, messageId, now) boolean
        +releaseMessage(userId, messageId) void
        +rowClaimItem(userId, fingerprint) TransactItem
        +putImport(userId, job) void
        +updateImport(userId, job) void
        +getImport(userId, id) ImportJob
        +getMessage(userId, messageId) IngestMessage
        +updateMessage(userId, message) void
        +putUnparsed(userId, entry) void
        +deleteUnparsed(userId, entry) void
        +listUnparsed(userId) UnparsedEntry[]
        +deleteUnparsedAll(userId) number
        +countUnparsed(userId) number
        +getToken(hash) IngestToken
        +listConnections(userId) Connection[]
        +writeConnection(connection, putToken, deleteToken) void
        +writeConnections(userId, writes) void
        +touchConnection(userId, connectionId, at) void
    }
    class RawObjectStore {
        +putRawEmail(userId, messageId, mime) string
        +presignCsvUpload(userId, importId, maxBytes) PresignedPost
        +getObject(key) Uint8Array
        +listRawEmails(userId) RawObject[]
        +deleteObjects(keys) string[]
    }
    class ParameterStore {
        +getParameters(prefix) Map
    }
    TransactionRepository --> DynamoStore
    InvestmentTxRepository --> DynamoStore
    AggregateRepository --> DynamoStore
    ReferenceRepository --> DynamoStore
    IngestionRepository --> DynamoStore
    TransactionRepository ..> Keys
    InvestmentTxRepository ..> Keys
    AggregateRepository ..> Keys
    ReferenceRepository ..> Keys
    IngestionRepository ..> Keys
```

The `claim...` methods are conditional puts with `attribute_not_exists` and return `false`
when the item already exists. They are how the pipeline makes every source idempotent.
`claimFile` is the one exception: its condition is `attribute_not_exists(SK) OR #status =
:failed`, or a claim stuck in `UPLOADING` for more than 5 minutes or in `PROCESSING` for more
than 2 minutes (by its `updatedAt`), or one without `updatedAt` that is not `DONE`. So a file
whose last import failed or stopped can be claimed again for a new import, and otherwise
`FileClaimResult` carries the existing import's id. `claimMessage` also takes back a claim
still `processing` whose `claimedAt` is more than a minute old, and `releaseMessage` deletes a
claim that is still `processing` after processing threw.
`rowClaimItem` does not write: it returns the conditional put of `ROWFP#<hash>` so that
`TransactionService` writes it in the same `TransactWriteItems` as the transaction, and a row
is marked as imported only if its transaction was saved. `findAccountByCard` queries the
user's `ACCOUNT#` items and returns the one whose `cardLast4s` contains `last4` (a user has
few accounts, so no index is needed). `writeConnections` writes several connections and
their `TOKEN#` items in one `TransactWriteItems` (`createGmail`). `listCategories` returns the `GLOBAL` categories followed by
the user's own, and `listTags` the user's tags. `getCategories(userId, ids)` resolves each id
under `GLOBAL` or the user's partition, so a built-in id is valid; `getTags` reads the user's
partition only. `getRule` reads the user's `RULE#<merchantKey>` (an alert or a manual entry
needs one rule), and `listRules` queries every `RULE#` of the user (a statement import loads
them once). `listUncategorized` queries the **uncategorized** index by `uncatPK`, newest
first. Feature 002 builds only `addItems(deltas)` of `AggregateRepository`, one `ADD` update
per rollup key; its read methods arrive with features 03 and 04, which show the totals.
Feature 05 adds the global rate item: `getFxLatest` reads `FX#USD-CRC` / `LATEST`,
`putFxLatest` puts it unless the stored `rateDate` is newer, and `markFxFailure` sets
`failedAt`; `getCurrencyCounts` is one `BatchGetItem` of the user's two `CURRENCY#` items.
`getInvestmentMonths` is one `BatchGet` of the
`MONTH#<yyyy-mm>#INV` items for the months asked for.
Feature 07 adds the `InvestmentTransactions` table without a secondary index. `Keys.inv`
builds `INV#<localDate>#<id>`. `InvestmentTxRepository.listTrades(userId, brokerId, ticker)`
queries the user's `INV#` items with `DynamoStore.query(..., {consistent: true})` (the new
`consistent` option, `ConsistentRead`) and filters them to the broker and ticker, so a replay
always sees every committed trade; `get` is the same consistent query filtered on `id`, and
`listAll(userId)` is the unfiltered query. `putItem`, `updateItem`, and `deleteItem` return
`TransactItem`s, so a correction that moves the date deletes the old item and puts the new one
in the same `TransactWriteItems` (`moveItems`). `AggregateRepository.getHolding` reads the one
`HOLDING#` item with `ConsistentRead` before the trades, so the replay writes against the version
it read; `holdingItem` is a whole `Put` of the
`HOLDING#` item conditioned on that `version` (or on no item for a first buy), `deleteHoldingItem` removes it when no trade is
left, and `cashDelta` and `investMonthDelta` are `ADD` updates of `CASH#<brokerId>` and
`MONTH#<yyyy-mm>#INV`. `PRICE#<ticker>` / `LATEST` items are read by `getPrices` (a
`BatchGet`), written whole by `putPrice` (with `ttl` 30 days ahead), `markPriceFailure` sets
only `lastError`, `lastAttemptAt`, and `ttl`, and `claimPriceRefresh` is the conditional
update of `lastAttemptAt` that lets one request refresh a ticker. Repositories strip `PK` and `SK` before
returning items, so services never see key strings.
Feature 06 adds the deletion of held emails. `DynamoStore.get(table, key, {consistent})`
reads with `ConsistentRead` when asked; `getToken` is its one caller that asks, so a revoked
key is refused on the very next request. `batchDelete(table, keys)` sends `BatchWriteItem`
delete requests 25 at a time, retries the unprocessed ones once, and returns the keys still
left. `deleteUnparsedAll(userId)` queries every `UNPARSED#` item of the user's partition
(with or without a reason) and deletes them through `batchDelete`, returning how many are
left; it never touches `MSG#`. `RawObjectStore.listRawEmails(userId)` lists only
`raw/<userId>/`, following every continuation token, and returns each key with its
`LastModified`; `deleteObjects(keys)` sends `DeleteObjects` with `Quiet: true` 1,000 keys at
a time and returns the keys that failed; `getObject` throws `MissingObjectError` for S3's
`NoSuchKey`.

---
## 4. Transactions core

Manual entry, Gmail alerts, and CSV rows all end in `TransactionService`. It checks the
account, asks `DuplicateMatcher` whether the transaction matches one already recorded, asks
`RollupPlanner` for the category, tag, and spending-slice rollup changes, and writes the transaction, its
source claims, the account's `transactionCount`, and the rollup deltas in one
`TransactWriteItems`. Merges and deletes are guarded by `version`. Amounts are saved in
their own currency; nothing is converted (research R1). Manual entries are normalized and
categorized here; statement rows and alerts arrive from `IngestPipeline` already
categorized (section 5a).

```mermaid
classDiagram
    direction LR
    class TransactionService {
        +create(userId, input) Transaction
        +save(userId, parsed, extraItems) Transaction
        +saveBatch(userId, rows) Transaction[]
        +merge(userId, keepId, dropId, versions, extraItems) Transaction
        +delete(userId, id, version) void
        +update(userId, id, changes, actor) TransactionUpdate
        +fileWaiting(userId, rule) number
        -write(oldTxn, newTxn, extraItems) void
        -retryOnConflict(write) void
    }
    class TransactionUpdate {
        +Transaction transaction
        +OfferRule offerRule
    }
    class OfferRule {
        +string merchantKey
    }
    class RollupPlanner {
        +plan(oldTxn, newTxn) RollupDelta[]
        -spendingDeltas(txn, sign) RollupDelta[]
        -net(deltas) RollupDelta[]
    }
    class RollupDelta {
        +string key
        +number expenseMinor
        +number incomeMinor
        +number spentMinor
        +number count
    }
    class TransactionQueryService {
        +list(userId, from, to) TransactionList
    }
    class TransactionList {
        +Transaction[] transactions
        +string latestMonthWithData
    }
    class AlreadyClaimedError
    class DuplicateMatcher
    class Normalizer
    class Categorizer
    class ReferenceRepository
    class TransactionRepository
    class AggregateRepository
    class DynamoStore
    TransactionService --> DuplicateMatcher : findMatch
    TransactionService --> Normalizer : merchantKey
    TransactionService --> Categorizer : manual entries
    TransactionService --> RollupPlanner : plan
    TransactionService --> ReferenceRepository : account, transactionCount item, categories, tags, rule
    TransactionService --> TransactionRepository : txn items, listUncategorized
    TransactionService --> AggregateRepository : addItems
    TransactionService --> DynamoStore : transactWrite
    TransactionService ..> AlreadyClaimedError : throws
    TransactionService ..> TransactionUpdate : returns
    TransactionUpdate *-- "0..1" OfferRule
    RollupPlanner ..> RollupDelta : creates
    TransactionQueryService --> TransactionRepository
    TransactionQueryService ..> TransactionList : returns
```

`create` is the manual-entry path: `purchase` for money out and `income` for money in, with
`sources = [manual]` and `userSetFields = [merchantRaw]` when a description was typed. A
manual entry is never merged automatically; a near match is saved with
`possibleDuplicateOf` set. `save` is called by `IngestPipeline` for a statement row or an
alert. `merge` keeps one transaction with the union of both sources and the richer value of
each field (research R3) and deletes the other in the same write, decrementing its
account's counter. The kept transaction is the existing one for an exact match found by the
pipeline (an alert merging into a statement row takes the alert's merchant unless the
merchant was set by hand, because a BN statement cuts it at 30 characters), and the one the
user chose to keep for a pair merged from the review inbox. `delete` (01-S10) removes the
`TXN#` item with its `version`, decrements the counter, and clears `possibleDuplicateOf` on
every transaction proposed as its duplicate (found through the review index); the `ROWFP#` and `MSG#`
claims stay, so a re-import or a re-sent email does not bring it back. A failed `version`
condition throws `ConflictError` (409).

`create` also takes `categoryId` and `tagIds` from the form. With a category chosen it
records `categorizedBy = user` and adds `categoryId` (and `tagIds` when chosen) to
`userSetFields`; with "Choose automatically" it reads the user's rule for the
`merchantKey` and applies its category and tags, never its kind (FR-020). `update` (02-S02)
validates the category and tag ids against the catalog, refuses a kind outside the
transaction's direction, reads the transaction, and writes the new version with
`categorizedBy = user` when the category changed and every changed field added to
`userSetFields`, conditional on the version it read; when that condition fails it re-reads and
applies the same changes once more, then throws `ConflictError`. It returns
`TransactionUpdate`, whose `offerRule` is `{merchantKey}` when the category or kind changed
and the transaction has a merchant, and `null` otherwise. `fileWaiting` (02-S05) queries the
**uncategorized** index for the waiting transactions of the rule's merchant and files them in
chunks of at most 100 items each (the `TXN#` items, with a version condition each, plus the
rollup keys the chunk needs), retrying a failed chunk once from a fresh read, and returns how
many left the "To categorize" list. A merge (research R7) keeps the category, tags, and kind
the user set by hand on either side, else the side that has a category, and caps the merged
tags at 20.

Every write goes through `write(oldTxn, newTxn, extraItems)`: it adds
`RollupPlanner.plan(oldTxn, newTxn)` to the items and sets or removes `uncatPK` and `uncatSK`.
When DynamoDB cancels the write with `TransactionConflict` (another write is changing the
same rollup item at that moment), `retryOnConflict` tries again up to 5 times with a random
wait of 25 to 400 ms; this is separate from the version retry of `update`.

`extraItems` are conditional writes to other tables that must succeed or fail together with
the transaction; the CSV pipeline passes the row's `ROWFP#` claim. If the transaction is
cancelled because one of those conditions failed, `save` throws `AlreadyClaimedError` (not an
HTTP error), and the pipeline counts the row as already imported. Because the claim and the
transaction are one write, a row whose write failed for another reason is not claimed and
imports when the file is imported again. A statement import does not write the account item
per row: it adds its saved rows to `transactionCount` in one update at the end (research R6).
An import that stops on an error still counts the rows it saved; one cut off at the worker's
time limit may not, which is the one exception to the account lock (spec 001 Edge Cases).

`RollupPlanner` follows `Transaction.flow()` (section 1a): `expense` adds `amountMinor` to
`expenseMinor`, `refund` subtracts it, `income` adds it to `incomeMinor`, and `excluded`
touches no rollup; `count` moves by 1 for every counted transaction. It writes one
`MONTH#<yyyy-mm>#CAT#<id>#<currency>` key for the category, when there is one, and one
`MONTH#<yyyy-mm>#TAG#<id>#<currency>` key per tag. It subtracts the old version's
contribution and adds the new one's, then sums the deltas per key and drops every key whose
net is zero, so each rollup item appears at most once in a `TransactWriteItems` (DynamoDB
refuses a write that touches one item twice). Feature 03 adds the slice delta to the same
plan: for an `expense` or `refund`, one `SLICE#<localDate>#<currency>#<categoryId or
->#<tagsetKey>` key whose `spentMinor` moves by `amountMinor` (added for an expense,
subtracted for a refund) and whose `count` moves by 1; the old version's slice is subtracted
and the deltas are netted per key together with the `CAT` and `TAG` deltas, so an edit that
leaves the slice unchanged writes nothing for it. `RollupPlanner.plan(old, new)` takes no
budget argument, and `TransactionService` neither reads budgets nor uses `BudgetMatcher`:
the write depends only on the transaction. Feature 04 adds the `TOTAL` delta (every counted
transaction: `expense` adds to `expenseMinor`, `refund` subtracts, `income` adds to
`incomeMinor`, `count` moves by 1, whatever the category) and the `UNTAGGED` delta (`expense`
and `refund` transactions with no tag), netted per key with the others, so a category-only
edit writes no `TOTAL` delta; the worst-case merge plans at most 74 items. Feature 05 adds
the `CURRENCY#<currency>` delta as a separate term for every transaction of every kind,
`excluded` included: `+1` for each new version, `−1` for each old one, netted per key with
the others, so a create is `+1`, a delete `−1`, an edit `0`, and a merge of two into one `−1`;
the worst-case merge plans at most 75 items. No write converts an amount.

---
## 5. Module 01: Accounts and Ingestion

### 5a. CSV import and the shared pipeline

`IngestPipeline` handles both CSV statements and Gmail emails. Each source is claimed
(`FILE#`, `ROWFP#`, `MSG#`), so a repeat delivery is skipped. Templates are declarative
config objects; the two parsers are generic and interpret them. **Every template, its sample
file, and the exact result it must produce are in [Bank Formats](bank-formats.md)**; the
four supported templates are `bac-transacciones-mes` and `bn-consulta-saldos` (statements)
and `bac-notificacion` and `bn-voucher-digital` (card alert emails).

```mermaid
classDiagram
    direction LR
    class ImportService {
        +createImport(userId, accountId, sha256, size, fileName) ImportStart
        +getImport(userId, importId) ImportJob
        +markUploadFailed(userId, importId) ImportJob
    }
    class IngestPipeline {
        +processCsv(userId, importId) ImportJob
        +processEmail(userId, messageId, rawRef) IngestResult
        -checkFile(template, account, meta) string
        -ingest(userId, parsed, extraItems) IngestResult
        -rowFingerprint(accountId, templateId, parsed) string
    }
    class CsvReader {
        +decode(bytes) string[]
        +split(line, delimiter) string[]
        +normalize(text) string
    }
    class TemplateRegistry {
        +detect(lines) CsvTemplate
        +match(sender, subject) EmailTemplate
        +senderAllowlist() string[]
    }
    class Template {
        <<interface>>
        +string id
        +Bank bank
    }
    class CsvTemplate {
        +string layout
        +string delimiter
        +string[] header
        +PreambleSpec preamble
        +string detailMarker
        +Map columns
        +string merchant
        +string currencySource
        +TotalRowSpec totalRow
        +string checksum
        +KindRule[] kindRules
    }
    class KindRule {
        +string direction
        +RegExp pattern
        +string when
        +TransactionKind kind
    }
    class EmailTemplate {
        +string[] senders
        +RegExp subject
        +string dkimDomain
        +Map fields
        +string clock
        +Map typeMap
    }
    class CsvTemplateParser {
        +extract(lines, template) StatementData
        +parseRow(row, template, meta, account) ParsedTransaction
    }
    class StatementData {
        +StatementMeta meta
        +RawRow[] rows
        +Checksum checksum
    }
    class StatementMeta {
        +string holderName
        +string iban
        +Currency currency
        +string statementDate
    }
    class KindResolver {
        +resolve(parsed, rules, ownIbans, holderName) TransactionKind
    }
    class AmountParser {
        +parse(text)$ number
    }
    class DateParser {
        +dmy(text)$ string
        +month(text)$ number
        +time(hour, minute, ampm)$ string
    }
    class HtmlText {
        +toText(html)$ string
    }
    class EmailTemplateParser {
        +parse(mime, template) ParsedTransaction
    }
    class ParsedRowSchema {
        <<Zod schema>>
        +validate(parsed) ParsedTransaction
    }
    class DuplicateMatcher {
        +findMatch(userId, candidate) DuplicateMatch
        +matchAll(candidates, existing) DuplicateMatch[]
        -classify(candidate, existing) string
    }
    class DuplicateMatch {
        +string type
        +Transaction existing
    }
    class TransactionService
    class Normalizer
    class Categorizer
    class IngestionRepository
    class ReferenceRepository
    class RawObjectStore
    class TransactionRepository
    Template <|.. CsvTemplate
    Template <|.. EmailTemplate
    CsvTemplate *-- KindRule
    ImportService --> IngestionRepository : claimFile, putImport, setFileStatus
    ImportService --> ReferenceRepository : account exists
    ImportService --> RawObjectStore : presignCsvUpload
    IngestPipeline --> RawObjectStore : read CSV or email
    IngestPipeline --> CsvReader : decode
    IngestPipeline --> TemplateRegistry
    IngestPipeline --> CsvTemplateParser
    IngestPipeline --> EmailTemplateParser
    IngestPipeline --> KindResolver
    IngestPipeline --> ParsedRowSchema
    IngestPipeline --> Normalizer : merchantKey
    IngestPipeline --> Categorizer : the user's rules
    IngestPipeline --> DuplicateMatcher
    IngestPipeline --> TransactionService : save or merge
    IngestPipeline --> IngestionRepository : claims, import status
    IngestPipeline --> ReferenceRepository : account, accounts, account by card, rules
    TemplateRegistry --> CsvReader : normalize
    CsvTemplateParser ..> CsvTemplate
    CsvTemplateParser --> CsvReader : split
    CsvTemplateParser --> AmountParser
    CsvTemplateParser --> DateParser
    CsvTemplateParser ..> StatementData : returns
    StatementData *-- StatementMeta
    KindResolver ..> KindRule
    EmailTemplateParser ..> EmailTemplate
    EmailTemplateParser --> HtmlText
    EmailTemplateParser --> AmountParser
    EmailTemplateParser --> DateParser
    DuplicateMatcher --> TransactionRepository : findNear
    DuplicateMatcher ..> DuplicateMatch : returns
```

**`ImportService`.** `createImport` claims `FILE#` and writes `IMPORT#` as `UPLOADING` with
the file's name and `updatedAt`. `getImport` reports a job still `UPLOADING` 5 minutes after
its last change ("The file was not uploaded. Choose it again.") or still `PROCESSING` 2
minutes after it ("The import stopped before it finished. Import the file again; rows already
saved are skipped.") as `FAILED`. `markUploadFailed` serves `POST
/api/imports/{id}/upload-failed`: the wizard calls it when the browser's upload fails, and it
sets the job and `FILE#` to `FAILED` ("The file could not be uploaded. Try again."), so the
same file can be chosen again at once; a job that is no longer `UPLOADING` is a `409`.

**`processCsv` step by step.** The job and `FILE#` are set to `PROCESSING` when it starts. An
error thrown at any step ends both `FAILED` with "The import stopped before it finished.
Import the file again; rows already saved are skipped." instead of leaving them stuck.

1. Read `IMPORT#` (for `accountId`) and the account, then the object's bytes.
   `CsvReader.decode` tries UTF-8 and falls back to Windows-1252.
2. `TemplateRegistry.detect(lines)` tries each CSV template's detection rule against the
   first lines. `extract` reads the preamble (if the layout is `sectioned`), the data rows
   with their line numbers, and the bank's printed totals.
3. `checkFile` returns a failure reason when no template matched, the template's bank is not
   the account's bank, the file's currency is not the account's currency, or the detail
   header is not the expected one. The import is then `FAILED` with that reason, and
   `FILE#` is set to `FAILED` so the file can be uploaded again.
4. The user's rules are loaded once for the whole import (`ReferenceRepository.listRules`,
   one query) into a `RuleSet`. Every row first goes through `parseRow` →
   `ParsedRowSchema.validate` (a failure becomes a `RowError` with the line number and
   reason) → `KindResolver.resolve` (with the IBANs of all the user's accounts and the
   preamble's holder name) → `Normalizer` → `Categorizer` (a user rule may replace the
   kind). Then the account's transactions
   from the first row's date − 3 days to the last row's date + 3 days are loaded in one
   paginated query, `DuplicateMatcher.matchAll` matches the rows in file order in memory
   (each existing transaction to at most one row), and the rows are written 16 at a time
   with `TransactionService.save` or `merge`, passing `rowClaimItem` as an extra item.
   New rows that add to a rollup are grouped by the rollup items they touch and written
   several per write with `TransactionService.saveBatch` (at most 100 items); no two
   writes in flight touch the same rollup item, and a batch refused by a row claim is
   written again row by row (002 research R8).
   `AlreadyClaimedError` counts the row as already imported (`skipped`). Rows whose kind is
   `transfer` are counted in `transfers` as well as `imported`. The saved rows are added to
   the account's `transactionCount` in one update. Categorizing before the match means a
   merged transaction already carries its categorization, so the merge can compare the two
   sides (research R7).
5. Compare the out and in totals of the rows, including those skipped as already imported,
   with the printed totals into `ChecksumResult` (for BAC, also the number of debits and of
   credits on its `Total` line), then write `IMPORT#` (`DONE`, counts, row errors, checksum)
   and set `FILE#` to `DONE`.

`rowFingerprint` is the SHA-256 of `accountId | templateId | localDate | statementRef |
amountMinor | direction`; the row's position in the file is not part of it, so an overlapping
statement downloaded later skips the rows already imported.

**`processEmail`.** `TemplateRegistry.match` picks the template by sender and subject,
`DkimVerifier` checks the signature against its `dkimDomain`, `EmailTemplateParser.parse`
turns the HTML into text and reads the fields, and `ReferenceRepository.findAccountByCard`
resolves the card to an account. The alert is then normalized and categorized with the
one rule it needs (`ReferenceRepository.getRule`), before `DuplicateMatcher`, as a statement
row is. A missing field, an unknown transaction type, or an unknown
card leaves the message `unparsed` with a reason (`FIELD_MISSING:<field>`,
`UNKNOWN_TYPE:<type>`, `UNKNOWN_CARD:<last4>`). Only a definite DKIM failure is `rejected`:
when the bank's key cannot be looked up (a DNS failure or a DKIM `temperror`),
`DkimVerifier` throws `ServiceUnavailableError` (503). Any error thrown after the `MSG#`
claim releases it (`releaseMessage`) before the `5xx`, so the script's resend is processed
and not answered `duplicate`. The result, and the `MSG#` item, carry the `transactionId`
saved or merged into.

`DuplicateMatch.type` is `exact` (merge into the existing transaction), `near` (save with
`possibleDuplicateOf` set), or `none`. **Exact**: one side is a statement row and the other an
alert email, with the same account, currency, amount, and `localDate`, and the existing
transaction does not already carry the candidate's source. **Near**: same account, currency,
and amount, dates up to 3 days apart, the two share no source, and neither lists the other in
`declinedDuplicateIds`. Two rows of the same statement never match (they share the `csv`
source), and a manual entry is only ever a near match. Templates live in
code under `api/src/ingest/templates/`. The golden tests read the redacted samples in
`docs/samples/` and assert the results listed in [Bank Formats](bank-formats.md).

### 5b. Gmail connection and review inbox

```mermaid
classDiagram
    direction LR
    class ConnectionService {
        +createGmail(userId) GmailSetup
        +authenticate(token) IngestToken
        +list(userId) ConnectionView[]
        +rotate(userId, connectionId) GmailSetup
        +revoke(userId, connectionId) PurgeResult
        +heldEmails(userId) HeldEmails
        +purgeHeldEmails(userId) PurgeResult
        +heartbeat(token) void
        -newToken() string
        -hash(token) string
    }
    class ConnectionView {
        +Connection connection
        +boolean stale
    }
    class GmailSetup {
        +string connectionId
        +string token
        +string script
    }
    class HeldEmails {
        +number count
        +string oldestReceivedAt
        +number entries
    }
    class PurgeResult {
        +number deleted
        +number left
    }
    class RawObjectStore
    class DkimVerifier {
        +verify(mime, dkimDomain) boolean
    }
    class ReviewService {
        +list(userId) ReviewList
        +listDuplicates(userId) DuplicatePair[]
        +dismiss(userId, transactionId, version) void
        +retry(userId, messageId) IngestResult
    }
    class ReviewList {
        +Transaction[] uncategorized
        +DuplicatePair[] duplicates
        +UnparsedEntry[] unparsed
        +number count
    }
    class IngestPipeline
    class TemplateRegistry
    class IngestionRepository
    class TransactionRepository
    ConnectionService --> IngestionRepository : TOKEN#, CONN#, UNPARSED#
    ConnectionService --> RawObjectStore : list, delete raw/
    ConnectionService --> TemplateRegistry : senderAllowlist
    ConnectionService ..> HeldEmails : returns
    ConnectionService ..> PurgeResult : returns
    ConnectionService ..> GmailSetup : returns
    ConnectionService ..> ConnectionView : returns
    IngestPipeline --> DkimVerifier
    ReviewService --> TransactionRepository : review GSI, uncategorized index
    ReviewService --> IngestionRepository : MSG#, UNPARSED#
    ReviewService --> IngestPipeline : retry processEmail
    ReviewService ..> ReviewList : returns
```

`ConnectionService.createGmail` first revokes every connection of the user that is not
`revoked` (deletes its `TOKEN#` item and sets `status = revoked`) and creates the new
`pending` one in the same `TransactWriteItems`, so a user has at most one working key
(Clarification 4). `rotate` swaps the token on the same connection and sets it `pending`.
`ConnectionService.authenticate` hashes the bearer token and looks up `TOKEN#<sha256>`. A
revoked token has no item, so the lookup fails and `IngestRouter` returns `401`. The token is
returned only once, from `createGmail` or `rotate`, and is never stored or logged.
`isStale(now)` on `Connection` compares `lastSeenAt` with a 24-hour threshold (01-S09).
`ConnectionView.connection` carries only `id`, `status`, `tokenPrefix`, `lastSeenAt`,
`createdAt`, and `revokedAt`, never the token's hash or the owner. Feature 001 builds no
delivery counts per outcome (task T112): the Connections page shows the status and the
script's last contact. `rotate` and `revoke` of an unknown connection are `404`.

`revoke` (feature 06) runs in two steps. First the `TransactWriteItems` deletes `TOKEN#` and
sets the connection `revoked` with `revokedAt`; if it fails, the call fails and nothing has
changed. Then `purgeHeldEmails` lists `raw/<userId>/`, deletes every object regardless of age
(`DeleteObjects`), and deletes the user's `UNPARSED#` entries (`deleteUnparsedAll`). A failure
in that second step never fails the call: `revoke` returns `PurgeResult` with `left`, the
objects and entries that could not be deleted, or `null` when the listing failed.
`PurgeResult.deleted` counts only the objects from the last 30 days, the ones `heldEmails`
counts (`count` and `oldestReceivedAt` over `LastModified`). `heldEmails` also counts the
user's `UNPARSED#` entries (`entries`, `IngestionRepository.countUnparsed`), so an entry that
outlived its deleted email keeps "Delete them now" on the page. A connection already `revoked`
is `409` and keeps its `revokedAt`. `createGmail` and `rotate` never delete held emails. The
`MSG#` items stay, so a re-sent email is never recorded twice. `revoke` and
`purgeHeldEmails` log one line each with counts and the connection id only.

`DkimVerifier.verify` passes when at least one valid signature's `d=` equals `dkimDomain` or
is a subdomain of it; other signatures on the same email are ignored. It returns `false` only
for a definite failure, and throws `ServiceUnavailableError` when the DNS lookup fails or the
bank's signature gives a `temperror`. `ReviewList.unparsed`
shows each message's reason in words ("Card ending 1111 isn't linked to an account").
`ReviewService.retry` reads the `MSG#` item, sets it to `processing` (keeping its reason), and
calls `processEmail` again with its stored `rawRef` and `receivedAt`, so an email can be
processed once its card has been added to an account or a template has been fixed. The
`UNPARSED#` entry is removed only once that ends `imported` or `rejected`; a still-`unparsed`
outcome rewrites it with the new reason. If processing throws, the `MSG#` item goes back to
`unparsed` with its reason and the entry stays, so the email is still listed and can be
retried (task T179); a retry left `processing` for over a minute can be retried again. An
email received more than 30 days ago is gone: retry throws `GoneError` (410) and removes the
entry, and `list` does not show it (FR-025a). So is a newer email whose stored content is
missing (deleted by Disconnect or "Delete them now", feature 06): `getObject` throws
`MissingObjectError`, and retry deletes the entry and throws `GoneError` (410) with the same
message. `ReviewList.uncategorized` is read with
`TransactionRepository.listUncategorized`, newest first, and `count` is the sum of the three
lists, the number the shell's Review badge shows. `dismiss` adds each transaction's id to the
other's `declinedDuplicateIds`.

### 5c. Accounts

```mermaid
classDiagram
    direction LR
    class AccountService {
        +list(userId) Account[]
        +create(userId, input) Account
        +update(userId, accountId, changes, version) Account
        -validateCards(userId, cardLast4s, accountId) void
    }
    class ReferenceRepository
    class Account
    AccountService --> ReferenceRepository : ACCOUNT#
    AccountService ..> Account : returns
```

`validateCards` rejects a card that already belongs to another of the user's accounts
(`ValidationError`), because a card must route to exactly one account. An account's bank and
currency cannot change once transactions exist on it; the rest can be edited.

---
## 6. Module 02: Categorization and Rules

```mermaid
classDiagram
    direction LR
    class Normalizer {
        +normalize(merchantRaw) string
    }
    class RuleSet {
        +Map rules
        +get(merchantKey) Rule
    }
    class Categorizer {
        +categorize(ruleSet, merchantKey) Categorization
    }
    class Categorization {
        +string categoryId
        +string[] tagIds
        +TransactionKind kind
        +CategorizedBy categorizedBy
    }
    class RuleService {
        +upsert(userId, merchantKey, categoryId, tagIds, kind) RuleSaved
    }
    class RuleSaved {
        +Rule rule
        +number filed
    }
    class ReferenceRepository
    class TransactionService
    Categorizer --> RuleSet : the user's rule for the key
    Categorizer ..> Categorization : returns
    RuleSet ..> ReferenceRepository : loaded by listRules or getRule
    RuleService --> Normalizer : key already normalized
    RuleService --> ReferenceRepository : validate IDs, putRule
    RuleService --> TransactionService : fileWaiting
    RuleService ..> RuleSaved : returns
```

`Normalizer` lower-cases the merchant text, turns every character that is not a letter, a
digit, or white space into a space, removes every run of 1 to 5 digits (store numbers), collapses white
space, and trims, so `AUTOMERCADO ESCAZU 042` and `Automercado  Escazu 17` both give
`automercado escazu`. A run of 6 or more digits is kept, so `TEF A : 987654321` gives
`tef a 987654321` and transfers to different accounts stay different merchants. Accents are
kept, and an empty result means the transaction has no merchant: no rule can cover it.

`RuleSet` holds the user's rules by key: a statement import loads them once with
`listRules`, and an alert or a manual entry loads the one it needs with `getRule`.
`Categorizer` returns the rule's category, tags, and kind with `categorizedBy = rule` when the
user has a rule for the key, and no category (`categorizedBy` empty) otherwise. There are no
global rules. It is deterministic. When the rule has a `kind`, `Categorization.kind` carries
it and replaces the kind the template derived for a statement row or an alert (for example, a
rule that files the BAC row `DTR:inversiones_hapi_VT` as a `transfer`, because it is money
sent to the user's own broker account). A manual entry keeps the kind the user picked.
Category, tag, and kind changes on an existing transaction go through
`TransactionService.update` (section 4), and a merge never replaces a value the user set by
hand (`userSetFields`).

`RuleService.upsert` checks that the key is already normalized (`normalize(key) === key`),
validates the ids, and puts `RULE#<merchantKey>`, replacing any earlier rule for that
merchant. It then calls `TransactionService.fileWaiting`, and returns `RuleSaved {rule,
filed}`. A rule with a category files every waiting transaction of its merchant; a rule with
only a kind changes the kind where it may (not a manual entry, kind not set by hand), and
counts in `filed` those that become `transfer` or `card_payment`. Transactions that already
have a category are never changed.

There is no catch-all: no rule and no fallback ever files a transaction under "Other" or any
other category on its own. A transaction that no rule settles stays without a category
("Uncategorized") and, unless it is a transfer or a card payment, waits in the review inbox
until the user decides.

### Catalog and settings

Categories, tags, and the user's settings are reference data that every other module reads:
the category select of a transaction, the filters of a budget, the labels of the dashboard.
These classes are how the user sees and extends them.

```mermaid
classDiagram
    direction LR
    class CatalogService {
        +list(userId) Catalog
        +createCategory(userId, name) Category
        +createTag(userId, name) Tag
        -assertNameFree(existing, name) void
    }
    class Catalog {
        +Category[] categories
        +Tag[] tags
    }
    class SettingsService {
        +get(userId) SettingsView
        +update(userId, changes) SettingsView
    }
    class GlobalCatalogSeed {
        <<deploy-time seed>>
        +Category[] categories
        +run() void
    }
    class ReferenceRepository
    class Category
    class Tag
    class UserSettings
    CatalogService --> ReferenceRepository : listCategories, listTags, putCategory, putTag
    CatalogService ..> Catalog : returns
    Catalog *-- Category
    Catalog *-- Tag
    SettingsService --> ReferenceRepository : getSettings, putSettings
    SettingsService ..> UserSettings : returns
    GlobalCatalogSeed --> ReferenceRepository : GLOBAL CAT# items
```

- **`CatalogService.list`** returns the global categories followed by the user's own, and the
  user's tags, each sorted by name (`localeCompare` with the `es` locale). It is the one
  source for every category select and tag `ChipSelect` in the UI.
- **`createCategory` and `createTag`** write a `CAT#<id>` or `TAG#<id>` item under the user's
  partition with `scope = user` and a ULID id. `assertNameFree` compares names without
  case or surrounding spaces against the global and the user's entries and throws
  `ConflictError` (409) when the name is taken. Renaming and archiving stay in the backlog
  with the rule editor (02-S04).
- **`SettingsService`** arrives with feature 03, the first that reads the week start; the
  Settings page of feature 002 has only the Categories and Tags sections.
  **`SettingsService.get`** returns the `PROFILE` item, or the default
  (`weekStart` `MONDAY`, no `timeZone`) when the user has none yet. **`update`** writes the
  `PROFILE` item and calls nothing else: weekly periods are computed from `weekStart` when
  the Budgets page is read, so every weekly budget follows the new day at once.
- **`GlobalCatalogSeed`** writes the global categories below as `PK = GLOBAL`, `SK =
  CAT#<id>`, `scope = global` items when the Data stack is created and whenever the list of
  items changes, because the items are the custom resource's parameters (see the
  [architecture](architecture.md)). It is idempotent: running it again overwrites the same
  items. There are no global tags; tags are always the user's own.

| Id | Name | | Id | Name |
|---|---|---|---|---|
| `groceries` | Groceries | | `education` | Education |
| `eating-out` | Eating out | | `entertainment` | Entertainment |
| `transport` | Transport | | `travel` | Travel |
| `fuel` | Fuel | | `health` | Health |
| `utilities` | Utilities | | `gifts-donations` | Gifts and donations |
| `phone-internet` | Phone and internet | | `bank-fees` | Bank fees |
| `subscriptions` | Subscriptions | | `income-interest` | Income and interest |
| `clothing` | Clothing | | `other` | Other |

"Other" is an ordinary category that only the user can choose. "Uncategorized" is not a
category: it is the name shown for a transaction whose `categoryId` is empty. The dashboard
shows both as muted last rows and never as its headline (section 2d).

---

## 7. Module 03: Budgets

```mermaid
classDiagram
    direction LR
    class BudgetService {
        +create(userId, input) Budget
        +update(userId, budgetId, changes) Budget
        +delete(userId, budgetId, version) void
    }
    class BudgetMatcher {
        +matches(slice, budget) boolean
    }
    class PeriodCalculator {
        <<shared/>>
        +periodStart(date, budget, weekStart) string
        +periodEnd(date, budget, weekStart) string
        +daysInPeriod(date, budget, weekStart) number
        +daysLeft(today, budget, weekStart) number
        +elapsedDays(today, budget, weekStart) number
        +state(today, budget) BudgetState
    }
    class BudgetAnalyticsService {
        +progress(userId, today) BudgetProgress[]
        +burndown(userId, budgetId, today) BurndownSeries
    }
    class BudgetProgress {
        +Budget budget
        +BudgetState state
        +string periodStart
        +string periodEnd
        +number daysLeft
        +number spentMinor
        +number limitMinor
        +number remainingMinor
        +number overByMinor
        +number percent
        +number expectedMinor
        +Pace pace
        +number paceByMinor
    }
    class BurndownSeries {
        +string[] dates
        +number[] cumulativeSpentMinor
        +number[] paceMinor
        +number limitMinor
    }
    class SpendingSlice
    class ReferenceRepository
    class AggregateRepository
    BudgetService --> ReferenceRepository : validate IDs, listBudgets, putBudget, updateBudget, deleteBudget
    BudgetAnalyticsService --> ReferenceRepository : listBudgets, getBudget, getSettings
    BudgetAnalyticsService --> AggregateRepository : querySlices
    BudgetAnalyticsService --> BudgetMatcher
    BudgetAnalyticsService --> PeriodCalculator
    BudgetMatcher ..> SpendingSlice : reads
    BudgetAnalyticsService ..> BudgetProgress : returns
    BudgetAnalyticsService ..> BurndownSeries : returns
```

`BudgetService` validates and stores the budget item and nothing else. `create` checks that
the category and tag ids exist, that no other budget has the same `nameKey` (the name trimmed
and lower-cased), and that the user has fewer than 20 budgets, then puts `BUDGET#<id>`.
`update` is conditional on `version` and never changes `currency`. `delete` removes the item
with its `version` (`409` when it changed, `404` when it is gone) and touches no transaction,
category, tag, slice, or other budget. There is no backfill and no `rebuildWeekly`: no budget
holds a total, so a new, edited, or deleted budget, or a new week-start day, needs no
recount.

`BudgetMatcher.matches(slice, budget)` returns true when `slice.currency` equals
`budget.currency`, the slice's category is in `categoryIds` (or the list is empty), and the
slice has any of `tagIds` (or the list is empty). A slice holds only spending (`expense` and
`refund` flows), so income, transfers, and card payments never reach the matcher, and a
transaction counts at most once per budget because it is in exactly one slice.

`PeriodCalculator` lives in `shared/`, so the API and the budget dialog and cards use the
same rules. It works on `yyyy-mm-dd` Costa Rica dates. `periodStart`, `periodEnd`,
`daysInPeriod`, `daysLeft` (days after today until the period ends), and `elapsedDays`
(days from the start to today, today included) follow the budget's `period` and the user's
`weekStart`; `state` is `running`, `upcoming` (a custom range before its start), or `ended`
(a custom range after its end), and is derived, never stored.

`BudgetAnalyticsService.progress(userId, today)` lists the budgets, computes each one's
current period, queries the slices of the date ranges those periods cover with
`AggregateRepository.querySlices`, and sums `spentMinor` over the matching slices of each
budget at read time; nothing is recounted. `BudgetProgress.percent` is
`round(spent × 100 ÷ limit)` with no upper bound, so an exceeded budget reads above 100 and
a budget with more refunds than purchases reads below 0. `remainingMinor` is limit minus
spent and `overByMinor` is `max(0, spent − limit)`. `expectedMinor` is the even pace for
today only, `round(limit × elapsedDays ÷ daysInPeriod)`; it is the pace tick on the budget's
`Meter` and the basis of the card's pace sentence (section 2d). `pace` is `on` when spent is
within 5% of the limit of `expectedMinor`, otherwise `ahead` or `under`, and `paceByMinor` is
the distance from `expectedMinor`. The list is ordered with running and upcoming budgets by
`percent` descending, then ended custom ranges by `endDate` descending.

`BudgetAnalyticsService.burndown(userId, budgetId, today)` sums the matching slices of the
budget's current period per date. `BurndownSeries.dates` holds every date of the period,
`paceMinor` is the even-spending line `limit × day ÷ daysInPeriod` with one value per date,
and `cumulativeSpentMinor` has one value per date up to and including today (so it is shorter
than `dates` until the period ends); the chart then shows the rest of the period as empty
and not as flat spending. `limitMinor` is the limit line. All amounts are minor units of the
budget's currency, and the week-start day comes from the user's settings (the dates are
Costa Rica dates, not a setting).

---
## 8. Module 04: Dashboard

```mermaid
classDiagram
    direction LR
    class SpendingAnalyticsService {
        +byCategory(userId, month, currency) CategoryBreakdown
        +byTag(userId, month, currency) TagBreakdown
        +summary(userId, from, to) SpendingSummary
    }
    class CategoryShare {
        +string categoryId
        +string name
        +number expenseMinor
        +number shareBps
    }
    class TagTotal {
        +string tagId
        +string name
        +number expenseMinor
        +number limitMinor
        +string budgetName
    }
    class MonthTotal {
        +string month
        +Currency currency
        +number incomeMinor
        +number expenseMinor
        +number count
    }
    class SpendingSummary {
        +MonthTotal[] months
        +string firstMonth
        +Currency[] accountCurrencies
        +string latestEarlierMonth
    }
    class AggregateRepository
    class ReferenceRepository
    class TransactionRepository
    SpendingAnalyticsService --> AggregateRepository : MONTH# items
    SpendingAnalyticsService --> ReferenceRepository : category and tag names, accounts
    SpendingAnalyticsService --> ReferenceRepository : budgets
    SpendingAnalyticsService --> TransactionRepository : first date
    SpendingAnalyticsService ..> SpendingSummary : returns
    SpendingAnalyticsService ..> CategoryShare : returns
    SpendingAnalyticsService ..> TagTotal : returns
    SpendingAnalyticsService ..> MonthTotal : returns
```

Every amount is in minor units of one currency. `byCategory` keeps `Uncategorized` as its
own row (`categoryId` null, the `TOTAL` item minus the month's `CAT` items) instead of
dropping it, and `shareBps` is absent when the month's spending is zero or below. `summary`
returns one `MonthTotal` per month and currency in the range, filling months with no item as
zero, so a month with no income shows as `₡0` or `$0` and not as a gap. Tag totals can
overlap, because a transaction with two tags counts in both; `limitMinor` and `budgetName`
are set only when exactly one `MONTHLY` budget in the same currency, with no categories,
targets that tag alone. The service returns rows unordered: the page ranks them, folds the
tail, and writes the headline (`app/lib/breakdown.ts`).

---
## 9. Module 05: Multi-Currency

```mermaid
classDiagram
    direction LR
    class FxService {
        +latest(today) FxRate
    }
    class FxRateProvider {
        <<interface>>
        +latest(today) FxRate
    }
    class BccrRateProvider {
        -string endpoint
        -string indicator
        -string token
        +latest(today) FxRate
        -buildUrl(fromDate, toDate) string
        -parseSeries(text) FxRate
    }
    class Fx {
        <<shared/fx.ts>>
        +parseRate(rateText)$ Fraction
        +combine(ownMinor, otherMinor, rateText, target)$ number
    }
    class FxRouter
    class FxRate
    class AggregateRepository
    class ParameterStore
    FxRateProvider <|.. BccrRateProvider
    FxRouter --> FxService
    FxService --> FxRateProvider
    FxService --> AggregateRepository : FX#USD-CRC LATEST
    BccrRateProvider --> ParameterStore : /FinanceApp/bccr/*
    BccrRateProvider ..> FxRate : returns
```

- No transaction is converted when it is saved: a transaction has no USD amount and no rate,
  and totals and budgets stay per currency. The rate is used only for the Transactions page's
  combined estimate, computed when the page is shown and never stored.
- `FxService.latest(today)` reads `FX#USD-CRC` / `LATEST`. When its `checkedOn` is today it
  returns it without calling the BCCR. Within 10 minutes of `failedAt` it returns the item as
  it is, or none. Otherwise it asks the provider once; on success it puts `LATEST` with
  `checkedOn = today` and `source` "BCCR buy rate", unless the stored `rateDate` is newer, and
  on failure it sets `failedAt` and returns the stored item. Whether a rate is fresh, aged, or
  more than 7 days old is decided by the page from `rateDate`.
- `BccrRateProvider` reads the `endpoint` and `token` from Parameter Store once per Lambda
  container, with decryption, in one `GetParameters` call; the `indicator` is `317`, the buy
  rate, from the stack's `BCCR_INDICATOR` (the `/FinanceApp/bccr/indicator` parameter holds
  Part 2's sell rate and is not read). `buildUrl` produces
  `{endpoint}/{indicator}/series?fechaInicio=yyyy/mm/dd&fechaFin=yyyy/mm/dd&idioma=ES` for
  `today − 7` to `today`, with the query built by `URLSearchParams`, and the request sends
  `Authorization: Bearer <token>` with a 1.5-second limit (`AbortSignal.timeout`). The token
  and the header are never logged; the provider logs only the status, the duration, and the
  `rateDate` it found.
- `parseSeries` reads `datos[0].series`, an array of `{ fecha, valorDatoPorPeriodo }`, and
  takes the entry with the latest `fecha` on or before today whose value is a positive number,
  with its own date. The value's text is taken from the JSON source text (`JSON.parse` with a
  reviver reading `context.source`), so no binary floating point touches the rate. A non-`200`
  status, a malformed body, an empty series, a value that is not positive, or a timeout means
  no rate.
- `combine(ownMinor, otherMinor, rateText, target)` turns the rate text into an exact fraction
  with `BigInt`, adds the other currency's minor units converted at it to the amount already
  in `target`, and rounds the sum once, half to even, to the cent for dollars and to a whole
  colón for colones.
- `FxRouter` answers `GET /api/fx/rate` with `200 {rate}` or `200 {rate: null}`, and never
  fails because of the BCCR.

---

## 10. Module 07: Investments

### 10a. Recording, fees, and brokers

```mermaid
classDiagram
    direction LR
    class InvestmentService {
        +record(userId, input) InvestmentTransaction
        +correct(userId, id, changes) InvestmentTransaction
        +remove(userId, id, version) void
        +list(userId) InvestmentTransaction[]
        +monthlyFlows(userId, months) InvestmentMonthRollup[]
        -deriveCommission(broker, input) number
    }
    class HoldingCalculator {
        +replay(trades) ReplayResult
        +cashDelta(tx) number
        +monthDelta(tx) InvestmentMonthRollup
        -applyBuy(holding, tx) HoldingStep
        -applySell(holding, tx) HoldingStep
    }
    class ReplayResult {
        +Holding holding
        +HoldingStep[] steps
    }
    class HoldingStep {
        +string transactionId
        +string localDate
        +InvestmentType type
        +number quantityE8
        +number grossCents
        +number commissionCents
        +CommissionSource commissionSource
        +string feeExplained
        +number costChangeCents
        +number realizedGainCents
        +number quantityAfterE8
        +number costBasisAfterCents
    }
    class SaleTooLargeError
    class FeeCalculator {
        <<shared/ pure functions>>
        +fee(fee, baseCents)$ number
        +grossUp(fee, netCents)$ number
        +suggest(broker, type, assetClass, baseCents)$ FeeSuggestion
        +explain(fee, baseCents)$ string
    }
    class FeeSuggestion {
        +number commissionCents
        +number netCents
        +string explanation
    }
    class BrokerService {
        +list(userId) Broker[]
        +create(userId, name, fees) Broker
        +update(userId, brokerId, fees, version) Broker
    }
    class Broker
    class InvestmentMonthRollup
    class InvestmentTxRepository
    class AggregateRepository
    class ReferenceRepository
    class DynamoStore
    InvestmentService ..> InvestmentMonthRollup : returns
    InvestmentService --> ReferenceRepository : broker and its fees
    InvestmentService --> FeeCalculator : commission when omitted
    InvestmentService --> InvestmentTxRepository : INV# items, consistent query
    InvestmentService --> AggregateRepository : HOLDING#, CASH#, MONTH#INV
    InvestmentService --> HoldingCalculator
    InvestmentService --> DynamoStore : transactWrite
    HoldingCalculator ..> ReplayResult : returns
    ReplayResult *-- HoldingStep
    HoldingCalculator ..> SaleTooLargeError : throws
    FeeCalculator ..> Broker : reads fees
    FeeCalculator ..> FeeSuggestion : returns
    BrokerService --> ReferenceRepository : BROKER#
```

**What each type records.** The browser shows only these fields per tab, and
`HoldingCalculator.cashDelta` applies the cash column.

| Type | User enters | Fee rule and base | Broker cash | Holding |
|---|---|---|---|---|
| `DEPOSIT` | Amount sent from the bank, **or** the amount that arrived at the broker | `fees.deposit` on the amount sent | + (sent − fee) | — |
| `BUY` | Ticker, asset class, units, gross value (units × price) | `fees.buy[assetClass]` on the gross value | − (gross + fee) | + units, + cost (gross + fee) |
| `SELL` | Holding, units, gross value | `fees.sell[assetClass]` on the gross value | + (gross − fee) | − units, − average cost |
| `WITHDRAWAL` | Amount taken out of the broker | `fees.withdrawal` on that amount | − amount (the bank receives amount − fee) | — |

**`FeeCalculator`** lives in `shared/` and is used by the browser for the live suggestion and
by `InvestmentService` when `commissionCents` is omitted, so both always agree:

- `fee(fee, base) = flatCents + roundHalfEven(base × percentBps ÷ 10000)`, in integer
  arithmetic. Example: Hapi's deposit fee of 1.55% on $300.00 is
  `0 + roundHalfEven(30000 × 155 ÷ 10000) = 465`, so $4.65.
- `grossUp(fee, net)` is the amount to send so that `net` arrives:
  `roundHalfEven((net + flatCents) × 10000 ÷ (10000 − percentBps))`. The fee is then
  `gross − net`. This is the deposit form's "amount that arrived" mode: 1.55% on an arrival
  of $295.35 gives $300.00 sent.
- `suggest` picks `Broker.feeFor(type, assetClass)`, applies `fee`, and returns the
  commission, the net amount, and `explain`'s sentence, for example
  "Hapi buy fee, crypto: 1% of $200.00 = $2.00" or "Hapi buy fee, stocks and ETFs: $0.15
  flat".

`InvestmentService.record` stores the commission the user typed with `commissionSource =
manual`, or derives it with `deriveCommission` and stores `commissionSource = rule`. Editing a
broker's fees never changes commissions already stored on past transactions.

- **Average cost.** `replay` applies each sale through the private `applySell`, which removes
  `roundHalfEven(costBasis × soldQuantity ÷ quantity)` (computed with `BigInt`) and records
  `realizedGain = gross − commission − costRemoved`. Each buy goes through `applyBuy`, which
  adds its units and `gross + commission` of cost. Each applied trade is one `HoldingStep`
  (its cost change and, for a sale, its realized gain).
- **The replay rule.** Every write that touches a buy or a sell (`record`, `correct`,
  `remove`) reads the holding's trades with the consistent query of `InvestmentTxRepository.listTrades`,
  applies the change (add, replace, or drop the trade), and rebuilds the holding with
  `replay(trades)`, in date order, buys before sells on one date, then by id. A sale larger
  than the units held on its date stops the replay with `SaleTooLargeError` (409, naming the
  sale), and nothing is written. The result is written in one `TransactWriteItems`: the
  transaction item, the `HOLDING#` item as a whole `Put` conditioned on `version` (or a
  `Delete` when no trade is left), and the `CASH#` and `MONTH#…#INV` deltas (`cashDelta(tx)`
  and `monthDelta(tx)`, reversed for the old values on a correction or removal). If the
  `version` condition fails, the service replays once more, and a second failure is `409`.
  Deposits and withdrawals touch no holding.
- **Corrections.** `correct` replays with the changed trade, because an edited old trade
  changes the cost of every later sale. The fee on a correction (research R5): an omitted
  `commissionCents` on a `rule` transaction whose amount or gross value changed is derived
  again from the broker's current fees. An omitted one whose amounts did not change, or on a
  `manual` transaction, keeps the stored fee.
- **Removal.** `remove(userId, id, version)` is the same replay without the trade (07-S07).
  Removing a deposit or withdrawal only reverses its cash and month deltas.
- **Negative cash is allowed.** Buys recorded without the deposits that funded them leave
  `CASH#` below zero. Nothing is rejected; the portfolio shows the warning "Cash at Hapi is
  −$52.30. Record the deposits that paid for these buys."
- **Monthly flows.** `monthlyFlows(userId, months)` reads the `MONTH#<yyyy-mm>#INV` rollups
  that every write already keeps (without a realized gain), for the last `months` months ending with the current one
  (`AggregateRepository.getInvestmentMonths`), and returns one `InvestmentMonthRollup` per
  month in date order, with a month that has no item as all zeros. It is read-only and is
  the data of the portfolio's "What I have put in" chart (07-S02a).

### 10b. Prices and valuation

```mermaid
classDiagram
    direction LR
    class ValuationService {
        +value(userId) Valuation
        +liquidation(userId) Liquidation
        +quote(ticker) Quote
    }
    class Valuation {
        +HoldingValue[] holdings
        +BrokerCash[] cash
        +number totalValueCents
        +number totalCostBasisCents
        +number unrealizedGainCents
        +number gainBps
        +string priceTime
        +string[] unpriced
    }
    class HoldingValue {
        +Holding holding
        +Price price
        +number marketValueCents
        +number unrealizedGainCents
        +number gainBps
        +number shareBps
        +string priceTime
        +boolean stale
        +HoldingStep[] trades
    }
    class Liquidation {
        +BrokerExit[] brokers
        +number totalCents
        +string priceTime
        +string[] unpriced
    }
    class BrokerExit {
        +string brokerId
        +HoldingExit[] holdings
        +number cashCents
        +number grossCents
        +number sellFeesCents
        +number proceedsCents
        +number withdrawalFeeCents
        +string withdrawalFeeExplained
        +number netToBankCents
        +boolean negativeCash
    }
    class HoldingExit {
        +string ticker
        +number marketValueCents
        +number sellFeeCents
        +string sellFeeExplained
        +number netCents
        +number unrealizedGainCents
    }
    class PriceClient {
        +prices(tickers) Price[]
        +cached(tickers) Price[]
        +quote(ticker) Quote
        -refresh(ticker) Price
        -toUsd(quote) Price
    }
    class Quote {
        +string symbol
        +string name
        +string instrumentType
        +AssetClass assetClass
        +string currency
        +string price
        +string time
        +boolean stale
        +int staleAgeMinutes
    }
    class MarketPriceProvider {
        <<interface>>
        +quote(symbol) Quote
    }
    class YahooChartPriceProvider {
        -string userAgent
        +quote(symbol) Quote
    }
    class PriceError {
        +string code
        +string provider
        +number httpStatus
    }
    class FeeCalculator
    class AggregateRepository
    class ReferenceRepository
    class HoldingStep
    ValuationService --> AggregateRepository : HOLDING#, CASH#
    ValuationService --> ReferenceRepository : broker fees
    ValuationService --> PriceClient : value uses prices, liquidation uses cached
    ValuationService --> FeeCalculator : sell and withdrawal fees
    ValuationService ..> Valuation : returns
    ValuationService ..> Liquidation : returns
    Valuation *-- HoldingValue
    HoldingValue *-- HoldingStep
    Liquidation *-- BrokerExit
    BrokerExit *-- HoldingExit
    PriceClient --> AggregateRepository : PRICE# cache
    PriceClient --> MarketPriceProvider
    MarketPriceProvider <|.. YahooChartPriceProvider
    MarketPriceProvider ..> PriceError : throws
```

**Tickers.** A ticker is the symbol as Yahoo Finance shows it, upper-cased: `VT`, `VOO`,
`BRK-B`, `VWRA.L`, `SHOP.TO`, `7203.T`, mutual funds such as `VTSAX`, and crypto as
`BTC-USD`. The only rewrite is `/` to `-`, so `BTC/USD` is stored as `BTC-USD`. The ticker
field's hint says "as shown on Yahoo Finance, e.g. VT, BTC-USD, VWRA.L".

**`YahooChartPriceProvider`** is the one `MarketPriceProvider`. It needs no key and covers stocks,
ETFs, mutual funds, crypto, and exchanges outside the US.

- Request: `GET https://query1.finance.yahoo.com/v8/finance/chart/{encodeURIComponent(symbol)}?range=1d&interval=1d`
  with the header **`User-Agent: Mozilla/5.0`**. Without a browser-like `User-Agent` Yahoo
  answers `429`. Timeout 4 seconds.
- Success (`200`): read `chart.result[0].meta`: `regularMarketPrice` (number),
  `regularMarketTime` (Unix seconds), `currency` (e.g. `USD`, `CAD`, `JPY`, `GBp`),
  `instrumentType` (`ETF`, `EQUITY`, `MUTUALFUND`, `CRYPTOCURRENCY`, `CURRENCY`), and
  `longName`, else `shortName`.
- Unknown symbol: `404` with `{"chart":{"result":null,"error":{"code":"Not Found",...}}}` →
  `PriceError` `NOT_FOUND`. A `429`, a `5xx`, a timeout, or a body without
  `regularMarketPrice` → `PriceError` `UNAVAILABLE`.

The interface stays, so another provider could be added without touching `PriceClient`.

**`PriceClient`**

- `prices(tickers)` batch-reads the `PRICE#<ticker>` / `LATEST` items. A price that `isFresh`
  (under 15 minutes old) is used as is. The others are refreshed, at most 4 at a time, except
  that a `NOT_FOUND` ticker is asked again at most once an hour, and a ticker is not asked
  again for 2 minutes after an `UNAVAILABLE` failure.
- **The claim.** Each refresh first claims the item with `claimPriceRefresh`, a conditional
  update of `lastAttemptAt` (`attribute_not_exists(lastAttemptAt) OR lastAttemptAt < now −
  20 s`). A request that loses the claim uses the stored price, so a price is fetched at most
  once per 15 minutes per instrument even when two users open the page together.
- **The budget.** The refreshes of one request share 7 seconds. A ticker not refreshed within
  it keeps its stored price, shown with its age.
- `cached(tickers)` reads the stored prices and never calls the provider. `liquidation` uses
  it instead of `value`, so only the valuation refreshes prices, and the selling estimate
  uses the prices and market times the valuation has just written.
- `toUsd(quote)`: a `USD` quote is stored as is. For another currency, divide by 100 first for
  quotes in minor units (`GBp` → GBP, `ZAc` → ZAR, `ILA` → ILS), then fetch the pair
  `USD{CUR}=X` from the same provider (`USDCAD=X`, `USDJPY=X`) and divide the price by it. The
  pair is cached as its own `PRICE#` item. If the pair cannot be fetched, the price fails with
  `UNSUPPORTED_CURRENCY`.
- `priceMicros = round(price × 10⁶)`. A holding's value is `roundHalfEven(quantityE8 ×
  priceMicros ÷ 10¹²)` cents (hundred-millionths of a unit times millionths of a dollar is
  10¹⁴ per dollar, so `÷ 10¹²` gives cents), computed with **`BigInt`** (half a bitcoin is
  already beyond `2^53` in that product).
- A successful refresh writes `PRICE#<ticker>` with `marketTime` (the quote's
  `regularMarketTime`), `retrievedAt`, and a **DynamoDB TTL of 30 days** (`Aggregates` has
  `timeToLiveAttribute: 'ttl'`). Freshness comes from `retrievedAt`, not from the TTL, so the
  last known price is still there to be shown, marked stale with its age, when a refresh
  fails. A failed refresh updates only `lastError`, `lastAttemptAt`, and `ttl`. A price whose
  `retrievedAt` is more than 30 days old is treated as missing even before DynamoDB deletes
  it (FR-018).
- `quote(ticker)` is the Buy form's lookup (`GET /api/portfolio/quote`). It returns the
  `Quote` with the USD price and `assetClass` (`CRYPTO` when `instrumentType` is
  `CRYPTOCURRENCY`, otherwise `SECURITY`), its `time` (the market time), and `stale` and
  `staleAgeMinutes` when the price it returns is over 15 minutes old: a lookup that lost the
  claim or fell within the 2-minute pause uses the stored price (T092, T094). The provider's
  quote leaves those two out. `NOT_FOUND` becomes `NotFoundError` (404, "No
  instrument VTX on Yahoo Finance") and `UNAVAILABLE` becomes `PriceUnavailableError` (503).
  Neither blocks saving the transaction.
- Logs name the ticker, the provider, the HTTP status, and the error code, never amounts.

**Figures for the portfolio's tiles and charts.** `ValuationService.value` computes them so
the browser does no arithmetic. For each priced holding, `unrealizedGainCents =
marketValueCents − costBasisCents`, `gainBps = round(unrealizedGain × 10000 ÷ costBasis)` (0
when the cost basis is 0), and `shareBps = round(marketValue × 10000 ÷ totalValueCents)`.
Each `HoldingValue` carries `trades`, the `HoldingStep`s of the holding's replay (one per
buy or sale: date, type, units, gross value, fee, cost added or removed, gain realized),
read in the same request with one query of the user's `INV#` items. They are the rows of the
holding's "How this is worked out" disclosure (07-S04) and add up to the stored `HOLDING#`
cost and realized gain.

`totalValueCents` and `totalCostBasisCents` sum the priced holdings only, so the total gain
(`unrealizedGainCents`, `gainBps`) compares like with like; an unpriced holding is in
neither. `cash` is the `CASH#` balance of each broker, shown under the holdings and not part
of the gain. These gains are before selling costs; what selling would cost is the
liquidation below.

**One price time.** A price has two times: when the market last traded it (`Quote.time`,
stored on the `PRICE#` item as `marketTime`) and when the product fetched it (`retrievedAt`). The user is
shown the **market time**, always with its date, in Costa Rica time: "Nov 11, 3:00
PM". `HoldingValue.priceTime` is that time for one holding. `Valuation.priceTime` and
`Liquidation.priceTime` are both the oldest market time among the prices used, so the
holdings table and the selling estimate can never show two different times for the same
price. `retrievedAt` only decides freshness; it is shown only for a stale price, as its age
("from 3 h ago").

**What the portfolio shows when a price is missing.** Each holding shows its price and the
price's time. A stale price shows its age ("price from 3 h ago"). A holding with no price at
all shows the reason from `lastError`: "VTX is not a Yahoo Finance ticker" for `NOT_FOUND`,
"price service unavailable, retrying" for `UNAVAILABLE`, or "prices in KRW are not supported"
for `UNSUPPORTED_CURRENCY`. Its ticker is listed in `unpriced` and it is left out of totals.

**Selling estimate (`liquidation`).** For each broker: every priced holding is sold with that
broker's sell fee for the holding's asset class (`netCents = marketValue − sellFee`), the
broker's cash is added (`proceedsCents = Σ netCents + cashCents`), and the withdrawal fee is
applied once to the proceeds when they are positive (`netToBankCents = proceeds −
withdrawalFee`). `totalCents` is the sum over brokers. Every deduction carries its
explanation, so the page can show how each number was reached. It is a before-tax figure and
never a recommendation. It values the holdings with `cached` prices and never refreshes one.
`grossCents` is `Σ marketValue + cashCents` and `sellFeesCents` is
`Σ sellFeeCents`, so `grossCents = netToBankCents + sellFeesCents + withdrawalFeeCents`: the
three parts of the broker's bar in "If I sold everything today" (section 2d).

---
## 11. Gmail Apps Script

The script runs in the user's own Google account, not in AWS. It is plain Apps Script
(JavaScript) and talks to the product only through the three `/ingest/gmail` routes.

```mermaid
classDiagram
    direction LR
    class GmailIngestScript {
        <<Apps Script>>
        -string apiBase
        +setup() void
        +run() void
        -fetchConfig() IngestConfig
        -findUnprocessed(senders) GmailMessage[]
        -send(message) number
        -markProcessed(message) void
        -heartbeat() void
    }
    class IngestConfig {
        +string[] senders
        +string label
    }
    class PropertiesService {
        <<Google>>
        +getScriptProperties() Properties
    }
    class GmailApp {
        <<Google>>
        +search(query) GmailThread[]
        +getUserLabelByName(name) GmailLabel
    }
    class UrlFetchApp {
        <<Google>>
        +fetch(url, options) HTTPResponse
    }
    class IngestRouter
    GmailIngestScript --> PropertiesService : ingest token
    GmailIngestScript --> GmailApp : search, label
    GmailIngestScript --> UrlFetchApp : HTTPS calls
    GmailIngestScript ..> IngestConfig : from config route
    UrlFetchApp ..> IngestRouter : /ingest/gmail
```

- `setup()` checks the token by calling `GET /ingest/gmail/config`, then creates a 5-minute
  time trigger for `run()`.
- `run()` searches for allowlisted senders without the `financeapp-processed` label, with the
  query `from:(notificacionbac@baccredomatic.cr OR bncontacto@bncr.fi.cr)
  -label:financeapp-processed` built from `IngestConfig.senders`, and sends each message's raw
  MIME (`getRawContent()`) to `POST /ingest/gmail`.
- A message is labelled only after a `2xx` response, so failures (including the `503` for a
  DKIM key that could not be looked up) are retried on the next run. A `401` removes the
  trigger, because the token was revoked.
- `run()` sends every message of each thread the search returns. A later alert in a labelled
  thread is unlabelled, so the thread is found again; its earlier messages are answered
  `duplicate` by their permanent `MSG#` claims (feature 001 T162).
- Every run ends with `POST /ingest/gmail/heartbeat`, which keeps the connection from being
  marked stale during a week with no purchases.
- The token is read from `PropertiesService`, never written in the script source.
