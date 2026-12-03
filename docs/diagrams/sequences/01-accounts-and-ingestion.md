# 01 Accounts and Transaction Ingestion — Sequence Diagrams

Module 01 of the [context model](../context.md). These diagrams cover every way a
transaction enters the system: manual entry, CSV statements, and bank alert emails from
the Gmail script. All three end in the same `TransactionService` save path (see the
[conventions](README.md#conventions)), so the account counter, the duplicate checks, the
source claims, categorization, and the category and tag totals never need a separate code
path per source.

Amounts are saved in the currency they happened in and are never converted when they are
received or spent (feature 001, research R1), so none of these diagrams calls `FxService`.
Feature 002 adds categorization to the save path: `Normalizer` → `Categorizer` with the
user's own rules (see [02-S03](02-categorization-and-rules.md#02-s03--categorize-automatically)),
and the category and tag rollup deltas, per currency, in the same write. Feature 03 adds
the transaction's spending slice (`SLICE#<localDate>#<currency>#<categoryId or ->#<tagsetKey>`,
`spentMinor` and `count`) to that same write: an expense adds, a refund subtracts, and
income and excluded transactions write none. No budget is loaded or read when a
transaction is saved. Feature 04 adds the month total (`MONTH#<yyyy-mm>#TOTAL#<currency>`:
`incomeMinor`, `expenseMinor`, and `count` of every counted transaction, whatever its
category) and, for spending without tags, the month untagged item
(`MONTH#<yyyy-mm>#UNTAGGED#<currency>`: `expenseMinor`, `count`) to the same write, netted
per key with the other deltas. No daily total is kept.

Two banks are supported, **BAC Credomatic** and **Banco Nacional**. The exact layout of their
statement files and alert emails, the rules that read them, and the result expected from
each redacted sample are in [Bank Formats](../bank-formats.md). The diagrams below name
those rules but do not repeat them.

---

### 01-S02a — Register an account

**Story (supporting 01-S02 and 01-S08):** As Ezequiel, I want to register each of my bank
accounts with its bank, currency, number, and cards so that statements import into the right
account and card alerts find their account.

An account is needed before anything can be imported. Its IBAN lets a statement row such as
`TEF A : 123456781` be recognized as a transfer to one of the user's own accounts (the local
number appears inside the IBAN), and its
cards route alert emails, which name a card and never an account.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant AS as AccountService
    participant Ref as Reference

    U->>UI: Accounts, "Add an account" (AccountButton opens AccountDialog): "BAC colones",<br/>BAC, CRC, IBAN CR00010200000123456781, card 1111
    UI->>Web: createAccount(input)
    Web->>API: POST /api/accounts
    API->>API: Validate body (Zod): bank BAC or BN, currency CRC or USD,<br/>IBAN CR plus 20 digits, cards of 4 digits
    API->>AS: create(userId, input)
    AS->>Ref: Query ACCOUNT# (the user's accounts)
    alt A card already belongs to another account
        AS-->>UI: 400 card 1111 is already on "BAC dólares"
        UI-->>U: Error under the cards field, the dialog stays open
    else Valid
        AS->>Ref: Put ACCOUNT#id (version 1, transactionCount 0)
        AS-->>UI: 201 account
        UI-->>U: Dialog closes, toast "Account added", the account is in the Accounts<br/>table and in the import account picker
    end
```

Editing an account (`PATCH /api/accounts/id`, with its version) follows the same checks, for
example to add a new card's last four digits. A change of bank or currency is refused while
the account's `transactionCount` is above 0.

---

### 01-S02 — Import a CSV statement

**Story:** As Patricia, I want to import a statement file I downloaded from my bank so that
I can use the product without giving it access to my account.

The browser uploads the file straight to S3 with a presigned POST, so the file never passes
through a Lambda. The bucket's CORS rule allows `POST` from the app's CloudFront domain and
from `http://localhost:3000`, and its event notification (prefix `imports/`, suffix `.csv`)
starts `ImportWorkerFn`, which runs the same `IngestPipeline` that emails use. The file is
matched to a bank template, checked against the chosen account, and then each row is saved
independently: a bad row is reported with its line number and reason while the rest import.
An import that cannot finish never stays waiting: a failed upload is reported by the wizard,
a worker error ends the import `FAILED`, and a job left `UPLOADING` or `PROCESSING` past its
time limit is reported `FAILED` and its file can be imported again.

