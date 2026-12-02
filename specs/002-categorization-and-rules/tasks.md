---

description: "Task list for feature 002: Categorization and Rules"
---

# Tasks: Categorization and Rules

**Input**: Design documents from `/specs/002-categorization-and-rules/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Required. Constitution IV makes tests first non-negotiable: in every story phase the
test tasks come first and MUST fail before that story's implementation tasks run. The
ingestion path keeps its golden tests and gains a categorized re-import of the samples.

**Organization**: Tasks are grouped by user story so each story can be built, tested, and
demonstrated on its own. Story labels map to spec.md: US1 = 02-S02a, US2 = 02-S02, US3 =
02-S06, US4 = 02-S05, US5 = 02-S03. Test tasks name the spec scenarios they cover as
"S<story>.<scenario>" (for example S4.9 = Story 4, scenario 9).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to
- Field rules are cited as `data-model.md Entity.field` (this feature's data model, or
  001's where the entity is 001's and unchanged); wording comes from class diagram 2d and
  research R10 unless the task says otherwise

## Path Conventions

001's layout (001 plan.md): Next.js app at the root (`app/`), shared Zod schemas and types in
`shared/`, API in `api/src/` with tests in `api/test/`, CDK in `infra/`. New folders
`api/src/categorize/` and `api/src/rollups/` (plan.md Project Structure). The quick-add
dialog stays where 001 built it, `app/(app)/QuickAddTransaction.tsx`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Bring the design documents in line with the plan before any code, and confirm
the dev dependency the backfill script runs with.

- [X] T001 [P] Update `docs/diagrams/sequences/02-categorization-and-rules.md` per plan.md "Diagram updates required" (intro, 02-S02, 02-S02a, 02-S03, 02-S05, 02-S06 changes, including 02-S06 reading 001's `UNPARSED#` entries)
- [X] T002 [P] Update `docs/diagrams/sequences/01-accounts-and-ingestion.md` per plan.md: restore `Normalizer` → `Categorizer` and the category and tag rollup deltas in 01-S02, 01-S03, 01-S05, 01-S08b, the rollup deltas in the 01-S04 merge and the 01-S10 delete, and `uncatPK` in each of those writes; 01-S10 opens `TransactionDialog` instead of `TransactionDetailDialog` (research R10)
- [X] T003 [P] Update `docs/diagrams/sequences/README.md`: `Aggregates` keys `MONTH#<yyyy-mm>#CAT#<id>#<currency>` and `#TAG#<id>#<currency>`, the **uncategorized** GSI, `RULE#<merchantKey>` user only, convention 3 rollups per currency (research R1, R2)
- [X] T004 [P] Update `docs/diagrams/class-diagram.md` with every class-diagram item of plan.md "Diagram updates required" (§1a, §2a, §2b, §2d, §3a, §3c, §4, §5a, §5b, §6), including the wording table of research R10
- [X] T005 [P] Update `docs/diagrams/architecture.md`: `Aggregates` holds the category and tag rollups from 002, and the global catalog seed runs when its items change (research R1, R9)
- [X] T006 Parse every Mermaid block changed by T001–T005 with a scratch validator outside the repository (`mermaid@11` and `jsdom` from `https://registry.npmjs.org/`, running `mermaid.parse` on each block) and fix any syntax error (constitution, Definition of Done)
- [X] T007 [P] Confirm `tsx` is in the dev dependencies of `api/package.json` (001 added it for `api/scripts/generate-statement.ts`; plan.md Technical Context, for `api/scripts/backfill-uncategorized.ts`), adding it only if it is missing

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Feature 001's foundation already holds sign-in, the shell, the API skeleton, the
three stacks, and the transaction save path. US1 needs nothing else, so this phase only
confirms that baseline (constitution V).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T008 Confirm feature 001 is done: every task in `specs/001-accounts-and-transaction-ingestion/tasks.md` is checked, `npm test` and `npm run typecheck` pass on this branch, and the 001 stacks are deployed; record the baseline commit in `specs/002-categorization-and-rules/demo.md`

**Checkpoint**: Foundation ready; user story work can begin

---

## Phase 3: User Story 1 - 02-S02a List and create categories and tags (Priority: P1) 🎯 MVP

**Goal**: The catalog every picker reads: sixteen built-in categories seeded at deploy, and
the user's own categories and tags added on a Settings page.

**Independent Test**: Open Settings, see the sixteen built-in categories marked as built in,
add the tag "University" and the category "Hobby cooking", and see both returned by the
catalog for the pickers.

### Tests for User Story 1 ⚠️

> Write these first and make sure they fail.

