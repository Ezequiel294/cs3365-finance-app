# Research: Categorization and Rules

**Feature**: `specs/002-categorization-and-rules/spec.md` | **Date**: 2026-12-01

Each entry resolves an unknown from the plan's Technical Context, or a place where the spec,
the design, and feature 001's plan disagree. Format: decision, rationale, alternatives
considered. Research numbers of feature 001 are written `001-R<n>`.

## R1. Category and tag totals: the first rollups

- **Decision**: Feature 002 introduces the `Aggregates` table and `RollupPlanner`, limited to
  what FR-011 needs: one item per month, dimension, id, and currency,
  `SK = MONTH#<yyyy-mm>#CAT#<categoryId>#<currency>` and
  `SK = MONTH#<yyyy-mm>#TAG#<tagId>#<currency>`, holding `expenseMinor`, `incomeMinor`, and
  `count` in the transaction's own currency. `RollupPlanner.plan(old, new)` follows
  `flow()`: `expense` adds `amountMinor` to `expenseMinor`, `refund` subtracts it, `income`
  adds it to `incomeMinor`, `excluded` writes nothing; `count` moves by 1 for every counted
  transaction. A transaction with no category writes no `CAT` item, and each of its tags
  writes one `TAG` item. Every write of a transaction (create, save, update, merge, delete,
  filing by a new rule) sends the old contribution with a negative sign and the new one with
  a positive sign, as `ADD` updates in the same `TransactWriteItems` as the `TXN#` item.
  `RollupPlanner` sums the deltas per key and drops every key whose net is zero, so each
  rollup item appears at most once in a write: DynamoDB refuses a `TransactWriteItems` that
  touches the same item twice, which a tag change with the category unchanged, or a merge
  of two transactions of one month and category, would otherwise do.
  The `DAY#…#TOTAL` and `MONTH#…#TOTAL` items and the budget items are not written; feature
  03 and 04 add them, with the rebuild their first deployment needs.
- **Rationale**: Spec FR-010, FR-011, FR-026, and scenario 2.5; the 02-S02 sequence writes
  the category and tag deltas in the transaction's write. Constitution VI keeps totals per
  currency, so the design's USD `expenseCents` become per-currency `expenseMinor` items
  (`requirements-changes.md`, Currency). Constitution V: only the two dimensions this
  feature promises. Transactions recorded before 002 have no category and no tags, so they
  contribute nothing and need no backfill.
- **Alternatives considered**: Sum transactions on read (rejected: the design's rollup engine
  is fixed in the architecture and context model, and 03 and 04 read these items). One item
  per month and category with a map of currencies (rejected: `ADD` on a nested map path fails
  when the map does not exist yet, and per-currency keys keep each item a plain counter). A
  rollup for "Uncategorized" (rejected: not a category, FR-005; the dashboard derives it from
  its own total in 04).

## R2. The "To categorize" list: a second sparse index

- **Decision**: A new sparse GSI **uncategorized** on `Transactions`, keys `uncatPK =
  USER#<id>` and `uncatSK = <localDate>#<id>`, projection ALL. A transaction carries both
  attributes exactly while it has no `categoryId` and its flow is not `excluded`; every write
  sets or removes them (FR-013, scenario 3.6). The review list queries it newest first; the
  count is the number of items returned. 001's review GSI (`reviewPK`/`reviewSK =
  DUPLICATE#…`) is unchanged.
- **Rationale**: A transaction can be uncategorized and part of a possible duplicate pair at
  the same time, and one item holds only one value per index key, so the two lists cannot
  share 001's index. The design's single `reviewPK` predates 001's choice of a duplicate sort
  key. A query on a sparse index keeps the list and its count one call (02-S06 sequence).
- **Backfill**: transactions saved by 001 before this index existed have neither attribute.
  `api/scripts/backfill-uncategorized.ts` scans the `Transactions` table
  once after the first 002 deployment and sets `uncatPK`/`uncatSK` on every item with no
  `categoryId` and a counted flow, with a condition that the item has no `categoryId`. It is
  idempotent and is run from the quickstart. It does not write `merchantKey`: R6 computes it
  from `merchantRaw` for transactions that lack it, so the script needs no normalizer and is
  built with the "To categorize" list, before rules exist.