```mermaid
sequenceDiagram
    autonumber
    actor U as Patricia
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant Imp as ImportService
    participant Ing as Ingestion
    participant S3 as S3 raw-ingest
    participant W as ImportWorkerFn
    participant P as IngestPipeline
    participant T as TemplateRegistry
    participant Ref as Reference
    participant DM as DuplicateMatcher
    participant TS as TransactionService

    U->>UI: Import a statement (ImportWizard): step 1 account "BAC dólares",<br/>step 2 the downloaded CSV
    UI->>UI: SHA-256 of the file (crypto.subtle), refuse empty or over 1 MiB
    UI->>Web: startImport(accountId, fileName, sha256, size)
    Web->>API: POST /api/imports
    API->>Imp: createImport(userId, accountId, sha256, size, fileName)
    Imp->>Ref: Get ACCOUNT#id (must exist)
    Imp->>Ing: Put FILE#sha256 (importId, UPLOADING, updatedAt) if it does not exist,<br/>its status is FAILED, or it is stuck (UPLOADING over 5 min, PROCESSING over 2 min)
    alt File already imported or being imported
        Ing-->>Imp: ConditionalCheckFailed
        Imp-->>UI: 409 already imported, with that import's id
        UI-->>U: "This file was already imported", link to that import's result
    else New file, or a retry of a failed or stuck one
        Imp->>Ing: Put IMPORT#id (UPLOADING, accountId, fileName, updatedAt)
        Imp->>S3: Presigned POST imports/userId/id.csv (1 byte to 1 MiB, 5 min)
        Imp-->>UI: importId + upload form
        UI->>S3: POST the file with the form fields
        alt The upload fails
            UI->>Web: reportUploadFailed(importId)
            Web->>API: POST /api/imports/id/upload-failed
            API->>Imp: markUploadFailed(userId, id)
            Imp->>Ing: Update IMPORT#id (FAILED, reason) and FILE#sha256 (FAILED),<br/>or 409 if the job is no longer UPLOADING
            UI-->>U: "The file could not be uploaded. Try again.",<br/>and the same file can be chosen again at once
        else Uploaded
            S3-)W: ObjectCreated event
            W->>W: URL-decode the key into userId and importId
            W->>P: processCsv(userId, importId)
            P->>Ing: Update IMPORT#id and FILE#sha256 (PROCESSING, updatedAt)
            Note over P: From here, an error at any step sets IMPORT#id and FILE#sha256<br/>to FAILED with "The import stopped before it finished."
            P->>Ref: Get ACCOUNT#id and query every ACCOUNT# (the user's IBANs)
            P->>Ref: Query begins_with RULE# (the user's rules, once per import)
            P->>S3: Get the object's bytes
            P->>P: Decode as UTF-8, else Windows-1252, then split lines
            P->>T: detect(lines)
            P->>P: checkFile(template, account, preamble)
            alt Not a BAC or BN statement, other bank, other currency, or unexpected columns
                P->>Ing: Update IMPORT#id (FAILED, reason) and FILE#sha256 (FAILED)
            else File accepted
                P->>P: parseRow, validate (Zod), and resolve the kind of every row<br/>(an invalid row becomes a row error with its line number and reason)
                P->>P: Normalizer.normalize and Categorizer.categorize(ruleSet, merchantKey)<br/>for every valid row (a rule's kind replaces the resolved kind)
                P->>DM: Load the account's transactions from the first date minus 3 days<br/>to the last date plus 3 days (findNear, one paginated query)
                loop Each valid row, 16 at a time
                    P->>DM: Match in memory (exact, near, or none),<br/>each existing transaction to at most one row
                    Note right of P: New rows that add to a rollup are grouped by the rollup<br/>items they touch and saved several per write with saveBatch<br/>of at most 100 items. No two writes in flight share a<br/>rollup item. A batch refused by a row claim is saved<br/>again row by row. See 002 research R8
                    P->>TS: save or merge(row, extra item ROWFP#hash)
                    Note right of TS: One TransactWriteItems: TXN (uncatPK and uncatSK<br/>while it waits for a category), the category and tag<br/>rollup deltas, the TOTAL and UNTAGGED month deltas,<br/>and the SLICE# ADD in Aggregates (no budgets read),<br/>and the row claim
                    alt Row claim already exists
                        TS-->>P: AlreadyClaimedError, counted as already imported
                    else Saved, or merged with an email
                        TS-->>P: transaction
                    end
                end
                P->>Ref: ADD the saved rows to ACCOUNT#id transactionCount (one update)
                P->>P: Compare the out and in totals of the rows, including those already imported,<br/>with the totals printed in the file (for BAC, also the debit and credit counts)
                P->>Ing: Update IMPORT#id (DONE, counts, row errors, checksum)<br/>and FILE#sha256 (DONE)
            end
            loop Every 2 s until DONE or FAILED
                UI->>Web: getImport(id)
                Web->>API: GET /api/imports/id
                API->>Imp: getImport(userId, id)
                Imp->>Ing: Get IMPORT#id
                Imp->>Imp: A job UPLOADING over 5 min or PROCESSING over 2 min<br/>since its updatedAt is reported FAILED
                API-->>UI: Status, counts, failure reason
            end
            UI-->>U: ImportWizard step 3: four StatTiles (imported, between your accounts,<br/>merged, already imported), a StatusBadge for whether the totals match,<br/>and a table of each unreadable row, or the failure reason
        end
    end
```