- [X] T009 [P] [US1] Write `shared/schemas/catalog.test.ts` for `NewCatalogEntry`: trimmed, 1–40 characters, empty or 41 characters refused (S1.5; `data-model.md Category.name`, `Tag.name`)
- [X] T010 [P] [US1] Write `api/test/unit/catalog-service.test.ts`: `list` returns global categories then the user's own, each sorted by name, and the user's tags (FR-004); a category named like a built-in or own category, ignoring case and surrounding spaces, is refused with `ConflictError` naming it (S1.4); a tag named like an own tag is refused the same way (S1.3); new entries get a ULID and `scope: "user"`; a second user's categories and tags are never listed (S1.6, FR-025)
- [X] T011 [P] [US1] Write `api/test/unit/catalog-router.test.ts` against contracts/api.md "Catalog": `GET /api/catalog`, `POST /api/categories`, `POST /api/tags`, status codes, `fields.name` errors and the exact 409 messages
- [X] T012 [P] [US1] Extend `infra/test/synth.test.ts`: the Data stack has a custom resource whose `BatchWriteItem` call writes exactly the sixteen `PK = GLOBAL`, `SK = CAT#<id>` items of class diagram §6 with `scope: "global"` (FR-001), and its role and function have no physical names

### Implementation for User Story 1