- **Alternatives considered**: Encode both reasons in 001's `reviewSK` (rejected: one key
  per item). Marker items `UNCAT#…` in the same partition (rejected: one more item to keep
  consistent in every write, for what an index does by itself). Scanning transactions by
  month (rejected: the list must show every waiting transaction, whatever its month).

## R3. Categorizing on save

- **Decision**: `Normalizer.normalize(merchantRaw)` gives `merchantKey` (R4) on every
  create and save. `Categorizer.categorize(ruleSet, merchantKey)` returns
  `{categoryId?, tagIds, kind?, categorizedBy: "rule"}` when the user's rule for that key
  exists, and `{categorizedBy: null}` otherwise; there is no global rule (spec, Assumptions).
  `RuleSet` is the user's rules loaded once: `processCsv` loads it with one query
  (`begins_with RULE#`) before its rows, and manual entry and alerts load the one rule they
  need with a `GetItem`. Order of steps for a statement row or alert: template → `KindResolver`
  → `Normalizer` → `Categorizer` → `DuplicateMatcher` → `TransactionService.save`. The rule's
  `kind`, when set, replaces the resolved kind for statement rows and alerts; a manual entry
  keeps its kind (FR-020). A manual entry with a category chosen in the form skips the
  category part of the rule, records `categorizedBy = "user"`, and adds `categoryId` to
  `userSetFields`; tags chosen in the form are kept the same way.
- **Rationale**: Spec FR-020 to FR-024 and the 02-S03 sequence. Loading all rules once keeps
  a 5,000-row import from making 5,000 reads (SC-004 of 001).
- **Alternatives considered**: Categorize after the duplicate check (rejected: a merged
  transaction must already carry its categorization so R7 can compare the two sides).

## R4. What counts as the same merchant (and a spec revision)

- **Decision**: `normalize` lower-cases the text, turns every character that is not a
  letter, a digit, or white space into a space (so `AUTOMERCADO-ESCAZU` and
  `AUTOMERCADO ESCAZU` match), removes every run of **1 to 5 digits**, collapses white
  space, and trims. A run of 6 or more digits is kept. An empty result means the transaction
  has no merchant: no rule can cover it and "Always" is not offered (spec, Edge Cases).
  Examples: `AUTOMERCADO ESCAZU 042` and `Automercado  Escazu 17` → `automercado escazu`;
  `AUTOMERCADO CURRIDABAT 11` → `automercado curridabat`; `TEF A : 987654321` →
  `tef a 987654321`; `CD SINPE 213585__` → `cd sinpe 213585`; `DTR:inversiones_hapi_VT` →
  `dtr inversiones hapi vt`.
- **Spec revision**: FR-019 said every digit is ignored. Applied to the BAC statement,
  that turns every bank transfer, `TEF A : <account>`, into one merchant `tef a`, so a rule
  saved for a payment to one person would file the payments to everyone (and with a type
  of "Between my own accounts" would hide them from spending). The account or phone number
  is what identifies the counterparty in those rows, while store numbers are short. FR-019
  and Story 4 scenario 8 now say "store numbers (runs of up to 5 digits)", and
  `requirements-changes.md` has a "Same merchant" row.
- **Rationale**: Clarification 2 (branches are separate merchants, only case, digits, store
  numbers, punctuation, and padding are ignored) and `bank-formats.md` §4 (BAC descriptions
  carry the destination account number). Accents are kept: FR-019 lists no other
  difference to ignore.
- **Alternatives considered**: Ignore every digit as FR-019 says (rejected: the TEF case
  above). Keep every digit (rejected: store numbers would split one store into many, against
  Story 4 scenario 8).

## R5. Editing category, tags, and type

- **Decision**: `PATCH /api/transactions/{id}` with `TransactionChanges {categoryId?,
  tagIds?, kind?}` calls `TransactionService.update(userId, id, changes, "user")`, which
  validates the ids against the catalog (FR-012: a category id is valid when it is one of
  the built-in `GLOBAL` categories or one of the user's own; a tag id only when it is the
  user's), reads the transaction, builds the new
  version, and writes it with the rollup deltas (R1), the `uncategorized` index attributes
  (R2), `categorizedBy = "user"` when the category changed, and every changed field added to
  `userSetFields`, conditional on the version it read. When the condition fails, it re-reads
  and applies the same changes once more; a second failure returns `409` and a missing item
  `404` (spec, Edge Cases). The request carries no version: the edit applies to the latest
  version, which is the design's retry. Rules: `categoryId: null` is refused once a category
  is set (FR-007); `kind` must be one of the kinds of the transaction's direction (`out`:
  purchase, sinpe_sent, payment_sent, transfer, card_payment; `in`: income, sinpe_received,
  refund, transfer); at most 20 tags (R8). The response is `{transaction, offerRule}`, where
  `offerRule` is `{merchantKey}` when the category or kind changed and the transaction has a
  merchant, and `null` otherwise.