Re-running an import is safe: a row is claimed by its fingerprint in the same write that
saves its transaction, so rows that were saved are skipped and rows that were not saved
(for example because the worker stopped) import on the next try. The file's claim does not
block that re-run: it is `FAILED`, or it is taken back once it has been `UPLOADING` for more
than 5 minutes (the upload link has expired) or `PROCESSING` for more than 2 (the worker stops
at 60 s). `/import?id=` shows the result of a past import (`ResultView`), which is where the
"already imported" link leads. Importing the BAC sample
into "BAC dólares" gives 65 rows, of which 58 are transfers between the holder's own
accounts, and totals that match the bank's (see
[Bank Formats](../bank-formats.md#5-import-checks-and-expected-results)). The transfers are
counted in no total and never wait in "To categorize". Two rows of the same month and
category write the same rollup item, so a write that DynamoDB cancels with
`TransactionConflict` is retried up to 5 times.

---

### 01-S03 — Add a transaction by hand

**Story:** As Daniela, I want to add a transaction by hand in a few seconds so that I can
record a cash payment before I forget it.

```mermaid
sequenceDiagram
    autonumber
    actor U as Daniela
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant TS as TransactionService
    participant N as Normalizer
    participant Cat as Categorizer
    participant DM as DuplicateMatcher
    participant Ref as Reference
    participant Tx as Transactions

    U->>UI: "Add transaction" in the app shell, from any page (QuickAddTransaction dialog):<br/>amount (date defaults to today, currency to the account's), category<br/>"Choose automatically", tags under "More options"
    UI->>Web: createTransaction(input)
    Web->>API: POST /api/transactions
    API->>API: Validate body (Zod): categoryId and up to 20 tagIds optional
    API->>TS: create(userId, input)
    TS->>Ref: Get ACCOUNT#accountId (must exist), and the CAT# and TAG# items chosen
    TS->>N: normalize(merchant or description)
    N-->>TS: merchantKey
    alt Category chosen in the form
        TS->>TS: Keep it and the tags chosen, categorizedBy user
    else Choose automatically
        TS->>Ref: Get RULE#merchantKey
        TS->>Cat: categorize(ruleSet, merchantKey)
        Cat-->>TS: The rule's category and tags (never its kind), or no category
    end
    TS->>DM: findMatch(candidate from manual)
    Note right of DM: A manual entry is never merged automatically,<br/>a near match is only flagged (01-S04)
    DM-->>TS: near or none
    TS->>Tx: TransactWriteItems
    Note right of Tx: Put TXN (purchase, sources manual, version 1, uncatPK<br/>and uncatSK when it has no category), ADD 1 to ACCOUNT#<br/>transactionCount in Reference, ADD the category and tag<br/>rollup deltas, the TOTAL and UNTAGGED month deltas,<br/>and the SLICE# ADD in Aggregates (no budgets read)
    alt The service cannot be reached or the write fails
        TS-->>UI: Error, nothing saved
        UI-->>U: The dialog stays open with its values and says she can try again
    else Saved
        TS-->>UI: 201 transaction
        UI-->>U: Dialog closes on the page she was on, toast "Transaction saved"
    end
```

---

### 01-S04 — Review possible duplicates

**Story:** As Ezequiel, I want to be shown transactions that look like duplicates of each
other so that I can keep one record per purchase when the same charge arrives by two
routes.

Exact matches between an email and a statement row (same account, currency, amount, and
date) are merged by the pipeline (01-S02, 01-S08b). Near matches (same account, currency,
and amount, dates up to 3 days apart, from routes that share no source, and not declined
before) are saved with `possibleDuplicateOf` and wait in the review inbox for Ezequiel to
decide.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant RS as ReviewService
    participant TS as TransactionService
    participant Tx as Transactions

    U->>UI: Open Review, tab "Possible duplicates"
    UI->>Web: listReview()
    Web->>API: GET /api/review
    API->>RS: list(userId)
    RS->>Tx: Query review GSI (reviewPK = USER#id, reviewSK begins_with DUPLICATE#)
    RS-->>UI: Pairs with amount, currency, date, account, sources, versions
    Note over UI: DuplicatePairs, rendered on the server, shows each pair side by side<br/>with its account, and PairActions holds the keep choice and the buttons
    alt Merge
        U->>UI: Chooses which transaction to keep (A), then "Same purchase, merge them"
        UI->>Web: mergeDuplicate(keepId, dropId, keepVersion, dropVersion)
        Web->>API: POST /api/review/duplicates/merge
        API->>TS: merge(userId, keepId, dropId, versions)
        TS->>Tx: Get both
        TS->>TS: A keeps its id and date. Union of sources, the richer value of each field,<br/>values set by hand kept (research R3). Category, tags, and type:<br/>the side that set them by hand, else the side with a category (002, R7)
        TS->>Tx: TransactWriteItems
        Note right of Tx: Update A (version check, uncatPK and uncatSK set or removed),<br/>delete B (version check), subtract 1 from B's ACCOUNT#<br/>transactionCount, subtract both sides' category and tag<br/>rollups, TOTAL and UNTAGGED month items, and SLICE# items<br/>and add the merged ones (netted per key, no budgets read)
        TS-->>UI: 200 merged
    else Not duplicates
        U->>UI: "Different purchases, keep both"
        UI->>Web: dismissDuplicate(id, version)
        Web->>API: POST /api/review/duplicates/dismiss
        API->>RS: dismiss(userId, id, version)
        RS->>Tx: TransactWriteItems
        Note right of Tx: Both: remove possibleDuplicateOf and the review keys,<br/>add the other's id to declinedDuplicateIds
        RS-->>UI: 204
    end
    UI-->>U: The pair leaves the list and the tab's count goes down by one
```

A declined pair is never proposed again: `DuplicateMatcher` skips any pair whose ids are in
each other's `declinedDuplicateIds`.

---

### 01-S05 — Record incoming money

**Story:** As Andrés, I want to record a payment that has arrived from a client so that I
can have money coming in counted as well as money going out.

Income uses the same save path with `kind = income`, in the currency the money arrived in,
and is categorized as in 01-S03. The transaction list counts it as money in, never as
spending, and the category and tag rollups and the month total (feature 04) add it to
`incomeMinor`.

```mermaid
sequenceDiagram
    autonumber
    actor U as Andrés
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant TS as TransactionService
    participant Cat as Categorizer
    participant Tx as Transactions

    U->>UI: "Add transaction" (QuickAddTransaction dialog): "Money in", account, amount,<br/>currency, date received, category "Choose automatically" or a category
    UI->>Web: createTransaction(direction in, ...)
    Web->>API: POST /api/transactions
    API->>TS: create(userId, input)
    TS->>Cat: categorize(ruleSet, merchantKey), unless a category was chosen (as in 01-S03)
    Cat-->>TS: The rule's category and tags, or no category
    TS->>Tx: TransactWriteItems
    Note right of Tx: Put TXN (kind income, the currency as entered,<br/>the date as entered, uncatPK and uncatSK when it has<br/>no category), ADD 1 to ACCOUNT# transactionCount,<br/>ADD incomeMinor to the category and tag rollups<br/>and to the TOTAL month item (income writes no<br/>UNTAGGED or SLICE# item)
    Tx-->>TS: OK
    TS-->>UI: 201 transaction (in its own currency)
    UI-->>U: Toast "Transaction saved", the row is listed as money in
```

---

### 01-S08a — Connect Gmail

**Story:** As Ezequiel, I want to authorise a connection to an institution that supports
one so that I can have its transactions arrive without my typing them.

The connection is the Gmail Apps Script. The product never sees a Gmail or bank password.
It issues a random ingest token, stores only its hash, and the token can be revoked at any
time (06-S02). A user has one connection at a time: connecting again replaces the current
one, whose key stops working at once.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant CS as ConnectionService
    participant Ing as Ingestion
    participant GS as Gmail Apps Script

    U->>UI: Connect Gmail
    UI->>Web: connectGmail()
    Web->>API: POST /api/connections/gmail
    API->>CS: createGmail(userId)
    CS->>Ing: Query CONN#gmail# (the user's connections)
    CS->>CS: Generate 32-byte random token, hash = SHA-256(token)
    CS->>Ing: TransactWriteItems
    Note right of Ing: For a connection that is not revoked: delete its TOKEN#,<br/>set it revoked. Put CONN#gmail#id (pending, tokenPrefix),<br/>put TOKEN#hash (userId, connId)
    CS-->>UI: Token (shown once) and script
    UI-->>U: GmailActions: "This key is shown only once", CopyField with the key,<br/>three numbered steps, CopyField with the script
    U->>GS: Paste script, store token in PropertiesService, run setup()
    GS->>API: GET /ingest/gmail/config (Bearer token)
    API->>CS: authenticate(token)
    CS->>Ing: Get TOKEN#SHA-256(token)
    alt Unknown or revoked token
        CS-->>GS: 401
        GS-->>U: Setup failed, CSV import and manual entry still work
    else Valid
        CS->>Ing: Update CONN#gmail#id (active, lastSeenAt)
        CS-->>GS: Bank sender allowlist
        GS->>GS: Create 5-minute time trigger
        GS-->>U: Connected
    end
```

### 01-S08b — Gmail delivers a bank alert

Every 5 minutes the script sends new BAC and BN alert emails. An email is labelled as
processed only after a `2xx`, so a failed call is retried on the next run. The template
decides which DKIM domain must have signed the email, and the card's last four digits decide
the account. A failure that may be temporary never loses an alert: a DKIM key that cannot be
looked up is a `503`, and any error releases the email's `MSG#` claim before the `5xx`, so the
resend is processed instead of being answered `duplicate`.

```mermaid
sequenceDiagram
    autonumber
    participant GS as Gmail Apps Script
    participant API as ApiFn router
    participant CS as ConnectionService
    participant S3 as S3 raw-ingest
    participant P as IngestPipeline
    participant Ing as Ingestion
    participant T as TemplateRegistry
    participant DK as DkimVerifier
    participant EP as EmailTemplateParser
    participant Ref as Reference
    participant DM as DuplicateMatcher
    participant TS as TransactionService

    GS->>GS: Search from:(BAC and BN alert senders) -label:financeapp-processed
    loop Each message of each thread found
        GS->>API: POST /ingest/gmail (Bearer token, raw MIME)
        API->>CS: authenticate(token)
        CS->>Ing: Get TOKEN#hash, update lastSeenAt
        API->>S3: Put raw/userId/messageId.eml (expires after 30 days)
        API->>P: processEmail(userId, messageId, rawRef)
        P->>Ing: Put MSG#messageId (processing, claimedAt, no TTL) if it does not exist,<br/>or it is still processing with claimedAt over 1 minute old
        alt Already processed, even if its transaction was deleted
            P-->>GS: 200 duplicate
        else New
            P->>T: match(sender, subject)
            alt Sender not on the allowlist
                P->>Ing: Update MSG# (rejected)
                P-->>GS: 200 rejected
            else Allowed sender but no template for the subject
                P->>Ing: Update MSG# (unparsed, NO_TEMPLATE), put UNPARSED# entry
                P-->>GS: 200 unparsed
            else bac-notificacion or bn-voucher-digital
                P->>DK: verify(raw MIME, template.dkimDomain)
                alt The bank's key could not be looked up (DNS failure or DKIM temperror)
                    DK-->>P: ServiceUnavailableError
                    P->>Ing: Delete MSG# (release the claim)
                    P-->>GS: 503 UNAVAILABLE, nothing recorded
                else No valid signature from that domain
                    P->>Ing: Update MSG# (rejected)
                    P-->>GS: 200 rejected
                else Verified
                    P->>EP: parse(mime, template)
                    Note right of EP: HTML to one line of text, then the<br/>field patterns in bank-formats.md section 6
                    P->>Ref: findAccountByCard(userId, cardLast4)
                    alt Field missing, unknown type, or card on no account
                        P->>Ing: Update MSG# (unparsed, reason), put UNPARSED#receivedAt#messageId<br/>(TTL 30 days), shown in the review inbox
                        P-->>GS: 200 unparsed
                    else Parsed and routed
                        P->>Ref: Get RULE#merchantKey (merchantKey = Normalizer.normalize(merchant))
                        P->>P: Categorizer.categorize(ruleSet, merchantKey): the rule's category,<br/>tags, and kind (replacing the template's), or no category
                        P->>DM: findMatch(account, currency, amount, dates within 3 days)
                        alt Exact match from a statement
                            P->>TS: merge(existing, email fields), the alert's merchant<br/>unless the row's was set by hand
                        else Near match
                            P->>TS: save(flagged possibleDuplicateOf)
                        else No match
                            P->>TS: save(transaction)
                        end
                        Note right of TS: Same write as 01-S02: TXN with uncatPK and uncatSK<br/>while it waits, and the category and tag rollup deltas,<br/>the TOTAL and UNTAGGED month deltas,<br/>plus the SLICE# ADD (no budgets read)
                        P->>Ing: Update MSG# (imported, transactionId saved or merged into)
                        P-->>GS: 200 imported, transactionId
                    end
                end
            end
        end
        GS->>GS: After a 2xx, add label financeapp-processed
    end
    GS->>API: POST /ingest/gmail/heartbeat
    Note over GS,API: A 5xx response leaves the email unlabelled, so it is sent again<br/>on the next run. An error after the claim deletes MSG# before the 5xx,<br/>so that resend is not a duplicate
```

The BAC sample becomes a ₡2,000.00 `purchase` at `FM ESC AVENIDA ESCAZU` on the account
holding card 1111; the BN sample becomes a ₡113.00 `purchase` at `TRANSPORTES JACO CENTRAL
CR` on the account holding card 2222.

### 01-S08c — Retry an email that was not understood

**Story (supporting 01-S08):** As Ezequiel, I want to retry an alert the product could not
read once I have fixed the cause so that I don't have to type that purchase by hand.

The usual cause is a card that is not on any account yet. The raw email is still stored in
S3 for 30 days, so after the card is added (01-S02a) the same email is processed again.
After 30 days the email is gone and the purchase is entered by hand or imported from a
statement.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant RS as ReviewService
    participant Ing as Ingestion
    participant P as IngestPipeline

    U->>UI: Review, tab "Emails not understood", shows<br/>"Card ending 1111 isn't linked to an account"
    U->>UI: Add card 1111 to "BAC colones" (01-S02a), then "Try again"
    UI->>Web: retryMessage(messageId)
    Web->>API: POST /api/review/messages/messageId/retry
    API->>RS: retry(userId, messageId)
    RS->>Ing: Get MSG#messageId
    alt No such email
        RS-->>UI: 404
    else Status is not unparsed (and not a retry left processing over 1 min)
        RS-->>UI: 409 nothing to retry
    else Received more than 30 days ago
        RS->>Ing: Delete UNPARSED# entry
        RS-->>UI: 410 the email is no longer stored
        UI-->>U: "Add the purchase by hand or import its statement."
    else Unparsed
        RS->>Ing: Update MSG# (processing, keeping its reason, claimedAt)
        RS->>P: processEmail(userId, messageId, rawRef, receivedAt, retry)
        Note right of P: Same steps as 01-S08b after the MSG# claim,<br/>reading the email already stored in S3.<br/>A throw does not release the claim (the retry owns it)
        alt Processing throws (for example DKIM 503)
            RS->>Ing: Update MSG# (unparsed, same reason)
            RS-->>UI: The error (503 or 500)
            UI-->>U: The error, and the email stays listed to try again
        else Imported or rejected
            P-->>RS: imported or rejected
            RS->>Ing: Delete UNPARSED# entry
            RS-->>UI: 200 result
            UI-->>U: The row leaves the inbox
        else Unparsed with a new reason
            P-->>RS: unparsed (MSG# and the same UNPARSED# entry rewritten)
            RS-->>UI: 200 result
            UI-->>U: The row shows its new reason
        end
    end
```

---

### 01-S09 — Detect a stale connection

**Story:** As Ezequiel, I want to be told when a connection has stopped working so that I
can notice before I rely on figures that quietly stopped updating.

Staleness is computed when the app opens, from the heartbeat the script sends on every run,
so a week without purchases does not look like a broken connection.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant CS as ConnectionService
    participant Ing as Ingestion

    U->>UI: Open any page (AppShell)
    UI->>Web: listConnections()
    Web->>API: GET /api/connections
    API->>CS: list(userId)
    CS->>Ing: Query CONN#
    CS->>CS: stale = status active and now - lastSeenAt > 24 h
    CS-->>UI: Connections with status, lastSeenAt, and stale
    alt Gmail connection is stale
        UI-->>U: Banner in the AppShell, on every page:<br/>"Bank emails stopped arriving on Oct 29." with a Reconnect link
        U->>UI: Reconnect, then "Replace the key" in its confirmation
        UI->>Web: rotateGmail(id)
        Web->>API: POST /api/connections/gmail/id/rotate
        API->>CS: rotate(userId, connId)
        CS->>Ing: TransactWriteItems
        Note right of Ing: Delete old TOKEN#hash, put new TOKEN#hash,<br/>set CONN# pending
        CS-->>UI: New token, continue as in 01-S08a
    end
```

---

### 01-S10 — Delete a transaction

**Story (backlog feature change on 01-S03):** As Daniela, I want to delete a transaction I
entered by mistake so that I can keep a typo out of my totals and budgets.

The transaction opens in `TransactionDialog`, which feature 002 made from 001's read-only
`TransactionDetailDialog` and which keeps its Delete.
The claims that stopped its email or statement row from being recorded twice (`MSG#`,
`ROWFP#`) are kept, so the same email or row does not bring it back.

```mermaid
sequenceDiagram
    autonumber
    actor U as Daniela
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant TS as TransactionService
    participant Tx as Transactions
    participant RP as RollupPlanner
    participant Ref as Reference

    U->>UI: Transactions, open a row (TransactionRow opens TransactionDialog), Delete
    UI-->>U: ConfirmDialog names the amount, the merchant or description, and the date
    U->>UI: Confirm "Delete"
    UI->>Web: deleteTransaction(id, version)
    Web->>API: DELETE /api/transactions/id?version=n
    API->>TS: delete(userId, id, version)
    TS->>Tx: Get TXN, and query the review GSI for every transaction<br/>whose possibleDuplicateOf is this id
    TS->>RP: plan(transaction, nothing)
    RP-->>TS: Negative category and tag deltas
    TS->>Tx: TransactWriteItems
    Note right of Tx: Delete TXN (version check, its uncatPK goes with it),<br/>clear possibleDuplicateOf and the review keys on each of them,<br/>subtract 1 from ACCOUNT# transactionCount in Reference,<br/>ADD the negative rollup deltas (category, tag,<br/>TOTAL, and UNTAGGED) and subtract the<br/>SLICE# item in Aggregates (no budgets read)
    alt Version changed since it was opened
        TS-->>UI: 409 "This transaction changed since you opened it. Reload and try again."
        UI-->>U: Toast with the message, nothing deleted
    else Deleted
        TS-->>UI: 204
        UI-->>U: The dialog closes, the row leaves the list without a reload,<br/>toast "Transaction deleted"
    end
```
