# Sequence Diagrams

These diagrams cover the user stories in [`../../one-pagers/`](../../one-pagers/) that are
in scope for this iteration of the design. They are grouped into one file per module of
the [context model](../context.md), and every participant is a component of the
[architecture diagram](../architecture.md). Stories outside this iteration's scope are
listed at the end and form part of the product backlog.

## Why these diagrams are valuable to the design

- **They turn each story into concrete calls.** Each diagram names the route, the service
  method, and the DynamoDB items it reads or writes, so a code generator has an
  unambiguous order of operations instead of a sentence of intent.
- **They show where the hard rules live.** Idempotency checks, optimistic-lock
  conditions, the single `TransactWriteItems` that keeps rollups and spending slices consistent,
  and the places a failure must stop instead of guessing are all drawn explicitly.
- **They define the class diagram.** Every service, repository, and helper that appears
  as a participant must exist as a class, and every message must exist as a method.
- **They expose shared paths.** Manual entry, Gmail alerts, and CSV statements all end in
  the same save path. Drawing them shows the reuse, so it is built once.
- **They end in a screen, not in a sentence.** Each diagram's last messages name the page
  section and the component that shows the result, and three supporting diagrams (02-S02a,
  04-S01a, 07-S02a) show how several stories share one page.

## Conventions

| Participant | What it is |
|---|---|
| `Browser` | The Next.js UI running in the user's browser. The component names in its messages (`BarList`, `BudgetCard`, `Dialog`, ...) are classes of [class diagram section 2](../class-diagram.md#2-nextjs-layer). Pages and their lists are rendered on the server; the browser runs only the client components (dialogs and their forms, the buttons that open them or send a row's decision, the import wizard) |
| `Next.js server` | The Next.js server Lambda behind CloudFront (Server Actions and Route Handlers) |
| `ApiFn router` | API Gateway (HTTP API) plus the Powertools router inside `ApiFn` |
| `...Service`, `...Pipeline`, `...Calculator` | Classes inside `ApiFn` or `ImportWorkerFn` (same code bundle) |
| `Transactions`, `InvestmentTx`, `Aggregates`, `Reference`, `Ingestion` | The five DynamoDB tables in `FinanceAppData` |
| `S3 raw-ingest` | The private bucket for raw emails and CSV uploads; `raw/<userId>/` is listed and deleted on Disconnect |
| `ImportWorkerFn` | The background Lambda started by the S3 event when a CSV is uploaded |

Rules that apply to every diagram, so they are not repeated in each one:

1. **Authentication.** Every `Browser → Next.js server → ApiFn` request carries the user's
   session cookie. The Next.js server forwards the Cognito ID token as a bearer token, and
   API Gateway's JWT authorizer rejects the request with `401` before `ApiFn` runs if the
   token is missing or expired. The only routes outside Cognito are the `/ingest/gmail*`
   routes, which use the hashed ingest token (see 01-S08).
2. **Partitioning.** Every item a user owns has `PK = USER#<userId>`. `userId` is the
   Cognito `sub` claim, never a value sent by the browser.
3. **The save path.** "`TransactionService.save`" always means: check the account,
   normalize the merchant and apply the user's rule (`Normalizer` → `Categorizer`), match
   duplicates, then one `TransactWriteItems` that writes the transaction with its source
   claims (`ROWFP#` for a statement row), adds to the account's `transactionCount`, adds the
   category and tag rollup deltas, and sets or removes the **uncategorized** index keys.
   Amounts are saved in the currency they happened in; nothing is converted when money is
   received or spent, and rollups are kept **per currency** (one item per month, category
   or tag, and currency). Every write that changes a transaction (save, update, merge,
   delete, filing by a new rule) subtracts its old contribution and adds the new one, netted
   per rollup item. Merges and deletes carry a `version` condition; if it fails the request
   returns `409`. Transactions with `kind = transfer` or `kind = card_payment` are kept out
   of spending, income, and the rollups. Feature 03 adds the spending slice (`SLICE#`) and
   feature 04 the daily and monthly totals to the same write.
