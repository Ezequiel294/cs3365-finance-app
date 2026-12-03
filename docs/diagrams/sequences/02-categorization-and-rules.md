# 02 Categorization and Rules — Sequence Diagrams

Module 02 of the [context model](../context.md). A transaction has one category and any
number of tags, drawn from the same `CAT#` and `TAG#` items that budgets use (the seeded
global categories under `PK = GLOBAL`, and the user's own categories and tags under
`PK = USER#id`; see [02-S02a](#02-s02a--list-and-create-categories-and-tags)). Categorization uses the
user's own rules, keyed by normalized merchant, `RULE#<merchantKey>`. The product ships no
rules, so there is no global rule to fall back on (feature 002, research R3). Anything no
rule settles waits in the review inbox, unless it is a transfer or a card payment, and
correcting it can save a rule so the same merchant files itself next time.

Every category, tag, or type change goes through `TransactionService.update`, which moves
the amount between the old and new category and tag rollups, in the transaction's own
currency, in one `TransactWriteItems` (see the [conventions](README.md#conventions)).
The same write also moves the transaction's spending slice (`SLICE#<localDate>#<currency>#<categoryId or ->#<tagsetKey>`):
the old slice is subtracted and the new one added. Feature 04's month items move with it:
the `MONTH#<yyyy-mm>#TOTAL#<currency>` item changes only when the type, amount, date, or
currency changes (a category or tag edit nets to zero on it), and the
`MONTH#<yyyy-mm>#UNTAGGED#<currency>` item gains or loses the amount when a spending
transaction's first tag is added or its last removed. No budget is loaded or read.

---

### 02-S02 — Set category and tags

**Story:** As Ezequiel, I want to give a transaction both a category and tags so that I can
ask what I spent on food and what my university living cost me without the two answers
competing.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant TS as TransactionService
    participant Ref as Reference
    participant Tx as Transactions
    participant RP as RollupPlanner
    participant DB as Transactions + Aggregates

    U->>UI: Transactions, open a row (TransactionDialog):<br/>category Groceries, tag University (ChipSelect)
    UI->>Web: updateTransaction(id, {categoryId, tagIds})
    Web->>API: PATCH /api/transactions/id (no version)
    API->>API: Validate (Zod): at least one field, at most 20 tags,<br/>categoryId not null ("A category can be changed but not removed.")
    API->>TS: update(userId, id, changes, by user)
    TS->>Ref: Get CAT# (GLOBAL or this user) and TAG# (this user) items
    alt Unknown or other user's ID
        TS-->>UI: 400 fields.categoryId or fields.tagIds
    else Valid
        TS->>Tx: Get TXN (with version)
        alt No such transaction
            TS-->>UI: 404 "This transaction no longer exists. Reload the page."
        else Type outside the transaction's direction
            TS-->>UI: 400 fields.kind
        else Allowed
            TS->>RP: plan(old transaction, new transaction)
            RP-->>TS: CAT and TAG deltas per month and currency, netted per key
            TS->>DB: TransactWriteItems (version = read version)
            Note right of DB: Update TXN (categoryId, tagIds, categorizedBy user,<br/>changed fields added to userSetFields, uncatPK and uncatSK<br/>set or removed, version + 1),<br/>ADD the negative and positive deltas (category, tag, TOTAL,<br/>UNTAGGED), subtract the old SLICE# item<br/>and ADD the new one (no budgets read)
            alt Version changed meanwhile
                DB-->>TS: TransactionCanceled
                TS->>Tx: Re-read and apply the same changes once more
                Note right of TS: A second failure returns 409 "This transaction changed<br/>while you were saving. Reload and try again."
            end
            TS-->>UI: 200 {transaction, offerRule}
            UI-->>U: The row shows a Groceries badge and a University badge.<br/>With offerRule set, the dialog asks the 02-S05 question before it closes
        end
    end
```

The type can be changed in the same dialog, but only to a type of the transaction's
direction (money out: purchase, SINPE sent, bank transfer sent, between my own accounts,
credit card payment; money in: income, SINPE received, refund, between my own accounts). A
category can be changed but not removed. `offerRule` is `{merchantKey}` when the category or
the type changed and the transaction has a merchant, and `null` otherwise. When DynamoDB
cancels the write because another write is changing the same rollup item at that moment
(`TransactionConflict`), `TransactionService` retries it up to 5 times with a short random
wait.

Totals by category or by tag come from the `MONTH#<yyyy-mm>#CAT#<id>#<currency>` and
`MONTH#<yyyy-mm>#TAG#<id>#<currency>` rollups (see 04-S01 and 04-S03); uncategorized
spending is the month's `TOTAL` item minus its categories, and untagged spending is its
`UNTAGGED` item. Transfers and card payments add nothing to them.

---

### 02-S02a — List and create categories and tags

**Story (supporting 02-S02 and 03-S02):** As Ezequiel, I want to see the categories and
tags I can use and add my own so that I can file a purchase, or set a budget, under a name
that means something to me.

Every category select and tag picker in the product reads the same catalog: the global
categories that were seeded when the product was deployed, then the user's own categories
and tags. New ones are created on the Settings page. In feature 002 the page has only the
Categories and Tags sections; the week-start day joins it with feature 03 (see
[03-S10](03-budgets-and-limits.md#03-s10--change-a-budgets-period)).

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant CtS as CatalogService
    participant Ref as Reference

    U->>UI: More, Settings
    UI->>Web: Render /settings
    Web->>API: GET /api/catalog
    API->>CtS: list(userId)
    CtS->>Ref: Query GLOBAL begins_with CAT#
    CtS->>Ref: Query USER#id begins_with CAT# and begins_with TAG#
    CtS-->>Web: Catalog: categories (global, then own) and tags, each sorted by name
    Web-->>UI: SettingsPage: Categories and Tags sections (CatalogEditor)
    UI-->>U: Built-in categories with a "Built-in" badge, own categories, own tags
    U->>UI: New tag "University", Add
    UI->>Web: createTag("University")
    Web->>API: POST /api/tags {name}
    API->>API: Validate (Zod): name trimmed, 1 to 40 characters
    API->>CtS: createTag(userId, "University")
    CtS->>Ref: Query USER#id begins_with TAG#
    alt A tag with that name exists (ignoring case)
        CtS-->>UI: 409
        UI-->>U: Under the field: "You already have a tag called University."
    else Free
        CtS->>Ref: Put USER#id / TAG#id (ULID, name, scope user)
        CtS-->>UI: 201 tag
        UI-->>U: The tag appears in the list and in every tag picker
    end
    Note over UI,Ref: POST /api/categories works the same way and also checks<br/>the name against the global categories
```

The transaction dialog, the review inbox, and the budget dialog call the same
`GET /api/catalog` for their options. "Uncategorized" is not in the catalog: it is what a
transaction without a category is called. No rule or fallback files a transaction under
"Other" by itself; only the user chooses it.

---

### 02-S03 — Categorize automatically

**Story:** As Daniela, I want to have my transactions sorted into categories without doing
it myself so that I can see where my week went without filing anything.

This is the `Categorizer` step used by the ingest pipeline and by manual entry. It is
deterministic: the same merchant and rule set always give the same result, and the rule
that decided is recorded on the transaction. A statement import loads the user's rules
once, with one query, before its rows; an alert or a manual entry reads the one rule it
needs. `normalize` lower-cases the text, turns punctuation into spaces, removes runs of up to 5 digits
(store numbers), and collapses spaces, so a run of 6 or more digits, such as the account in
`TEF A : 987654321`, still tells two counterparties apart.

```mermaid
sequenceDiagram
    autonumber
    participant P as IngestPipeline
    participant Ref as Reference
    participant N as Normalizer
    participant C as Categorizer
    participant DM as DuplicateMatcher
    participant TS as TransactionService

    P->>Ref: Load the user's rules (a statement: Query begins_with RULE# once per import,<br/>an alert: Get RULE#merchantKey)
    P->>N: normalize("AUTOMERCADO ESCAZU 042")
    N-->>P: merchantKey "automercado escazu"
    P->>C: categorize(ruleSet, "automercado escazu")
    alt The user has a rule for it
        C-->>P: category, tags, kind if the rule sets one, categorizedBy rule
        Note right of P: The rule's kind replaces the kind<br/>the template resolved
    else No rule
        C-->>P: No category, categorizedBy empty
        Note right of P: Waits in "To categorize" (sets uncatPK and uncatSK)<br/>unless its flow is excluded (transfer, card payment)
    end
    P->>DM: findMatch(transaction with result)
    P->>TS: save or merge(transaction with result)
    Note over C,TS: When merging into an existing transaction, a category, tags, or kind<br/>set by hand (userSetFields) on either side is never replaced
```

Manual entry (01-S03) follows the same steps inside `TransactionService.create`, with two
differences: a category or tags chosen in the form are kept (`categorizedBy user`), and the
rule's kind never replaces the type of a manual entry.

---

### 02-S05 — Correct and remember

**Story:** As Ezequiel, I want to correct a categorization and have that correction
remembered so that I can fix a mistake once rather than every month.

A correction can save a user rule for the merchant. The rule applies to transactions that
arrive from then on and, at the moment it is saved, files the transactions from that
merchant still waiting in "To categorize"; transactions that already have a category keep
it. A rule can also remember the
**kind**: when the user changes a transaction's kind, for example the BAC statement row
`DTR:inversiones_hapi_VT` from `payment_sent` to `transfer` because it is money sent to their
own broker account, the same prompt offers to remember it, and later rows from that merchant
arrive as transfers that stay out of spending.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant TS as TransactionService
    participant RlS as RuleService
    participant Ref as Reference
    participant Tx as Transactions
    participant DB as Transactions + Aggregates

    U->>UI: Change category of a "Spotify" charge to Subscriptions
    UI->>Web: updateTransaction(id, {categoryId})
    Web->>API: PATCH /api/transactions/id
    API->>TS: update(userId, id, {categoryId}, by user)
    TS-->>UI: 200 {transaction, offerRule: {merchantKey "spotify"}}
    UI-->>U: The dialog (or the Review toast) asks<br/>"Always file Spotify as Subscriptions?" with "Always" and "Only this one"
    alt Always
        U->>UI: Always
        UI->>Web: saveRule("spotify", categoryId, tagIds, kind if it was changed)
        Web->>API: PUT /api/rules/spotify {categoryId, tagIds, kind}
        API->>RlS: upsert(userId, "spotify", categoryId, tagIds, kind)
        RlS->>RlS: The key is already normalized, and at least a category or a kind
        RlS->>Ref: Get the CAT# and TAG# items (as in 02-S02)
        RlS->>Ref: Put USER#id / RULE#spotify (replaces an earlier rule)
        RlS->>TS: fileWaiting(userId, rule)
        TS->>Tx: Query uncategorized index (uncatPK = USER#id), keep merchantKey spotify
        loop Each chunk of at most 100 items
            TS->>DB: TransactWriteItems
            Note right of DB: Update each TXN (version check): the rule's category,<br/>its tags and kind unless set by hand, categorizedBy rule,<br/>remove uncatPK and uncatSK. ADD the netted rollup deltas<br/>(category, tag, TOTAL, UNTAGGED) and the SLICE# moves<br/>(no budgets read)
        end
        TS-->>RlS: filed = 2
        RlS-->>UI: 200 {rule, filed}
        UI-->>U: Toast "Rule saved. Filed 2 more from Spotify."
        Note over UI,DB: The next Spotify charge is filed by 02-S03<br/>without entering the review inbox
    else Only this one
        U->>UI: Only this one
        UI-->>U: The dialog closes
    end
```

`filed` counts the transactions that left "To categorize". With none waiting the toast is
"Rule saved." A rule with only a type changes the type of the waiting transactions it may
change (not a manual entry, type not set by hand); those that become a transfer or a card
payment leave the list and are counted, and the toast says "Rule saved. {n} more from
{merchant} no longer need a category." A chunk whose version check fails is retried once
from a fresh read.

---

### 02-S06 — Clear the review inbox

**Story:** As Daniela, I want to find the transactions that have not been categorized so
that I can clear them in one sitting instead of hunting for them.

The **uncategorized** index is sparse: a transaction carries `uncatPK` and `uncatSK` only
while it has no category and is counted, so the list and its count are one query.
Transfers between the user's own accounts and card payments never carry them, so they are
never listed. Possible duplicates keep 001's review index (`reviewPK`, `reviewSK`), because
a transaction can be uncategorized and a possible duplicate at the same time. Emails not
understood (`UNPARSED#` entries, 01-S08c) are shown in the same inbox.

```mermaid
sequenceDiagram
    autonumber
    actor U as Daniela
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant RS as ReviewService
    participant Tx as Transactions
    participant Ing as Ingestion
    participant TS as TransactionService

    U->>UI: Open Review from the nav (badge "12") or the Dashboard's "To review" tile
    UI->>Web: GET /api/review
    Web->>API: GET /api/review
    API->>RS: list(userId)
    RS->>Tx: Query uncategorized index (uncatPK = USER#id), newest first
    RS->>Tx: Query review GSI (reviewPK = USER#id, reviewSK begins_with DUPLICATE#)
    RS->>Ing: Query UNPARSED# (the emails not understood)
    RS-->>UI: Uncategorized transactions, duplicates, unparsed emails, and the count
    Note over UI: ReviewInbox, Tabs with counts: To categorize,<br/>Possible duplicates, Emails not understood.<br/>With a count of 0 the page shows one "All caught up" EmptyState
    loop Each transaction, without opening it
        U->>UI: Pick category from the row's dropdown
        UI->>Web: updateTransaction(id, {categoryId})
        Web->>API: PATCH /api/transactions/id
        API->>TS: update(userId, id, {categoryId}, by user)
        TS->>Tx: Update TXN (categorizedBy user), remove uncatPK and uncatSK,<br/>with the category and tag rollup deltas,<br/>the TOTAL and UNTAGGED month deltas,<br/>and the SLICE# move (no budgets read)
        TS-->>UI: 200 {transaction, offerRule}
        UI->>UI: Remove row, tab count and nav badge go down by one,<br/>toast "Filed under Groceries." with the action "Always file AUTOMERCADO ESCAZU 042 this way"
    end
```

The toast's action saves the rule as in 02-S05, and the list and its counts are then read
again from the server, because the rule may have filed other rows of the same merchant.
