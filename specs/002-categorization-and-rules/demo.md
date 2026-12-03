# Demo: Categorization and Rules

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with a synthetic user
id, because the agent's role cannot create Cognito users (as in
[001's demo](../001-accounts-and-transaction-ingestion/demo.md)).

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T007, committed
before this file existed).

## Phase 2: Foundational

What it shows: feature 001 is done, so 002 starts from a working app.

- **Baseline commit**: `66f2e65` (branch `feature/002-categorization-and-rules`, the merge
  of the finished `feature/001-accounts-and-transaction-ingestion`).
- `specs/001-accounts-and-transaction-ingestion/tasks.md`: every task is checked except
  **T171** (open-to-confirmation and save-confirmation timings on a phone, SC-001 and
  SC-002 of 001). It needs a person with a phone and is recorded as open in 001's
  `demo.md`. It is accepted as an exception: it measures 001's quick-add on a device and
  nothing in 002 depends on it.
- `npx vitest run`: 50 files, 288 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The 001 stacks are deployed in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, and
  `FinanceAppP3Web` are `UPDATE_COMPLETE`. App `https://d1e1bv50ijakn8.cloudfront.net`,
  API `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.

## Phase 3: US1 (02-S02a) List and create categories and tags

What it shows: the sixteen built-in categories seeded at deploy, and the user's own
categories and tags added on Settings.

Tests (written first and confirmed failing: the new modules did not exist, and the synth
test's `next build` failed on the missing `shared/schemas/catalog.ts`): `catalog.test.ts`
(name 1–40 after trimming), `catalog-service.test.ts` (built-in then own, by name; name
clashes ignoring case and spaces, naming the existing entry; ULID and `scope: "user"`; a
second user sees nothing), `catalog-router.test.ts` (the three routes, 400 and 409 bodies),
and `synth.test.ts` (the `GlobalCatalogSeed` custom resource writes exactly the sixteen
`GLOBAL`/`CAT#<id>` items with `scope: "global"` on create and update; no physical names).
`npx vitest run`: 53 files, 309 tests, all pass. `npm run typecheck` clean; the synth test's
`next build` succeeds.

Deploy: `~/tmp/p002/deploy.sh` (`cdk synth --quiet`, then a check that no template in
`cdk.out` contains `AWS::SSM::Parameter`, then `cdk deploy --all --require-approval never`).
All three stacks `UPDATE_COMPLETE`; the Data stack created `GlobalCatalogSeed`
(`Custom::AWS`) in 6 s.

Verified on the deployed API, `ApiFn` invoked with the synthetic user `synthetic-p3-002`:

| Scenario | Request | Result |
|---|---|---|
| S1.1 | `GET /api/catalog` for a new user | `200`, 16 categories, all `scope: "global"`, sorted by name (Bank fees … Utilities); `tags: []` ✅ |
| S1.2 | `POST /api/tags {"name":"University"}` | `201 {id: <ULID>, name: "University", scope: "user"}`; listed by the next `GET /api/catalog` ✅ |
| S1.3 | `POST /api/tags {"name":" university "}` | `409`, `fields.name` "You already have a tag called University." ✅ |
| S1.4 | `POST /api/categories {"name":"Groceries"}` | `409`, "You already have a category called Groceries." ✅ |
| S1.2 | `POST /api/categories {"name":"Hobby cooking"}` | `201`; the catalog lists 16 built-in then "Hobby cooking" ✅ |
| S1.5 | Name `"   "`, and 41 characters | `400`, `fields.name` "Enter a name of 1 to 40 characters." ✅ |
| S1.6 | `GET /api/catalog` as `synthetic-p3-002b` | 16 built-in categories, no tags ✅ |

Without a session `/settings` redirects to `/sign-in` (`307`); `GET /api/catalog` without a
token is `401` from the JWT authorizer.

Demo steps for a person (signed in):

1. More → Settings. The Categories section lists the sixteen built-in categories, each with a
   "Built-in" badge; Tags says "No tags yet. Tags group purchases across categories, for
   example University or Trip to Panama."