- [X] T013 [P] [US1] Add `Category`, `Tag`, `Catalog`, and `CatalogScope` to `shared/types.ts` (`data-model.md Category.id`, `Category.name`, `Category.scope`, `Tag.id`, `Tag.name`, `Tag.scope`)
- [X] T014 [P] [US1] Implement `NewCatalogEntry` in `shared/schemas/catalog.ts` (`data-model.md Category.name`, `Tag.name`)
- [X] T015 [P] [US1] Create `infra/lib/global-categories.ts` with the sixteen ids and names of class diagram §6, the one list the seed and the synth test read (`data-model.md Category.id` global ids)
- [X] T016 [US1] Add the `GlobalCatalogSeed` `AwsCustomResource` to `infra/lib/data-stack.ts`: `BatchWriteItem` of the items of `global-categories.ts` to `Reference` on create and update, with the items as its parameters so a changed list runs it again (research R9)
- [X] T017 [US1] Add `category()`, `tag()`, and `global()` to `api/src/repositories/keys.ts`, and to `api/src/repositories/reference-repository.ts` add `listCategories` (GLOBAL then the user's), `listTags`, `getCategories(userId, ids)` (each id resolved under `GLOBAL` or the user's partition, so built-in ids are valid; research R5), `getTags(userId, ids)` (the user's partition only), `putCategory`, `putTag`
- [X] T018 [US1] Implement `api/src/services/catalog-service.ts` (`list`, `createCategory`, `createTag`, `assertNameFree` comparing trimmed names lower-cased with the `es` locale and sorting with `localeCompare(…, "es")`) per research R9, and register it in `api/src/factory.ts`
- [X] T019 [US1] Implement `api/src/routers/catalog.ts` and mount it in `api/src/handlers/api.ts`
- [X] T020 [P] [US1] Add `Badge` (tones neutral and warning) to `app/ui/` if 001 did not build it (class diagram 2b)
- [X] T021 [US1] Implement `app/actions/catalog.ts` (`listCatalog`, `createCategory`, `createTag`)
- [X] T022 [US1] Build `app/(app)/settings/page.tsx`, `loading.tsx`, `error.tsx`, and `app/(app)/settings/CatalogEditor.tsx` (client) per class diagram 2d "Settings" without the Preferences section (research R10): built-in categories with a "Built-in" badge then own categories, an inline "New category" field; own tags with an inline "New tag" field and the "No tags yet…" text; 409 shown under the field with the typed name kept (S1.1–S1.5)
- [X] T023 [US1] Add Settings under More in `app/(app)/ReviewNavSlot.tsx`, where 001 builds the shell's More menu for `app/(app)/layout.tsx`
- [X] T024 [US1] Build, run all tests, deploy, run the 02-S02a scenarios of quickstart.md, and record the demo steps in `specs/002-categorization-and-rules/demo.md`

**Checkpoint**: The catalog exists on the deployed app

---

## Phase 4: User Story 2 - 02-S02 Give a transaction a category and tags (Priority: P1)

**Goal**: File any transaction by hand under one category and up to 20 tags, change its type
within its direction, and keep the category and tag totals right through every write.

**Independent Test**: Open a ₡14,000 supermarket purchase, set category Groceries and tag
University, see both on the row, and check that the month's colones totals for Groceries and
for University each grew by ₡14,000.

### Tests for User Story 2 ⚠️

- [X] T025 [P] [US2] Extend `shared/schemas/transaction.test.ts`: `TransactionChanges` needs at least one field, refuses `categoryId: null`, more than 20 or repeated tags; `NewTransaction` accepts `categoryId` and up to 20 `tagIds` (`data-model.md Transaction.categoryId`, `Transaction.tagIds`, `Transaction.kind`)
- [X] T026 [P] [US2] Write `shared/kinds.test.ts`: the kinds allowed for `out` and for `in` per data-model.md "Kinds per direction" (S4.10)
- [X] T027 [P] [US2] Write `api/test/unit/rollups/rollup-planner.test.ts`: `expense` adds to `expenseMinor`, `refund` subtracts, `income` adds to `incomeMinor`, `excluded` writes nothing; one `CAT` key and one `TAG` key per tag, per month and currency; no `CAT` key without a category; a category change moves the amount; a kind change into and out of `excluded`; netting: a tag change with the category unchanged and a merge of two sides with the same keys give one delta per key, zero-net keys dropped (S2.3, S2.5; research R1; FR-010, FR-011, FR-026)
- [X] T028 [P] [US2] Write `api/test/unit/transaction-service.update.test.ts`: category and tags set independently (S2.1, S2.2); category change moves every total (S2.3); `categorizedBy` becomes `user` when the category changes, and changed fields join `userSetFields`; `categoryId` cannot be removed once set (S2.8); a kind outside the direction is refused (S4.10); an unknown or another user's category or tag is refused and nothing changes (S2.7); a failed version condition re-reads and applies the changes once, a second failure is `ConflictError`, a missing item `NotFoundError` (spec Edge Cases); a `TransactionConflict` cancellation is retried up to 5 times; the transaction and its netted rollup deltas are one `transactWrite`; the amount and currency never change (FR-026); a built-in category id such as `groceries` is accepted; the response has `offerRule: null`
- [X] T029 [P] [US2] Extend `api/test/unit/transaction-service.create.test.ts`: a manual entry with `categoryId` and `tagIds` is saved with `categorizedBy = "user"`, both fields in `userSetFields`, and its rollup deltas in the same write (S2.6); without a category it writes no `CAT` delta
- [X] T030 [P] [US2] Extend `api/test/unit/transaction-service.delete.test.ts`: deleting a categorized, tagged transaction subtracts its contribution in the same write (research R7)
- [X] T031 [P] [US2] Extend `api/test/unit/transaction-service.merge.test.ts` with the merged-field rules of research R7: a category, tags, or kind set by hand on either side wins (S5.3, FR-022); otherwise the side with a category, the kept side's tags then the other side's up to 20 (two sides of 20 different tags merge to 20), and 001's kind rule; the write nets both sides' rollups
- [X] T032 [P] [US2] Extend `api/test/unit/transactions-router.test.ts` with `PATCH /api/transactions/{id}` per contracts/api.md "Transactions": every 400 `fields` message, 404, 409, and the `{transaction, offerRule}` body
- [X] T033 [P] [US2] Write `app/lib/filing-label.test.ts`: "Filed by you" for `categorizedBy = "user"`, "Needs a category" with no category (FR-005, FR-009, FR-024)
- [X] T034 [P] [US2] Extend `infra/test/synth.test.ts`: `Aggregates` table on-demand, PITR, `RETAIN`, no physical name; `ApiFn` and `ImportWorkerFn` get its name and read/write access

### Implementation for User Story 2

- [X] T035 [P] [US2] Add `CategorizedBy` and the new `Transaction` fields to `shared/types.ts` (`data-model.md Transaction.categoryId`, `Transaction.tagIds`, `Transaction.categorizedBy`, `Transaction.merchantKey`)
- [X] T036 [P] [US2] Implement `shared/kinds.ts` (kinds per direction, data-model.md "Kinds per direction")
- [X] T037 [US2] Add `TransactionChanges` and the `NewTransaction` additions to `shared/schemas/transaction.ts` (`data-model.md Transaction.categoryId`: required to stay set once set; `Transaction.tagIds`; `Transaction.kind`: one of `shared/kinds.ts` for the direction, checked in the service because the direction is not in the request)
- [X] T038 [US2] Add the `Aggregates` table to `infra/lib/data-stack.ts` and pass its name and grants to `ApiFn` and `ImportWorkerFn` in `infra/lib/api-stack.ts`; add `aggregatesTable` to `api/src/config.ts`
- [X] T039 [US2] Add `month(month, dimension, id, currency)` to `api/src/repositories/keys.ts` and implement `api/src/repositories/aggregate-repository.ts` with `addItems(deltas)` returning one `ADD` `TransactItem` per key (`data-model.md SpendingRollup.month`, `SpendingRollup.dimension`, `SpendingRollup.dimensionId`, `SpendingRollup.currency`, `SpendingRollup.expenseMinor`, `SpendingRollup.incomeMinor`, `SpendingRollup.count`)
- [X] T040 [US2] Implement `api/src/rollups/rollup-planner.ts` (`RollupPlanner.plan(old, new)` and `RollupDelta`), netting per key (research R1)
- [X] T041 [US2] In `api/src/services/transaction-service.ts`, route every write (create, save, merge, delete) through one `write(old, new, extraItems)` that adds the planner's deltas to the `transactWrite` and retries `TransactionConflict` cancellations up to 5 times with 25–400 ms jittered backoff (research R8); `create` accepts `categoryId` and `tagIds` (`data-model.md Transaction.userSetFields`, `Transaction.categorizedBy`)
- [X] T042 [US2] Implement `TransactionService.update(userId, id, changes, "user")` in `api/src/services/transaction-service.ts` per research R5 (validation against the catalog through `ReferenceRepository.getCategories`/`getTags`, version re-read once, `userSetFields`, `categorizedBy`), returning `{transaction, offerRule: null}` (US4 sets `offerRule`)
- [X] T043 [US2] Apply the merged-field rules of research R7 in `TransactionService.merge` in `api/src/services/transaction-service.ts`, with the merged tags capped at 20 (`data-model.md Transaction.tagIds`)
- [X] T044 [US2] Add `PATCH /api/transactions/{id}` to `api/src/routers/transactions.ts`, and `updateTransaction` to `app/actions/transactions.ts`; `createTransaction` passes `categoryId` and `tagIds`
- [X] T045 [P] [US2] Add `ChipSelect` and `Disclosure` to `app/ui/` if 001 did not build them (class diagram 2b)
- [X] T046 [P] [US2] Implement `app/lib/filing-label.ts`
- [X] T047 [US2] Replace `app/(app)/transactions/TransactionDetailDialog.tsx` with `app/(app)/transactions/TransactionDialog.tsx` (client): category select of the catalog with no empty choice once set, tags `ChipSelect` (at most 20), type select limited to the transaction's direction with the type labels of class diagram 2d, the filing line of `filing-label.ts`, 001's read-only fields and Delete; errors under the fields; the row updates without a reload (S2.1–S2.4, S2.8, S4.10, FR-007)
- [X] T048 [US2] Show the category badge, or the warning-tone "Needs a category" badge, and every tag badge on each row of `app/(app)/transactions/TransactionTable.tsx`, and load the catalog in `app/(app)/transactions/page.tsx` (FR-009)
- [X] T049 [US2] Add the category select ("Choose automatically" by default) and a "More options" `Disclosure` holding a tags `ChipSelect` to `app/(app)/QuickAddTransaction.tsx` (S2.6, FR-008, research R10)
- [X] T050 [US2] Build, run all tests, deploy, run the 02-S02 scenarios of quickstart.md including the totals read, measure SC-007 (a category change shown in the row within 1 s), check SC-008 (a new user with one account files a transaction using only the built-in categories, with nothing else configured), and record the demo steps and the measurement in `specs/002-categorization-and-rules/demo.md`

**Checkpoint**: Transactions can be filed by hand, and the category and tag totals stay right

---

## Phase 5: User Story 3 - 02-S06 Clear the uncategorized transactions in one sitting (Priority: P2)

**Goal**: Every counted transaction without a category waits in the review inbox's "To
categorize" list, reachable from every page, and is filed from its row.

**Independent Test**: With three uncategorized purchases, open Review from the navigation,
see "To categorize (3)", choose a category in each row, and see the count fall to zero and
"All caught up" appear.

### Tests for User Story 3 ⚠️

- [X] T051 [P] [US3] Write `api/test/unit/transaction-service.uncategorized.test.ts`: `uncatPK`/`uncatSK` are set on create, save, update, and merge exactly while there is no category and the flow is not `excluded`, and removed otherwise; a kind change to `transfer` or `card_payment` removes them, back to a counted kind sets them again (S3.5, S3.6, FR-013; `data-model.md Transaction.uncatPK`, `Transaction.uncatSK`); after every filing, deletion, merge, and import case of this file, the transactions carrying the keys are exactly the ones the review list would show, so the count always equals the rows (SC-006)
- [X] T052 [P] [US3] Write `api/test/unit/review-service.list.test.ts`: `list` returns `uncategorized` newest first from the index, and `count` = uncategorized + duplicates + unparsed (S3.2, SC-006); a deleted transaction is no longer listed
- [X] T053 [P] [US3] Extend `api/test/unit/review-router.test.ts`: `GET /api/review` body per contracts/api.md "Review inbox"
- [X] T054 [P] [US3] Write `api/test/unit/backfill-uncategorized.test.ts`: the script sets `uncatPK` and `uncatSK` (not `merchantKey`) only on items with no `categoryId` and a counted flow, conditionally on `categoryId` being absent, and a second run changes nothing (research R2)
- [X] T055 [P] [US3] Extend `infra/test/synth.test.ts`: `Transactions` has the GSI **uncategorized** with keys `uncatPK` and `uncatSK` and projection ALL

### Implementation for User Story 3

- [X] T056 [US3] Add the **uncategorized** GSI to the `Transactions` table in `infra/lib/data-stack.ts` (research R2)
- [X] T057 [US3] Set or remove `uncatPK`/`uncatSK` in `TransactionService.write` in `api/src/services/transaction-service.ts` (`data-model.md Transaction.uncatPK`, `Transaction.uncatSK`), and add `listUncategorized(userId)` (newest first) to `api/src/repositories/transaction-repository.ts`
- [X] T058 [US3] Return `uncategorized` and the new `count` from `ReviewService.list` in `api/src/services/review-service.ts` and from `GET /api/review` in `api/src/routers/review.ts`; update `listReview` in `app/actions/review.ts`
- [X] T059 [US3] Add the "To categorize ({n})" tab, first in the tab order, to `app/(app)/review/ReviewInbox.tsx` and `app/(app)/review/page.tsx` (the page also loads the catalog with `listCatalog`, class diagram 2d): one row per waiting transaction with merchant, date, account, amount, and a category select that files it at once through `updateTransaction`; the row leaves, the tab count and the shell's badge go down, toast "Filed under {category}." (S3.2–S3.4, FR-015)
- [X] T060 [US3] Make the Review badge in `app/(app)/ReviewNavSlot.tsx` (the shell's navigation, streamed into `app/(app)/layout.tsx`) show the new `count`, so it includes waiting transactions (S3.1, FR-014)
- [X] T061 [US3] Implement `api/scripts/backfill-uncategorized.ts` (`--table <name>`, scan, conditional updates of the index keys only) per research R2; it uses `shared/money.ts` `flow()` and no normalizer
- [X] T062 [US3] Build, run all tests, deploy, run `api/scripts/backfill-uncategorized.ts` as quickstart.md §2 says, run the 02-S06 scenarios of quickstart.md including the timed SC-002 check and SC-001 (filing a row is one choice, with no typing), and record the demo steps and the time in `specs/002-categorization-and-rules/demo.md`

**Checkpoint**: Uncategorized transactions wait in Review and are cleared from one list

---

## Phase 6: User Story 4 - 02-S05 Correct a categorization and have it remembered (Priority: P2)

**Goal**: A correction answered "Always" saves one rule for the merchant, which files that
merchant's waiting transactions at once and every later one.

**Independent Test**: Change a Spotify charge to Subscriptions, choose "Always", then record
another Spotify charge and see it filed as Subscriptions without entering the review inbox.

### Tests for User Story 4 ⚠️

- [X] T063 [P] [US4] Write `api/test/unit/categorize/normalizer.test.ts` with the examples of research R4: `AUTOMERCADO ESCAZU 042` and `Automercado  Escazu 17` → `automercado escazu`; `AUTOMERCADO CURRIDABAT 11` → `automercado curridabat`; `TEF A : 987654321` and `TEF A : 123456781` stay different; `CD SINPE 213585__` → `cd sinpe 213585`; accents kept; text with no letters or long digit runs → no key (S4.8, FR-019)
- [X] T064 [P] [US4] Write `shared/schemas/rule.test.ts` for `RuleInput`: at least one of `categoryId` and `kind`, at most 20 tags (`data-model.md Rule.categoryId`, `Rule.tagIds`, `Rule.kind`)
- [X] T065 [P] [US4] Write `api/test/unit/rule-service.test.ts`: a key that is not in normalized form is refused (`data-model.md Rule.merchantKey`); unknown or another user's ids are refused; `upsert` replaces an existing rule, leaving one per merchant (S4.3, S4.4); it calls `fileWaiting` and returns `{rule, filed}`
- [X] T066 [P] [US4] Write `api/test/unit/transaction-service.file-waiting.test.ts`: only waiting transactions of that merchant are read and filed, computing `merchantKey` from `merchantRaw` when it is missing; filed transactions keep their category (S4.7, FR-018); a rule with a category files all of them with `categorizedBy = "rule"`, keeping tags set by hand, and `filed` counts them (S4.9); a type-only rule changes the kind only where there is no `manual` source and no hand-set kind, and `filed` counts only those whose new kind is not counted (research R6); chunks stay at or under 100 items with a rule of 20 tags across months and currencies; a failed chunk is retried once from a fresh read; filed transactions keep their amount and currency (FR-026)
- [X] T067 [P] [US4] Extend `api/test/unit/transaction-service.update.test.ts`: `offerRule` is `{merchantKey}` when the category or kind changed and the transaction has a merchant, and `null` when only tags changed or there is no merchant (S4.1, S4.2, S4.6, FR-016, spec Edge Cases); `merchantKey` is written on create, save, and merge
- [X] T068 [P] [US4] Write `api/test/unit/rules-router.test.ts` against contracts/api.md "Rules"
- [X] T069 [P] [US4] Write `app/lib/remember-prompt.test.ts`: the three remember questions and the three rule-saved toasts of research R10, with `{merchant}` the transaction's `merchantRaw`

### Implementation for User Story 4

- [X] T070 [P] [US4] Implement `api/src/categorize/normalizer.ts` per research R4, and write `merchantKey` on every create, save, and merge in `api/src/services/transaction-service.ts` (`data-model.md Transaction.merchantKey`)
- [X] T071 [P] [US4] Add `Rule` to `shared/types.ts` and `RuleInput` to `shared/schemas/rule.ts` (`data-model.md Rule.merchantKey`, `Rule.categoryId`, `Rule.tagIds`, `Rule.kind`, `Rule.updatedAt`)
- [X] T072 [US4] Add `rule()` to `api/src/repositories/keys.ts` and `getRule(userId, merchantKey)`, `listRules(userId)`, `putRule(userId, rule)` to `api/src/repositories/reference-repository.ts`
- [X] T073 [US4] Implement `TransactionService.fileWaiting(userId, rule)` in `api/src/services/transaction-service.ts` per research R6 (chunks filled by item count, version re-read once per chunk), and set `offerRule` in `update`
- [X] T074 [US4] Implement `api/src/services/rule-service.ts` (`upsert` → `putRule` → `fileWaiting`) and register it in `api/src/factory.ts`
- [X] T075 [US4] Implement `api/src/routers/rules.ts` (`PUT /api/rules/{merchantKey}`, URL-decoded key) and mount it in `api/src/handlers/api.ts`
- [X] T076 [US4] Add `saveRule(merchantKey, categoryId, tagIds, kind)` returning `{rule, filed}` to `app/actions/review.ts` (class diagram 2a `ReviewActions`), and implement `app/lib/remember-prompt.ts`
- [X] T077 [US4] After a save whose response has `offerRule`, ask the remember question in `app/(app)/transactions/TransactionDialog.tsx` with "Always" and "Only this one"; "Always" calls `saveRule` with the transaction's category, tags, and the kind if it changed, then shows the rule-saved toast; "Only this one" closes the dialog (S4.1–S4.4, S4.6)
- [X] T078 [US4] Add the toast action "Always file {merchant} this way" to the "Filed under {category}." toast in `app/(app)/review/ReviewInbox.tsx`, giving 001's `app/ui/Toast.tsx` an optional action button (class diagram 2b `Toast`); it calls `saveRule`, shows the rule-saved toast with `filed`, and reloads the review list and the counts from the server, because rows saved before 002 carry no `merchantKey` the browser could match (S4.5, S4.9)
- [X] T079 [US4] Build, run all tests, deploy, run the 02-S05 scenarios of quickstart.md (including the `DTR:inversiones_hapi_VT` type change), measure SC-007 for a rule that files waiting transactions, and record the demo steps and the measurement in `specs/002-categorization-and-rules/demo.md`

**Checkpoint**: Corrections can be remembered, and remembered merchants leave Review

---

## Phase 7: User Story 5 - 02-S03 Have transactions categorized automatically (Priority: P2)

**Goal**: Every new transaction from a merchant the user has a rule for is filed by that rule
on any route; everything else waits; nothing set by hand is ever changed.

**Independent Test**: With a rule saved from an "AUTOMERCADO ESCAZU" charge, import or enter a
purchase at "AUTOMERCADO ESCAZU 042" and see it filed as Groceries outside the review inbox,
showing which rule filed it; enter a purchase at an unknown merchant and see it in the review
inbox.

### Tests for User Story 5 ⚠️

- [x] T080 [P] [US5] Write `api/test/unit/categorize/categorizer.test.ts`: a rule for the key gives its category, tags, and kind with `categorizedBy = "rule"`; no rule gives no category and no fallback, including "Other" (S5.2, FR-021); the same input and rules give the same result every time (S5.4, FR-023); there is no global lookup (S5.6); one rule covers the same merchant in a CRC and a USD transaction, each keeping its currency (spec Edge Cases)
- [x] T081 [P] [US5] Extend `api/test/unit/transaction-service.create.test.ts`: with "Choose automatically" the user's rule files a manual entry with its category and tags, but the kind stays the form's (S5.1, FR-020); tags set by hand stay when the rule supplies the category; no rule → waiting
- [x] T082 [P] [US5] Extend `api/test/unit/ingest/process-csv.test.ts`: the user's rules are loaded with one query per import, keyed by the importing user only, so another user's rule for the same merchant is never applied (FR-025); a covered row gets the rule's category, tags, and kind and is not waiting; an uncovered row is waiting; the categorization happens before the duplicate check (research R3)
- [x] T083 [P] [US5] Extend `api/test/unit/ingest/process-email.test.ts`: an alert from a covered merchant is filed by the rule, including its kind; an uncovered one is waiting (S5.1); the rule is read for the connection's user only (FR-025)
- [x] T084 [P] [US5] Write `api/test/golden/categorized-reimport.test.ts`: run `bac-statement-usd.csv` and `bn-statement-usd.csv` through the CSV pipeline twice with the same fixed rule set (mocked store) and assert identical categories, tags, and kinds, and that the 58 BAC transfers are never waiting (SC-004, S3.6)
- [x] T085 [P] [US5] Write `api/test/acceptance/accuracy.test.ts`: 30 merchants with varying case, padding, and store numbers, one correction each answered "Always", then 3 new transactions per merchant; at least 80% get the expected category (SC-003, research R11); add the `accuracy` filter to the root `test` script if Vitest needs it
- [x] T086 [P] [US5] Extend `app/lib/filing-label.test.ts`: "Filed by your rule for {merchant}" for `categorizedBy = "rule"` (S5.5, FR-024)

### Implementation for User Story 5

- [x] T087 [P] [US5] Implement `api/src/categorize/rule-set.ts` (the user's rules by key) and `api/src/categorize/categorizer.ts` (`categorize(ruleSet, merchantKey)`, no global rules) per research R3 (`data-model.md Rule.kind` applies to statement rows and alerts only)
- [x] T088 [US5] In `api/src/ingest/ingest-pipeline.ts`, run `Normalizer` → `Categorizer` after `KindResolver` and before `DuplicateMatcher` in `processCsv` (rules loaded once per import with `listRules`) and in `processEmail` (one `getRule`), replacing the kind with the rule's when it has one
- [x] T089 [US5] In `TransactionService.create` in `api/src/services/transaction-service.ts`, look up the user's rule when no category was chosen, apply its category and tags but not its kind, and keep tags set by hand
- [x] T090 [US5] Add the "Filed by your rule for {merchant}" case to `app/lib/filing-label.ts`
- [x] T091 [US5] Build, run all tests, deploy, run the 02-S03 scenarios of quickstart.md, and record the demo steps in `specs/002-categorization-and-rules/demo.md`

**Checkpoint**: All user stories work on the deployed app

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Checks that span every story

- [x] T092 [P] Extend `api/test/unit/logging.test.ts`: a category edit, a rule save with filing, a catalog create, and a categorized import never log an amount, merchant text, merchant key, or category name tied to a merchant (constitution VII)
- [x] T093 [P] Re-measure 001's SC-004: add an option to `api/scripts/generate-statement.ts` that repeats a few merchant texts across the 5,000 rows, save rules for those merchants for the test user so at least half the rows are covered, upload the file, and record whether it is still within 15 s in `specs/002-categorization-and-rules/demo.md` (research R8); if it is not, record the time and revise research R8 in a `revise(implement)` commit before changing the code
- [x] T094 Check `/settings`, `/transactions` with `TransactionDialog`, `/review`, and the quick-add dialog at 360 px wide, their loading, empty, and error states, and class diagram 2b rule 8 (contrast, nothing told by colour alone, visible labels and focus, keyboard reachability); fix what fails in the page's own files
- [x] T095 Run every scenario of `specs/002-categorization-and-rules/quickstart.md` on the deployed app and record the results in `specs/002-categorization-and-rules/demo.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Depends on feature 001's diagram updates (001 T001–T006). T001–T006
  come before any code, so the code never goes beyond the design (`process.md` §7)
- **Foundational (Phase 2)**: Depends on Setup and on feature 001 being done; blocks every
  story
- **User stories (Phases 3–7)**: In priority order; each depends on the phases noted below
- **Polish (Phase 8)**: Depends on every story

### User Story Dependencies

- **US1 (02-S02a)**: After Foundational. No story dependencies
- **US2 (02-S02)**: Needs US1 (the catalog to pick from and validate against)
- **US3 (02-S06)**: Needs US2 (`TransactionService.write`, `PATCH`, the review row files
  through it)
- **US4 (02-S05)**: Needs US2 (`update`) and US3 (the uncategorized index that `fileWaiting`
  reads, and the review toast)
- **US5 (02-S03)**: Needs US4 (rules and the normalizer)

### Within Each User Story

- Tests first, and they fail before implementation
- Shared types and schemas → infrastructure → repositories → services → routers → Server
  Actions → pages
- The phase ends with build, all tests, deploy, and the demo record

### Parallel Opportunities

- T001–T005 (one diagram each), T007
- US1: tests T009–T012; then T013–T015 and T020
- US2: tests T025–T034; then T035–T036, T045–T046
- US3: tests T051–T055
- US4: tests T063–T069; then T070–T071
- US5: tests T080–T086; then T087
- The two team members can split US2's back end (T037–T044) from its front end (T045–T049)
  once T035–T036 are done

---

## Parallel Example: User Story 2

```bash
# All US2 tests together:
Task: "shared/schemas/transaction.test.ts"     Task: "shared/kinds.test.ts"
Task: "rollups/rollup-planner.test.ts"         Task: "transaction-service.update.test.ts"
Task: "transaction-service.create.test.ts"     Task: "transaction-service.delete.test.ts"
Task: "transaction-service.merge.test.ts"      Task: "transactions-router.test.ts"
Task: "app/lib/filing-label.test.ts"           Task: "infra/test/synth.test.ts additions"

# Then the independent building blocks:
Task: "shared/types.ts additions"   Task: "shared/kinds.ts"
Task: "app/ui ChipSelect, Disclosure"   Task: "app/lib/filing-label.ts"
```

---

## Implementation Strategy

### MVP First

1. Setup (diagrams first) and the Foundational check
2. US1: the catalog and the Settings page
3. US2: filing by hand with correct totals. **Stop and validate**: with US1 and US2 a user
   can already file every transaction and both totals stay right

### Incremental Delivery

1. US3: the "To categorize" list → deploy and demo
2. US4: remembered corrections → deploy and demo
3. US5: automatic filing on every route → deploy and demo
4. Polish

### Two-Person Strategy

- Person A: back end of each story (schemas, repositories, services, routers, pipeline)
- Person B: front end of each story (Server Actions, pages, dialogs) and the diagram updates
  of Setup
- Both meet at each phase's demo task

---

## Notes

- [P] tasks touch different files and do not depend on incomplete tasks
- Every story phase leaves the app building, every test passing, and the demo recorded
- If a task shows that spec.md, plan.md, or this file is wrong, fix the artifact in a
  `revise(implement)` commit before the code goes beyond it (`process.md` §7)
- Commit after each task or logical group; the raw output of `/speckit-implement` is
  committed per phase as `speckit(implement): …` (`process.md` §3)

## Phase 9: Convergence

- [ ] T096 Delete the unused `TransactionService.save()` in `api/src/services/transaction-service.ts`, or route it through `write()` with `setMerchantKey` and `setIndexKeys`, so no write path skips the category and tag rollups per plan: R1 (unrequested)
- [ ] T097 Show an error state in the quick-add category and tag pickers when the catalog fails to load (`app/(app)/QuickAddSlot.tsx`), instead of an empty list per FR-004 (partial)
- [ ] T098 Measure `PATCH /api/transactions/{id}` with a large partition and, if it exceeds 1 s, look the transaction up by its key instead of reading every `TXN#` item in `TransactionRepository.get` per SC-007 (partial)
- [ ] T099 Reset the "To categorize" row's category select when filing fails, so the same category can be chosen again, in `app/(app)/review/UncategorizedRow.tsx` per US3/AC3 (partial)
- [ ] T100 Name the category in the remember question when a type correction saves a rule that also carries the transaction's category, or save only the type, in `TransactionDialog` and `app/lib/remember-prompt.ts` per US4/AC6 (partial)
- [ ] T101 Apply a type-only rule's tags on every route (import, alert, waiting rows, manual entry), or stop saving tags on a rule without a category and record the choice in research R3/R6, per Story 5 AC1 and the spec's tag Edge Case (partial)
- [ ] T102 Compute the rollup items a merge locks during an import from the merged transaction (`RollupPlanner.plan(existing, merged)`), so a merge across a month end never shares an unlocked item, in `api/src/ingest/ingest-pipeline.ts` per plan: R8 (partial)