4. **Errors.** Services throw typed errors, and one central handler maps them to
   `{code, message}` with an HTTP status. Diagrams show only the error branches that change
   what the user sees. A `503` on `/ingest/gmail` (the bank's DKIM key could not be looked up)
   and any other `5xx` there leave the email for the script to send again.
5. **Logging.** Nothing logs amounts, merchant names, account numbers, or email bodies.
6. **What the user sees.** The last `Web-->>UI` or `UI-->>U` messages of a diagram name the
   page section and the component that shows the result. Text in quotes is an example of
   the content inside that component; it is not the layout, and it is never printed as a
   bare line of text. The layout, the order of the sections, and the exact wording of each
   page are in class diagram section 2d.
7. **States.** Every page render shows a skeleton while it loads, one empty state when
   there is no data, and an error state with "Try again" when a call fails. Every action
   disables its button while it runs and ends in a toast or in errors under the fields.
   Creating or editing anything happens in a dialog. These are drawn only where a diagram
   needs them.

## Keys and indexes used in these diagrams

| Table | Items (SK unless noted) |
|---|---|
| `Transactions` | `TXN#<date>#<id>` (with `sources`, `sourceRefs`, `possibleDuplicateOf`, `declinedDuplicateIds`, `categoryId`, `tagIds`, `categorizedBy`, `merchantKey`, `version`). GSI **review** (`reviewPK`, `reviewSK`; sparse: set only while a transaction is a possible duplicate, `reviewSK = DUPLICATE#<localDate>#<id>`). GSI **uncategorized** (`uncatPK = USER#<id>`, `uncatSK = <localDate>#<id>`; sparse: set only while a transaction has no category and its flow is not `excluded`) |
| `InvestmentTx` | `INV#<date>#<id>`. No index: a holding's trades are read with a consistent query of the user's `INV#` items, filtered to the broker and ticker |
| `Aggregates` | `MONTH#<yyyy-mm>#TOTAL#<currency>` (the month total, from feature 04: `incomeMinor`, `expenseMinor`, `count` of every counted transaction, whatever its category), `MONTH#<yyyy-mm>#UNTAGGED#<currency>` (spending without tags, from feature 04: `expenseMinor`, `count`), `MONTH#<yyyy-mm>#CAT#<id>#<currency>` and `#TAG#<id>#<currency>` (the category and tag rollups, from feature 02), `#INV` (the sums `depositedCents`, `withdrawnCents`, `boughtCents`, `soldCents`, `commissionsCents`, without a realized gain), `SLICE#<localDate>#<currency>#<categoryId or ->#<tagsetKey>` (the spending slices, from feature 03: `spentMinor`, `count`, `categoryId`, `tagIds`), `CURRENCY#<currency>` (from feature 05: `currency`, `count` of the user's transactions in that currency, of every kind), `HOLDING#<broker>#<ticker>`, `CASH#<broker>`. Global: `PK = FX#USD-CRC`, `SK = LATEST` (from feature 05, replacing `PK = FX#USD-CRC#<date>`: the latest BCCR buy rate `rateText` and its `rateDate`, `source`, `checkedOn`, `obtainedAt`, and `failedAt`), `PK = PRICE#<ticker>`, `SK = LATEST` (`marketTime` is shown to the user; fresh for 15 min by `retrievedAt`; DynamoDB TTL 30 days so the last known price survives) |
| `Reference` | `PROFILE` (week start, from feature 03, and the combined currency, from feature 05), `ACCOUNT#` (bank, currency, `iban`, `cardLast4s`, `transactionCount`), `CAT#`, `TAG#`, `RULE#<merchantKey>` (the user's only: optional category, tags, optional kind), `BUDGET#<id>` (`currency`, `limitMinor`), `BROKER#` (fee schedule). Global (`PK = GLOBAL`): `CAT#` (the sixteen categories seeded at deploy); there are no global rules |
| `Ingestion` | `CONN#gmail#<id>`, `MSG#<Message-ID>` (status, reason, rawRef, `receivedAt`, `claimedAt`, `transactionId`; no TTL, so a re-sent email is never recorded twice; a claim still `processing` after 1 minute is taken back, and one is deleted when processing throws, so the resend is processed), `UNPARSED#<receivedAt>#<Message-ID>` (an email not understood; DynamoDB TTL on `ttl`, 30 days), `IMPORT#<id>` (status and `updatedAt`, file name, counts, checksum), `FILE#<sha256>` (latest importId, its status and `updatedAt`; reclaimable when `FAILED` or stuck: `UPLOADING` over 5 minutes, `PROCESSING` over 2 minutes), `ROWFP#<hash>` (written in the same transaction as the row's `TXN`). Lookup: `PK = TOKEN#<sha256>` |

## Index (in scope)

| Story | Title | Diagram |
|---|---|---|
| 01-S02a | Register an account (supports 01-S02, 01-S08) | [01](01-accounts-and-ingestion.md#01-s02a--register-an-account) |
| 01-S02 | Import a statement file | [01](01-accounts-and-ingestion.md#01-s02--import-a-csv-statement) |
| 01-S03 | Add a transaction by hand | [01](01-accounts-and-ingestion.md#01-s03--add-a-transaction-by-hand) |
| 01-S04 | Review possible duplicates | [01](01-accounts-and-ingestion.md#01-s04--review-possible-duplicates) |
| 01-S05 | Record incoming money | [01](01-accounts-and-ingestion.md#01-s05--record-incoming-money) |
| 01-S08 | Authorise a connection (Gmail) | [01](01-accounts-and-ingestion.md#01-s08a--connect-gmail) (3 diagrams, including retrying an email that was not understood) |
| 01-S09 | Be told a connection stopped working | [01](01-accounts-and-ingestion.md#01-s09--detect-a-stale-connection) |
| 01-S10 | Delete a transaction (backlog feature change on 01-S03) | [01](01-accounts-and-ingestion.md#01-s10--delete-a-transaction) |
| 02-S02 | Category and tags on a transaction | [02](02-categorization-and-rules.md#02-s02--set-category-and-tags) |
| 02-S02a | List and create categories and tags (supports 02-S02, 03-S02) | [02](02-categorization-and-rules.md#02-s02a--list-and-create-categories-and-tags) |
| 02-S03 | Automatic categorization | [02](02-categorization-and-rules.md#02-s03--categorize-automatically) |
| 02-S05 | Correction remembered | [02](02-categorization-and-rules.md#02-s05--correct-and-remember) |
| 02-S06 | Find uncategorized transactions | [02](02-categorization-and-rules.md#02-s06--clear-the-review-inbox) |
| 03-S02 | A limit per category or tags | [03](03-budgets-and-limits.md#03-s02--create-a-budget-and-see-all-progress) |
| 03-S10 | Week, month, or year budgets | [03](03-budgets-and-limits.md#03-s10--change-a-budgets-period) (2 diagrams, including the day the week starts) |
| 03-S11 | Proportion used, including over 100% | [03](03-budgets-and-limits.md#03-s11--proportion-used) |
| 03-S15 | Delete a budget | [03](03-budgets-and-limits.md#03-s15--delete-a-budget) |
| 04-S01a | Open the dashboard (supports 04-S01, 04-S03, 04-S06, 03-S11) | [04](04-dashboard-and-insights.md#04-s01a--open-the-dashboard) |
| 04-S01 | Where last month's money went | [04](04-dashboard-and-insights.md#04-s01--where-last-months-money-went) |
| 04-S03 | Breakdown by tag and category | [04](04-dashboard-and-insights.md#04-s03--breakdown-by-tag-and-category) |
| 04-S06 | Income alongside spending | [04](04-dashboard-and-insights.md#04-s06--income-alongside-spending) |
| 05-S01 | Original currency always shown | [05](05-multi-currency-and-roles.md#05-s01--show-the-original-currency) |
| 05-S02 | The rate behind a combined estimate | [05](05-multi-currency-and-roles.md#05-s02--the-rate-behind-a-combined-estimate) |
| 05-S06 | Import keeps its currency | [05](05-multi-currency-and-roles.md#05-s06--import-a-statement-in-its-own-currency) |
| 06-S02 | See and withdraw access (count and delete held emails) | [06](06-security-and-data-control.md#06-s02--see-and-withdraw-access) |
| 07-S01 | Record a holding | [07](07-investments-and-net-worth.md#07-s01--record-a-holding) |
| 07-S02 | Value holdings at market prices | [07](07-investments-and-net-worth.md#07-s02--value-holdings-at-current-prices) |
| 07-S02a | Open the portfolio overview (supports 07-S02, 07-S04, 07-S05) | [07](07-investments-and-net-worth.md#07-s02a--open-the-portfolio-overview) |
| 07-S03 | Describe broker fees | [07](07-investments-and-net-worth.md#07-s03--describe-a-brokers-fees) |
| 07-S04 | Record a contribution with fees | [07](07-investments-and-net-worth.md#07-s04--record-a-contribution-with-commissions) |
| 07-S05 | What I would receive if I sold today | [07](07-investments-and-net-worth.md#07-s05--value-if-sold-today) |
| 07-S07 | Remove an investment transaction (backlog feature change on 07-S01) | [07](07-investments-and-net-worth.md#07-s07--remove-an-investment-transaction) |

## Not covered in this iteration (backlog)

These stories describe capabilities the current design does not include. They have no
sequence diagram and are carried into the product backlog.

| Story | Title | What the design lacks |
|---|---|---|
| 01-S01 | Connect an account | Split story; replaced by 01-S07 to 01-S09 |
| 01-S06 | All accounts and balances | Accounts are registered (01-S02a), but their balances are not tracked |
| 01-S07 | Which institutions can be connected | No institution capability list |
| 02-S01 | Prompt at the time of the charge | No push notifications or in-app prompts |
| 02-S04 | Create and order rules | Rules are only created from corrections; no rule editor, ordering, or amount ranges |
| 02-S07 | See and undo silent filing | No view of rule-filed transactions |
| 03-S01 | Threshold warning | No budget alerts |
| 03-S03 | Safe to spend | No commitments or available-balance model |
| 03-S04 | Runway | Depends on account balances |
| 03-S05 | Share a household budget | Split story; replaced by 03-S07 to 03-S09 |
| 03-S06 | Confirm commitments | No commitments model |
| 03-S07 | Invite a partner | No shared budgets |
| 03-S08 | Who paid in a shared budget | No shared budgets |
| 03-S09 | End sharing | No shared budgets |
| 03-S12 | Year-end saving | Not designed |
| 04-S02 | Compare against prior periods | Not designed |
| 04-S04 | Drill through to transactions | Not designed |
| 04-S05 | Household split by person | No shared budgets |
| 05-S03 | Pair and confirm a transfer | Transfers are a transaction kind; no pairing |
| 05-S04 | Account roles | Not designed |
| 05-S05 | Conversion cost | Depends on transfer pairing |
| 06-S01 | No prompts to connect | Not designed |
| 06-S03 | Device lock | Not designed |
| 06-S04 | Export all data | Not designed |
| 06-S05 | Delete all data | Not designed |
| 06-S06 | Recover the account | Not designed beyond Cognito defaults |
| 07-S06 | Net worth | Depends on account balances |

## Where the design differs from the one-pagers

- A transaction has **one category and any number of tags**. Where a one-pager says
  "spending group", read "tag". Budgets are set per category and/or tags.
- Every amount stays in **the currency it happened in**, and totals are kept per currency.
  Totals and budgets are kept per currency, each in its own currency's minor units and never
  converted. A budget has one currency and counts only spending in it.
  A conversion is recorded only when money actually changes currency (an exchange, or a
  transfer between accounts in different currencies), at the rate applied. A figure that
  must combine currencies, such as net worth, is converted at the latest BCCR rate, labeled
  as an estimate, and not stored.
- A transaction that arrives from both Gmail and a CSV statement is **merged
  automatically**. Only near matches are flagged for the user to review.
- Parsing uses **bank templates only**, for two banks: **BAC Credomatic and Banco Nacional**
  (one statement export and one card alert email each). Their exact formats, with redacted
  samples and expected results, are in [Bank Formats](../bank-formats.md). There is no LLM
  fallback and no user column mapping.
- Statement rows that move money between the user's own accounts are imported as
  `transfer` and stay out of spending: a BAC `TEF A : <number>` whose number appears in the
  IBAN of an account the user registered, or a SINPE received from the statement's own holder.
  Transfers and SINPE payments to other people still count.
- The only "connection" is the **Gmail script**. Bank connection APIs are out of scope.
- Each broker has a **fee schedule**: deposit, withdrawal, and buy and sell fees per asset
  class (stocks and ETFs, or crypto), each a flat amount plus a percentage. It pre-fills the
  commission of every investment transaction (deposits can be grossed up from the amount
  that arrived), the user can override it, and it prices the "if I sold today" estimate
  including the withdrawal fee.
- Market prices come from the **Yahoo Finance chart API** (no key). Quotes in other currencies are converted with Yahoo's exchange rate.
- **Screens are part of the design.** The one-pagers state figures; the design also fixes
  how each page presents them: which is a headline number, which is a chart and of what
  kind, what an empty page says, and the wording. The dashboard opens on the current month
  (or the latest one with data), so "last month" in 04-S01 is one step back.
- **Categories, tags, and settings are managed on a Settings page.** A fixed list of
  sixteen categories is seeded for everyone, users add their own categories and tags, and
  the week-start day is a setting. Renaming, archiving, and ordering stay in the backlog.