2. Type `University` in "New tag" → Add: the tag appears and a toast says "Added University".
3. Type `university` → Add: "You already have a tag called University." appears under the
   field, which still holds `university`.
4. Type `Groceries` in "New category" → Add: "You already have a category called
   Groceries."; type `Hobby cooking` → Add: it is listed after the built-in categories.
5. Clear the field and press Add: "Enter a name of 1 to 40 characters." (the field is
   marked).

Still needs a person: the Settings page in a real browser with a signed-in session (the
pickers that show the new entries arrive with US2).

## Phase 4: US2 (02-S02) Give a transaction a category and tags

What it shows: a transaction filed by hand under one category and up to 20 tags, its type
changed within its direction, and the category and tag totals right after every write.

Tests (written first and confirmed failing: 36 failures, the new modules missing):
`transaction.test.ts` (`TransactionChanges`, `NewTransaction` category and tags),
`kinds.test.ts`, `rollups/rollup-planner.test.ts` (each flow, tags, category and kind
changes, netting), `transaction-service.update.test.ts` (S2.1–S2.3, S2.7, S2.8, S4.10, the
version retry, the `TransactionConflict` retry, FR-026), `create`/`delete`/`merge` service
tests (S2.6, research R7), `transactions-router.test.ts` (`PATCH` 200, 400 `fields.*`, 404,
409), `app/lib/filing-label.test.ts`, and `synth.test.ts` (the `Aggregates` table, its
name and grants on `ApiFn` and `ImportWorkerFn`). `npx vitest run`: 57 files, 362 tests,
all pass. `npm run typecheck` clean.

Deploy: `~/tmp/p002/deploy.sh` (no `AWS::SSM::Parameter` in the 3 templates); all three
stacks `UPDATE_COMPLETE`; the Data stack created the `Aggregates` table.

Verified on the deployed API (`ApiFn` invoked with `synthetic-p3-002`; totals read with
`aws dynamodb query` on the `Aggregates` table, `PK = USER#synthetic-p3-002`):

| Scenario | Step | Result |
|---|---|---|
| S2.1 | A ₡14,000 manual purchase "AUTOMERCADO ESCAZU 042" on 2026-11-10, then `PATCH {categoryId: "groceries", tagIds: [University, Hobby]}` | `200 {transaction, offerRule: null}`, `categorizedBy: "user"`, `userSetFields` gains `categoryId`, `tagIds` ✅ |
| S2.3 | `PATCH {categoryId: "eating-out", tagIds: [University]}` | `MONTH#2026-11#CAT#groceries#CRC` 0, `CAT#eating-out#CRC` 1,400,000 (count 1), `TAG#<University>#CRC` 1,400,000, `TAG#<Hobby>#CRC` 0 ✅ |
| S2.6 | Quick-add $5,000.00 "Spotify" with `categoryId: "subscriptions"` and University | Saved with `categorizedBy: "user"`; `CAT#subscriptions#USD` and `TAG#<University>#USD` 500,000: the USD total is kept apart from the CRC one (FR-026) ✅ |
| S2.5 | Type of the ₡14,000 purchase → `transfer` | Eating out and University CRC fall to 0 (not counted); back to `purchase` → 1,400,000 again ✅ |
| S2.5 | Delete the Spotify transaction | `204`; its USD category and tag totals fall to 0 in the same write ✅ |
| S2.8 | `PATCH {categoryId: null}` | `400`, `fields.categoryId` "A category can be changed but not removed." ✅ |
| S4.10 | `PATCH {kind: "income"}` on money out | `400`, `fields.kind` "Choose a type for money out." ✅ |
| S2.7 | Unknown category, unknown tag, and (as `synthetic-p3-002b`) the first user's University tag id | `400` `fields.categoryId` / `fields.tagIds`, nothing changed ✅ |
| Edge | `PATCH` an unknown id | `404` "This transaction no longer exists. Reload the page." ✅ |
| SC-008 | New user `synthetic-p3-002b` with one account (BN colones), nothing configured: a ₡2,500 entry filed under built-in "Other" | `200`; `CAT#other#CRC` 250,000 ✅ |