- **Rationale**: Spec FR-007, FR-010, FR-016, Story 2 scenarios 3, 7, 8, Story 4 scenario 6;
  the 02-S02 sequence (re-read and retry once). Restricting kinds by direction keeps the
  money's direction, which a user cannot edit, consistent with its type.
- **Alternatives considered**: A client version as in 001's delete (rejected: the spec's
  edge case applies the edit to the latest version, and only a deleted transaction or a
  second conflict is refused).

## R6. Saving a rule and filing the waiting transactions

- **Decision**: `PUT /api/rules/{merchantKey}` with `RuleInput {categoryId?, tagIds,
  kind?}` (at least one of `categoryId` and `kind`) calls `RuleService.upsert`, which
  checks that the path key is already normalized (`normalize(key) === key`), validates the
  ids, puts `RULE#<merchantKey>` (replacing any earlier rule, FR-017), and then calls
  `TransactionService.fileWaiting(userId, rule)`. That queries the `uncategorized` index,
  keeps the transactions whose `merchantKey` equals the rule's (computing it from
  `merchantRaw` for transactions saved before 002), and files each one: the rule's category,
  its tags unless the user set tags by hand, and its kind unless the transaction has a
  `manual` source or the user set its kind, with `categorizedBy = "rule"`. The transactions are written in chunks,
  each one `TransactWriteItems` holding its transactions' `TXN#` items, with a version
  condition on each, and the netted rollup deltas of those transactions (R1). A chunk is
  filled one transaction at a time until the next one would take it past 100 items (its
  `TXN#` item plus the rollup keys the chunk does not hold yet), since a rule with 20 tags
  across several months and both currencies adds many keys; a chunk whose condition fails is
  retried once from a fresh read of its transactions. The response is `{rule, filed}`, where
  `filed` is the number of transactions that left the "To categorize" list, which the toast
  shows (Story 4 scenario 9). A rule with a category files every waiting transaction of its
  merchant. A rule with only a type changes the type of the waiting transactions it may
  change (no `manual` source, type not set by hand) and files none by category; the ones
  whose new type is not counted (`transfer`, `card_payment`) leave the list and are counted
  in `filed`, the others stay waiting. Transactions that already have a category are never
  read.
- **Rationale**: Clarification 1, FR-018, SC-007 (up to 100 waiting transactions within
  1 second). The waiting transactions of one merchant share their rollup items, so writing
  them one by one in parallel would conflict on those items, and one by one in sequence
  would take about 2 seconds for 100.
- **Alternatives considered**: File them in the background (rejected: the toast must say
  how many were filed). A `POST /api/transactions/{id}/rule` keyed by transaction (rejected:
  the design's route is keyed by merchant, and the dialog and the review toast both know the
  key from `offerRule`).

## R7. Merging and deleting categorized transactions

- **Decision**: 001's merge field rule (001-R3, "Merged fields") gains:
  - `categoryId`, `categorizedBy`: the side whose `userSetFields` holds `categoryId`; else
    the side that has a category (the kept side if both do).
  - `tagIds`: the side whose `userSetFields` holds `tagIds`; else the kept side's tags,
    then the other side's that are not among them, up to 20 in all (data-model
    `Transaction.tagIds`), so a merge never exceeds the cap or the 100-item write (R8).
  - `kind`: the side whose `userSetFields` holds `kind`; else 001's rule (the statement
    row's).
  - `merchantKey`: recomputed from the kept `merchantRaw`.
  The merge's write subtracts both sides' rollup contributions and adds the merged one, and
  sets or removes the `uncategorized` attributes. 001's delete (001-R5) subtracts the
  deleted transaction's contribution in the same write.
- **Rationale**: Spec FR-022 and Story 5 scenario 3 (a merge never changes what the user set
  by hand); the 02-S03 sequence note. 001-R5 left the rollup deltas of a delete to the first
  feature with rollups, which is this one.