**SC-007 (measured on the API)**: the `PATCH` that moves a category runs in 37–72 ms of
Lambda time (`Duration` of the invoke log); each call took about 0.8 s from the agent's
machine, almost all of it the `aws lambda invoke` CLI. The new totals are written in the
same `TransactWriteItems`, so they are current when the response returns. In the app the
Server Action calls `revalidatePath("/", "layout")`, so the row and the nav are re-rendered
in the action's own response, without a page reload. The time from Save to the updated row
in a browser still needs a person (below).

Demo steps for a person (signed in, with a transaction):

1. Transactions → open a purchase. The dialog is "Edit transaction": date, account, amount,
   money in/out, description, and sources are read-only; Category ("Needs a category" while
   it has none), Tags (chips), and Type (only the types of its direction) are editable; the
   line under the details says "Needs a category".
2. Choose Groceries and the tags University and Hobby → Save: toast "Transaction saved"; the
   row shows Groceries, University, and Hobby badges; reopening says "Filed by you", and the
   category select has no empty choice.
3. Change the category to Eating out and remove Hobby → Save: the row shows Eating out and
   University.
4. "Add transaction": the Category select defaults to "Choose automatically"; "More options"
   holds the Tags chips (with "You have no tags yet. Create tags in Settings" when there are
   none).

Still needs a person: the dialog, the badges, and the quick-add fields in a real browser,
and SC-007 timed there (Save to updated row within 1 s).

## Phase 5: US3 (02-S06) Clear the uncategorized transactions in one sitting

What it shows: every counted transaction without a category waits in Review's "To
categorize" list, the nav's Review badge counts it, and a row is filed by choosing its
category.

Tests (written first and confirmed failing: 8 failures, `backfill-uncategorized.ts` and
`listUncategorized` missing): `transaction-service.uncategorized.test.ts` (the index keys on
create, save, update, merge, exact match, and delete, and after each case the keyed
transactions equal the list, SC-006), `review-service.list.test.ts`, `review-router.test.ts`
(the new body), `backfill-uncategorized.test.ts` (only uncategorized counted items,
conditional on no `categoryId`, never `merchantKey`, idempotent), and `synth.test.ts` (the
`uncategorized` GSI on `uncatPK`/`uncatSK`, projection ALL). `npx vitest run`: 60 files,
376 tests, all pass. `npm run typecheck` clean.

Deploy: `~/tmp/p002/deploy.sh` (no `AWS::SSM::Parameter`); all three stacks
`UPDATE_COMPLETE` (Data 17:05, Api 17:06, Web 17:07 UTC). The deploy's own log stopped early
because the shell that started it was closed by a tool timeout; the stack events confirm each
update completed. The `uncategorized` index then stayed `CREATING` (backfilling) for about
16 minutes before it was `ACTIVE`; `GET /api/review` needs it.

Backfill (quickstart.md §2): two 001-style items without index keys were written for the
synthetic user (a ₡3,000 purchase and a ₡1,000 transfer, both "FM ESC AVENIDA ESCAZU"), then
`<aws-env> npx tsx api/scripts/backfill-uncategorized.ts --table FinanceAppP3Data-Transactions098C5767-6IMDLX8AVSI5`
printed "scanned 4 items, set the index keys on 1" (the purchase; the transfer and the two
filed transactions were left alone). A second run: "… on 0".

Verified on the deployed API (`synthetic-p3-002`):

| Scenario | Step | Result |
|---|---|---|
| S3.5, backfill | `GET /api/review` after the backfill | `count` 1, `uncategorized` = the backfilled purchase; the backfilled transfer is not listed ✅ |
| S3.2 | Four manual entries with no category | `count` 5, newest first ✅ |
| S3.6 | One of them → type "Credit card payment" | It leaves the list: `count` 4 ✅ |
| S3.3, FR-015 | `PATCH {categoryId: "groceries"}` on a row (what the row's select sends) | `200`, no `uncatPK`; `count` and rows 3 = 3, then 2 = 2 ✅ |
| Edge | Delete a waiting transaction | `204`; `count` 1 = rows 1 ✅ |
| S3.4 | File the last one | `count` 0, no rows ✅ |
| SC-002 (API) | 20 new waiting transactions, each filed with one `PATCH` | `count` 20 → 0; 18 s for all 20 from the agent's machine (about 0.9 s per call, mostly the CLI), 583 ms of Lambda time in all, 62 ms at most per call ✅ |
| SC-006 | After every filing, deletion, and the type change above | `count` always equal to the number of rows ✅ |

SC-001: a row is filed by its one category select (one choice, no typing); the select's
`onChange` sends the `PATCH` with no other step.

Demo steps for a person (signed in, with at least three uncategorized purchases):

1. The nav shows "Review" with the number waiting; click it. The first tab is "To categorize
   (3)", one row per transaction with merchant, date, account, amount, and a category select.
2. Choose Groceries in a row: the row leaves, the tab reads "(2)", the nav badge drops by
   one, and a toast says "Filed under Groceries."
3. File the rest: with no duplicates or unread emails the page shows "All caught up".
4. Time filing 20 waiting transactions this way (SC-002, target under 2 minutes).

Still needs a person: the Review page in a browser (tab count, badge, toast, "All caught
up") and the SC-002 time with a person choosing each row's category.

## Phase 6: US4 (02-S05) Correct a categorization and have it remembered

What it shows: a correction answered "Always" saves one rule for the merchant, which at once
files that merchant's waiting transactions; a type correction is remembered the same way.

Tests (written first and confirmed failing: 12 failures in 7 files, the normalizer, rule
schema, rule service, rules router, `fileWaiting`, and remember wording missing):
`categorize/normalizer.test.ts` (research R4 examples, S4.8), `shared/schemas/rule.test.ts`,
`rule-service.test.ts` (normalized key, unknown or another user's ids, one rule per
merchant, `{rule, filed}`), `transaction-service.file-waiting.test.ts` (only that merchant's
waiting transactions; hand-set tags and kinds kept; a type-only rule; chunks of at most 100
items with a 20-tag rule over 6 months and 2 currencies; the retry from a fresh read; FR-026),
`transaction-service.update.test.ts` (`offerRule`, `merchantKey` on create and save),
`rules-router.test.ts`, and `app/lib/remember-prompt.test.ts`. `npx vitest run`: 66 files,
410 tests, all pass. `npm run typecheck` clean.

Deploy: `~/tmp/p002/deploy.sh` (no `AWS::SSM::Parameter`); Data unchanged, Api and Web
`UPDATE_COMPLETE`.

Verified on the deployed API (`synthetic-p3-002`):

| Scenario | Step | Result |
|---|---|---|
| S4.8 | Six manual entries: "AUTOMERCADO ESCAZU 042", "Automercado  Escazu 17", "AUTOMERCADO ESCAZU 3", "automercado escazu", "AUTOMERCADO-ESCAZU 042", "AUTOMERCADO CURRIDABAT 11" | The first five get `merchantKey` "automercado escazu", the last "automercado curridabat" ✅ |
| S4.1 | `PATCH` the first to Groceries + University | `offerRule: {merchantKey: "automercado escazu"}`; a tags-only change gives `offerRule: null` ✅ |
| S4.3, S4.9 | `PUT /api/rules/automercado%20escazu {categoryId: "groceries", tagIds: [University]}` | `200`, `filed: 4`; the four others are Groceries + University, `categorizedBy: "rule"`; Review count 6 → 1 (only Curridabat waits) ✅ |
| S4.4, S4.7 | `PUT` the same key with Eating out | `filed: 0`; one `RULE#automercado escazu` item, now `eating-out`; the transactions already filed keep Groceries ✅ |
| Contract | `PUT /api/rules/Automercado%20042`; a body with neither category nor type | `400` "This merchant is not in its normalized form."; `400` `fields.categoryId` "A rule needs a category or a type." ✅ |
| S4.6 | Two statement-style rows "DTR:inversiones_hapi_VT" (bank transfer sent, ₡50,000, waiting). `PATCH` one to `transfer` | `200`, no longer waiting, `offerRule: {merchantKey: "dtr inversiones hapi vt"}` ✅ |
| S4.6 | `PUT /api/rules/dtr%20inversiones%20hapi%20vt {kind: "transfer"}` | `filed: 1`: the other row is now `transfer`, out of the list (Review count 3 → 1) ✅ |
| SC-007 | 100 waiting manual entries "SPOTIFY P<n>" (one merchant "spotify p"), then `PUT` a rule with Subscriptions and two tags | `filed: 100`, 408 ms of Lambda time (1.3 s from the agent's machine, CLI included); `MONTH#2026-10#CAT#subscriptions#CRC` and both tag totals = ₡3,532 over 100 transactions; Review count 101 → 1 ✅ |

Demo steps for a person (signed in):

1. Open a Spotify charge, choose Subscriptions → Save: the dialog asks "Always file Spotify as
   Subscriptions?" with "Always" and "Only this one". "Only this one" closes it; nothing else
   changes.
2. Repeat and choose "Always": toast "Rule saved." (or "Rule saved. Filed {n} more from
   Spotify." when others were waiting); those leave Review.
3. In Review, choose a category in a row: the toast "Filed under {category}." carries
   "Always file {merchant} this way"; clicking it saves the rule and the list and counts are
   read again.
4. Open the BAC row `DTR:inversiones_hapi_VT`, change Type to "Between my own accounts" →
   Save: "Always record DTR:inversiones_hapi_VT as Between my own accounts?"; "Always" shows
   "Rule saved." and the row gets the "Not counted" badge.

Still needs a person: the remember question, the toast action, and the toasts in a browser,
and SC-007 seen there (row and totals within 1 s).

## Phase 7: US5 (02-S03) Have transactions categorized automatically

What it shows: a new transaction from a merchant the user has a rule for is filed by that
rule on every route, and names the rule; everything else waits in Review; nothing set by
hand is changed.

Tests: `categorize/categorizer.test.ts` (a rule gives its category, tags, and kind; no rule
gives nothing, not even Other; no global rules; same result every time; one rule for both
currencies), `transaction-service.create.test.ts` ("Choose automatically" takes the rule's
category and tags but keeps the form's kind; tags chosen by hand stay; a chosen category
wins; no rule → waiting), `ingest/process-csv.test.ts` (one `listRules` per import, the
importing user's rules only, covered row filed with the rule's kind, uncovered row waiting,
categorized before the save and duplicate check), `ingest/process-email.test.ts` (a covered
alert filed with the rule's kind; another user's rule not applied),
`transaction-service.merge.test.ts` (a rule-filed statement row merged into an
uncategorized transaction gives it the category and adds its tags; a category, tags, and
type set by hand stay, research R7, S5.3), `golden/categorized-reimport.test.ts` (both
statement samples imported twice with a fixed rule set give identical results; the 58 BAC
transfers never wait; Review equals the uncategorized counted rows), `acceptance/
accuracy.test.ts` (SC-003: 30 corrections answered "Always", then 90 new transactions with
other case, padding, and store numbers: **90/90 = 100%** filed as expected, at least 80%
required), and `app/lib/filing-label.test.ts` ("Filed by your rule for {merchant}").

The tests and code were written by an earlier run that was interrupted; this run checked that
each test catches a bug by breaking the code on purpose and restoring it (`~/tmp/p002/mutate.sh`, 16
mutations): the categorizer answering "no rule" always (5 failures), the rule set finding
nothing (4), the CSV categorize call removed (3) or reading another user's rules (3), the
alert categorize call removed (1) or reading another user's rule (2), the rule's kind never
applied (2), a manual entry's hand tags replaced (1) or its kind taken from the rule (1), the
manual-entry lookup removed (3, including the accuracy test), the rule label removed (1), and
a new row's rule category dropped (2). Two merge mutations (the row's category never taken,
its tags never added) failed no test, so the two merge tests above were added; those and two
more (the row's category taken over the kept one, tags set by hand replaced) now each fail
one of them.
`npm run test -- accuracy` runs the SC-003 test alone without an extra script.

`npm run typecheck`: clean. `npx vitest run`: 69 files, 432 tests, all pass. `npx next
build`: succeeds.

Deploy: `~/tmp/p002/deploy.sh` (no `AWS::SSM::Parameter` in the 3 templates). Data
unchanged, Api and Web `UPDATE_COMPLETE`. (The interrupted run's attempt had failed at asset
publishing: "current credentials could not be used to assume
'…cdk-hnb659fds-file-publishing-role…'", then `s3:PutObject` denied on the CDK assets bucket.
The retry assumed the role and published normally; nothing was changed.)

Verified on the deployed API, `ApiFn` invoked with the synthetic users `synthetic-p3-002u5`
(with rules) and `synthetic-p3-002u5b` (none), each with one account "BAC dólares"
(`~/tmp/p002/verify-us5.sh`; the import was started with `POST /api/imports` and the file
copied to its `imports/<user>/<importId>.csv` key, as in 001's demo):

| Scenario | Step | Result |
|---|---|---|
| Setup | `PUT /api/rules/…` for `automercado escazu` → Groceries, `sinpe movil gasolina` → Fuel + tag Car, `dtr inversiones hapi vt` → type `transfer` | `200` each, `filed: 0` |
| S5.1 manual | `POST /api/transactions` "AUTOMERCADO ESCAZU 042", no category | `201`, Groceries, `categorizedBy: "rule"`, kind `purchase` (the form's), no `uncatPK` ✅ |
| S5.2 | `POST /api/transactions` "PANADERIA DESCONOCIDA" | No category, `uncatPK` set, listed under `uncategorized` in `GET /api/review` ✅ |
| S5.3 (manual) | `POST` "AUTOMERCADO ESCAZU 7" with Eating out | Eating out, `categorizedBy: "user"`; the rule did not replace it ✅ |
| S5.1 import | `bac-statement-usd.csv` into the account | `DONE`, 65 imported; `SINPE MOVIL Gasolina_______` is Fuel + Car, `categorizedBy: "rule"`, kind `sinpe_sent`; `DTR:inversiones_hapi_VT` arrived as `transfer` (the rule's kind); Review lists 62 = 65 − 3 transfers − 1 filed + the unknown manual entry, none of them filed or transfers ✅ |
| S5.6, FR-025 | The same file for `synthetic-p3-002u5b` | `DONE`, 65 imported, nothing filed: Gasolina waits, `DTR:inversiones_hapi_VT` stays `payment_sent`; Review lists 63 = 65 − 2 transfers ✅ |

With one account per user only 2 or 3 rows are transfers, against 58 in 001's demo, which
had the four sample accounts whose IBANs the BAC sample names. The 58-transfer case and S5.4
(same result every time) are covered by the golden test.

Demo steps for a person (signed in, after Phase 6's steps saved a rule for a merchant):

1. "Add transaction" with that merchant's text (a different store number is fine) and
   Category "Choose automatically" → Save: it is saved with the rule's category and is not in
   Review; opening it shows "Filed by your rule for {merchant}".
2. "Add transaction" with an unknown merchant: "Needs a category", listed in Review.
3. Import a statement with rows from merchants that have rules: those rows arrive filed and
   the rest wait in "To categorize".

Still needs a person: the "Filed by your rule for {merchant}" line and "Choose
automatically" in a browser, and S5.1 and S5.3 by alert email, which needs a real mailbox
(the redacted sample alerts fail DKIM on the deployed app, as in 001's demo; the unit tests
cover both).

## Phase 8: Polish

### T092: logs

`api/test/unit/logging.test.ts` gained three cases that run through the real handlers with
the Powertools logger captured: a category edit and a rule save that files two waiting
transactions (each saved, then failed with a store error carrying the items), a catalog
create (saved and failed), and a statement import filed by the user's rules (processed and
failed). None may log an amount, a merchant text, the merchant key (also URL-encoded), or a
category name. The first case **failed** on the old code: a failed `PUT /api/rules/{key}`
logged its path, `/api/rules/super%20fresh`, so a 500 put the merchant in CloudWatch. The
central error handler now logs `/api/rules/{merchantKey}` (`routeForLog` in
`api/src/error-handler.ts`). The other cases passed at once.

### T093: 001's SC-004 (15 s) with rows covered by rules

`api/scripts/generate-statement.ts` gained `--merchants=A,B,...`: every row's description is
one of the given texts in turn plus a store number (kinds, amounts, and totals unchanged;
`generate-statement.test.ts` checks the four keys, 1,250 rows each, and that the default file
is byte for byte the same). The file: `node api/scripts/generate-statement.ts perf.csv 5000
--merchants="SODA LA ESQUINA,FARMACIA FISCHEL,GASOLINERA DELTA,LIBRERIA LEHMANN"`, 423,145
bytes. Each test user got three rules (Eating out, Health, Fuel, all with one tag), so 3,750
rows (75%) are covered and 1,250 wait (`~/tmp/p002/perf.sh`).

1. First run (`synthetic-p3-002perf`, the Phase 7 code): **`FAILED` after 1.5 s** of worker
   time, "The import stopped before it finished", with `TransactionCanceledException` in the
   worker's log. The 16 row writes in flight all updated the same category and tag rollup
   items; DynamoDB cancelled them with `TransactionConflict` until a row used up R8's 5
   retries. Research R8 was revised first (`revise(implement): batch rule-filed import rows
   by rollup item`, with the class diagram and the 01-S02 sequence), then
   `process-csv-rollups.test.ts` was written against a store that cancels a write touching a
   rollup item another write is changing, refuses writes over 100 items, and cancels a whole
   write on an existing row claim. Both its tests **failed** on the old code (the import
   ended `FAILED`). `processCsv` now groups new rule-filed rows by the rollup items they touch
   and writes up to 49 of them per `TransactWriteItems` with `TransactionService.saveBatch`,
   never runs two writes that share a rollup item at once, and writes a batch refused by a
   row claim again row by row. Four mutations of the new code (no key check, no batching, no
   row-by-row fallback, no 100-item cap) each fail those tests.
2. Second run (`synthetic-p3-002perf2`, cold start): `DONE`, 5,000 imported, 0 row errors,
   totals match. Worker `Duration: 9962.44 ms` (init 358 ms); `DONE` first seen 12.1 s after
   the upload completed (each poll is a 1 s Lambda invoke). 1,250 rows wait in Review; the
   Fuel total for October holds 1,250 transactions.
3. Third run (`synthetic-p3-002perf3`, warm): `DONE`, 5,000 imported, worker 10,592 ms,
   `DONE` seen 12.0 s after the upload.

**SC-004 (15 s) is met** with three quarters of the rows filed by rules: about 10 to 10.6 s of
worker time plus the browser's 2 s poll, about the same as 001's measurement without rules.

### T094: 360 px, states, and accessibility

Checked in the code of `/settings` (`CatalogEditor`), `/transactions` with
`TransactionDialog`, `/review` (`UncategorizedRow`), and `QuickAddTransaction`, against class
diagram 2b rule 8. Each route has `loading.tsx` (a skeleton) and `error.tsx` (an error state
with "Try again"); Settings shows "No tags yet…" and the tag pickers a hint with a link to
Settings when there are no tags. No fixed width wider than 360 px; rows stack below the `sm`
breakpoint. Colours of text on their backgrounds are at least 4.5:1 (secondary `#52514e`,
negative `#b42828`, white on accent `#256abf`); a pressed tag chip shows "✓" as well as its
colour, and `aria-pressed`; every action is a `button`, link, `select`, or form, so it is
reachable by keyboard; `:focus-visible` draws a 2 px outline everywhere. **One failure,
fixed**: the category `select` in each "To categorize" row had only a screen-reader label;
it now has a visible "Category" label (the row's text completes it for screen readers).
Deployed with the rest of the phase. Without a session `/review` answers `307` to
`/sign-in`, and the API `401`.

Still needs a person: the four screens at 360 px in a signed-in browser, including their
loading and error states and a keyboard-only pass.

### T095: quickstart scenarios on the deployed app

Run by invoking `ApiFn` as `synthetic-p3-002q` with one account "BAC dólares" and the BAC
sample imported (`~/tmp/p002/quickstart.sh`), after the Phase 8 deploy:

| Story | Step | Result |
|---|---|---|
| 02-S02a | `GET /api/catalog` | 16 categories, all built-in; no tags ✅ |
| 02-S02a | Add tag University; then `university`; category Groceries | `201`; `409` "You already have a tag called University."; `409` "You already have a category called Groceries." ✅ |
| 02-S06 | `GET /api/review` after the import | 63 waiting, `count` 63, no transfer listed ✅ |
| 02-S06 | File one row as Groceries | `200`, `offerRule: {merchantKey: "sinpe movil promerica"}`; count 63 → 62 ✅ |
| 02-S06 | 20 rows in under 2 minutes (SC-002) | Needs a person; Phase 5's demo records the API timing |
| 02-S02 | A purchase → Eating out + University + Hobby, then remove Hobby | `categorizedBy: "user"`, 2 tags then 1 ✅ |
| 02-S02 | `aws dynamodb get-item` on Aggregates for November | Eating out: 1,250 minor units, 1 transaction; University: the same; Hobby: 0 and 0 after the removal ✅ |
| 02-S05 | Three waiting "SPOTIFY P1/P2/P3" entries; Subscriptions on one; `PUT` the offered rule `spotify p` | `filed: 2` ✅ |
| 02-S03 | Manual entry "SPOTIFY P9" without a category | Subscriptions, `categorizedBy: "rule"`, not waiting ✅ |
| 02-S03 | Manual entry "TIENDA NUEVA" | No category, waiting ✅ |
| 02-S05 | `DTR:inversiones_hapi_VT` → type `transfer`; `PUT` the rule with type `transfer` | `offerRule: {merchantKey: "dtr inversiones hapi vt"}`; rule saved, `filed: 0` (no other waiting row); a later statement row from it arrives as a transfer (Phase 7 table) ✅ |
| 02-S03 | Alert merged into a hand-filed transaction | Needs a real mailbox (the sample alerts fail DKIM on the deployed app); covered by `transaction-service.merge.test.ts` |

Section 2's backfill ran after the first 002 deployment (Phase 5).

`npm run typecheck`: clean. `npx vitest run`: 70 files, 439 tests, all pass. `npx next build`:
succeeds. Deploy: no `AWS::SSM::Parameter`; Data unchanged, Api and Web `UPDATE_COMPLETE`.

### Synthetic data clean-up

After the runs above, every item whose `PK` begins with `USER#synthetic-` was deleted from
the four `FinanceAppP3Data` tables (`~/tmp/p002/cleanup.mjs`: a scan filtered on that
prefix, refusing any other key, then `BatchWriteItem` deletes), and the synthetic users'
objects in the raw-ingest bucket. The users were `synthetic-p3-002`, `-002b`, `-002u5`,
`-002u5b`, `-002perf`, `-002perf2`, `-002perf3`, and `-002q`. No item of any other user
existed; the 16 `GLOBAL` catalog items were kept.

| Table or bucket | Deleted | Left |
|---|---|---|
| `Transactions` items | 10,457 | 0 |
| `Reference` items | 34 | 16 (`GLOBAL` catalog) |
| `Ingestion` items | 10,325 | 0 |
| `Aggregates` items | 32 | 0 |
| raw-ingest objects (`imports/synthetic-…`) | 6 | 0 |

## Diagram check after the merge of `main`

The final analyze (finding M3) noted that the Mermaid blocks changed after T006 were never
parsed again: the R8 revision (`10009b5`), the merge of `main` with feature 001 (`da2a8a7`),
and the merchant-key wording fix (`83a45a8`). On 2026-12-02 every block in `docs/diagrams/`
and `docs/diagrams/sequences/` was parsed with the T006 validator (`mermaid@11` and `jsdom`,
`mermaid.parse` on each block): **62 blocks, 0 failures**.