- **Alternatives considered**: Always keep the kept side's category (rejected: a merge would
  drop a category the user set on the other side).

## R8. Write limits and conflicts on shared rollup items

- **Decision**: A `TransactWriteItems` holds at most 100 items. A transaction write touches
  the `TXN#` item, its claim items, one `CAT` item and one `TAG` item per tag for the old and
  the new version, so tags per transaction are capped at **20** in `TransactionChanges`,
  `NewTransaction`, and `RuleInput`. When DynamoDB cancels a write with reason
  `TransactionConflict` (another write is changing the same rollup item at that moment),
  `TransactionService` retries it up to 5 times with jittered backoff of 25 to 400 ms; this
  is separate from the version retry of R5. 001's import concurrency of 16 (001-R10) stays,
  and SC-004 of 001 is re-measured with a generated statement whose rows are covered by rules.
- **Revision (T093)**: The re-measurement failed outright, not on time. A 5,000-row file
  with three quarters of its rows filed by three rules sharing one tag ended `FAILED` after
  1.5 s ("The import stopped before it finished"): 16 row writes in flight all updated the
  same few rollup items, so DynamoDB cancelled them with `TransactionConflict` until a row ran
  out of its 5 retries. Any statement with two rule-filed rows of one category and month
  written at the same moment can fail this way. So `processCsv` now writes as follows:
  - New rows (no exact match) that add to a rollup are grouped by the rollup items they
    touch (month, currency, category, and tags), and each group is written several rows per
    `TransactWriteItems`: every row's `TXN#` item and row claim, plus the group's netted
    rollup items once, at most 100 items in all.
  - The import never runs two writes that touch the same rollup item at once: a write
    (a group's batch, or a single row or merge) waits until no write in flight shares a
    rollup item with it. Rows with no rollup item (waiting rows, transfers) still go 16 at a
    time.
  - A batch cancelled by a row claim (some of its rows were imported before) is written
    again row by row, so those rows are counted as already imported.
  - The `TransactionConflict` retry stays for writes made outside the import at the same
    time, such as the user filing a transaction during it.
- **Rationale**: DynamoDB transaction limits; 001-R10 relied on no two row writes touching
  the same item, which rollups break for rows of one category and month.
- **Alternatives considered**: Lanes of rows grouped by rollup key (rejected: tags cross
  lanes, so conflicts remain possible and the retry is needed anyway). For the revision:
  more retries or a longer backoff (rejected: 16 writers on one item mostly lose, so the
  import gets slower and can still fail); writing every rule-filed row one at a time
  (rejected: about 3,750 writes in a row would not fit the worker's 60 s); adding the rollup
  deltas once at the end of the import (rejected: a row and its totals would no longer be
  written together, so a stopped import would leave totals that a re-import never fixes,
  because its rows are skipped). Unlimited tags
  (rejected: a write over 100 items fails). The cap is a practical bound on the spec's "any
  number"; FR-006 and `requirements-changes.md` now state it.

## R9. The built-in categories and the catalog

- **Decision**: The Data stack gains the deploy-time seed of the architecture: an
  `AwsCustomResource` that calls `BatchWriteItem` with the sixteen `PK = GLOBAL`, `SK =
  CAT#<id>` items of class diagram §6 (`{id, name, scope: "global"}`) on create and update.
  The items are the call's parameters, so it runs again whenever the list changes; a
  deployment that leaves the list as it is does not run it, and would write nothing new
  anyway. The architecture's "on every deployment" is corrected to say so.
  `CatalogService.list` queries `GLOBAL` `CAT#` and the user's `CAT#` and `TAG#` items and
  returns `{categories: global then own, tags}`, each sorted by name with `localeCompare(…,
  "es")`. `createCategory` and `createTag` compare the trimmed, lower-cased (`es` locale)
  name with the existing ones (categories: global and the user's; tags: the user's), refuse a
  match with `409` naming it, and put the item with a ULID id and `scope: "user"`. Archiving
  and renaming are not built (spec, Assumptions), so the design's `archived` field is not
  stored.
- **Rationale**: Spec FR-001 to FR-005, Story 1; architecture "Global catalog seed";
  constitution VII (the global catalog is written only at deploy time). Constitution V: the
  seed arrives with the first feature that reads it.
- **Alternatives considered**: Seed from a script (rejected: the architecture names the
  custom resource, and a fresh deployment would start with no categories). Unique-name
  marker items to stop two simultaneous creates of one name (rejected: one user adding the
  same name twice at the same instant is not a case worth an item per name).

## R10. Pages and navigation in this feature

- **Decision**:
  - `/settings` with two sections, Categories and Tags (`CatalogEditor`, an inline add field
    in each, class diagram 2b rule 2); the Preferences section arrives with feature 03. "Settings" is
    added to the shell's More menu.
  - The Transactions page's read-only `TransactionDetailDialog` (001) becomes the design's
    `TransactionDialog`: category select (built-in, then own; no empty choice once set),
    tags `ChipSelect`, type select limited to the transaction's direction, a line saying how
    it was filed ("Filed by you", "Filed by your rule for {merchant}", or "Needs a
    category"), and 001's Delete. After a save whose response has `offerRule`, the dialog
    asks the remember question before it closes.
  - `TransactionTable` rows show the category badge (or the warning-tone "Needs a category")
    and the tag badges.
  - `QuickAddTransaction` gains a category select defaulting to "Choose automatically" and a
    "More options" `Disclosure`, new in 002 (001's form has none), holding a tags
    `ChipSelect`. Class diagram 2d also puts the type there; the type stays out of the form
    in 002, because the spec only lets the user change it after saving.
  - The Review page gains the "To categorize" tab, first in the tab order, with one row per
    waiting transaction and a category select that files it at once; the toast offers
    "Always file {merchant} this way". The shell's Review badge counts it.
  - `{merchant}` in the wording is the transaction's `merchantRaw` as stored.
- **Wording added to class diagram 2d**:

  | Where | Text |
  |---|---|
  | Remember prompt, category changed | "Always file {merchant} as {category}?" · "Always", "Only this one" |
  | Remember prompt, type changed | "Always record {merchant} as {type}?" · same buttons |
  | Remember prompt, both changed | "Always file {merchant} as {category}, recorded as {type}?" · same buttons |
  | Rule saved | Toast "Rule saved." or, when waiting transactions were filed, "Rule saved. Filed {n} more from {merchant}." A rule with only a type: "Rule saved. {n} more from {merchant} no longer need a category." |
  | Filed by | "Filed by you" · "Filed by your rule for {merchant}" · "Needs a category" |
  | Edit refused | "This transaction changed while you were saving. Reload and try again." · deleted: "This transaction no longer exists. Reload the page." |
  | Category removed | "A category can be changed but not removed." (shown only if the request is sent anyway) |
  | Too many tags | "A transaction can have up to 20 tags." |

- **Rationale**: Spec Stories 1 to 4, FR-008, FR-009, FR-014 to FR-016, FR-024; class diagram
  2b and 2d. Constitution III: dialogs, pickers, and toasts are the only client components
  added.
- **Alternatives considered**: Show the normalized merchant key in the wording (rejected:
  the user never sees it elsewhere; the row shows `merchantRaw`).

## R11. Testing

- **Decision**: Vitest, as 001-R16. Unit tests for `Normalizer` (R4 examples), `Categorizer`,
  `RollupPlanner` (each flow, tag lists, category change, kind change into and out of
  `excluded`, netting: a tag change with the category unchanged and a merge of two sides with
  the same keys each produce one delta per key), chunk filling at the 100-item limit, `TransactionService.update`/`fileWaiting`/merge/delete deltas and index
  attributes, `RuleService`, `CatalogService`, the routers, and the seed's item list (the
  sixteen ids and names of class diagram §6). Golden tests re-import the two statement
  samples with a fixed rule set twice and assert identical categorizations (SC-004). SC-003
  is an acceptance test over a recorded set: 30 merchants with varying case, padding, and
  store numbers, one correction each answered "Always", then 3 new transactions per merchant,
  asserting at least 80% (in practice 100%) get the expected category. SC-005 and SC-006 are
  asserted inside the service tests after every filing, deletion, merge, and import. User
  isolation (Story 1 scenario 6, Story 2 scenario 7, FR-025): router and service tests that
  a second user's categories, tags, and rules are never listed, accepted on a transaction,
  or applied to it. SC-002 is timed on the deployed app (quickstart). AWS calls are mocked
  with `aws-sdk-client-mock`.
- **Rationale**: Constitution IV; Clarification 3 (SC-003 is scripted, the product stores no
  accuracy figure).
- **Alternatives considered**: Measuring accuracy in the product (rejected by
  Clarification 3).
