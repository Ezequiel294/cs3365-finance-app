# Implementation Plan: Categorization and Rules

**Branch**: `feature/002-categorization-and-rules` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-categorization-and-rules/spec.md`

## Summary

Feature 002 lets a user file each transaction under one category and any number of tags,
files transactions from merchants the user has settled with a rule of their own, keeps
everything else in the review inbox's "To categorize" list, and turns a correction answered
"Always" into a rule that also files that merchant's waiting transactions. It adds the
catalog (sixteen built-in categories seeded at deploy, plus the user's own categories and
tags on a Settings page) and the per-month, per-currency category and tag totals that
features 03 and 04 read.

The approach follows the design and feature 001's plan: categorization runs inside
001's save path (`Normalizer` → `Categorizer` before `TransactionService.save`), edits go
through `TransactionService.update`, and every write adds the category and tag rollup deltas
in the same `TransactWriteItems` (research R1). Two departures from the diagrams are
structural: a second sparse index for the "To categorize" list, because 001's review index
already holds duplicate pairs (R2), and no global rules, because the design seeds none
(spec, Assumptions). Planning found one spec defect: FR-019's "digits are ignored" would make
every BAC bank transfer one merchant, so FR-019 now ignores only runs of up to 5 digits
(R4); the spec also caps tags at 20 (R8) and limits the type to the transaction's direction
(R5).

## Technical Context

**Language/Version**: TypeScript 5 on Node.js 24, as feature 001.

**Primary Dependencies**: 001's (Next.js 16.4, React 19.3, Tailwind CSS 4, Zod, Powertools
event handler and logger, AWS SDK v3 `lib-dynamodb`, `ulid`, `aws-cdk-lib`, `cdk-nextjs`).
New: `custom-resources` from `aws-cdk-lib` (`AwsCustomResource`) for the catalog seed. The
backfill script runs with `tsx`, which is already a dev dependency of `api/` (001 added it
for `api/scripts/generate-statement.ts`). No new runtime library.

**Storage**: DynamoDB. New table `Aggregates` (on-demand, PITR, `RETAIN`); new sparse GSI
**uncategorized** on `Transactions`; new item types `CAT#`, `TAG#`, `RULE#` in `Reference`
and the global `CAT#` items. See [data-model.md](data-model.md).

**Testing**: Vitest with `aws-sdk-client-mock` (001-R16). Unit tests for the normalizer,
categorizer, rollup planner, services, and routers; golden re-imports of the statement
samples with a fixed rule set (SC-004); a scripted accuracy test (SC-003, Clarification 3);
CDK synth assertions. Signed-in scenarios are checked on the deployed app
([quickstart.md](quickstart.md)).

**Target Platform**: AWS `us-east-2` (CloudFront global), phone and desktop browsers down to
360 px.

**Project Type**: Web application: Next.js front end, serverless API, CDK infrastructure
(001's layout).

**Performance Goals**: A category, tag, or type change, including the waiting transactions a
new rule files (up to 100), shows in the row and every total within 1 s (SC-007, R6). 001's
SC-004 (5,000 rows in 10 s) is re-measured with rows covered by rules (R8).

**Constraints**: 001's (AWS services and naming of `docs/aws-environment.md`, no Docker, no
physical names, no `AWS::SSM::Parameter`, integer minor units, no logging of amounts or
merchants). At most 100 items per `TransactWriteItems`, hence at most 20 tags per
transaction (R8). The global catalog is written only at deploy time (constitution VII).

**Scale/Scope**: The team and test accounts; hundreds of transactions a month per user, tens
of rules, a few dozen waiting transactions. 5 user stories; 1 new page (`/settings`) and 3
changed pages (Transactions, Review, the shell's quick-add); 4 new routes
(`GET /api/catalog`, `POST /api/categories`, `POST /api/tags`, `PUT /api/rules/{merchantKey}`),
1 new route on transactions (`PATCH`), and 3 changed routes.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-research | Post-design |
|---|---|---|
| I. Every requirement traces to a 1-pager story | Pass. 5 stories with their IDs; departures recorded in `requirements-changes.md` (Totals by category and tag, Correction scope, Categorization accuracy, Review inbox, Correcting a transaction) | Pass. Planning found three limits the spec lacked (R4 runs of 6 or more digits identify a merchant, R8 at most 20 tags, R5 type within the direction); the spec and `requirements-changes.md` now state them (Same merchant row, and the Classifying spending and Correcting a transaction rows) |
| II. Behavior in the spec, structure in the plan | Pass. Tables, indexes, routes, and AWS resources appear only in plan artifacts | Pass |
| III. The stack and the diagrams are fixed | Pass. No new AWS service: the seed is the architecture's custom resource, `Aggregates` is the architecture's table | Pass, provided the diagram updates below land in this pull request. Client components added: `TransactionDialog`, `CatalogEditor`, the review row's select, `ChipSelect`; all writes go through Server Actions |
| IV. Test-first; each story phase leaves the app working | Pass by plan: each story phase starts with failing tests; the ingestion path keeps its golden tests and adds categorized re-imports | Pass |
| V. Nothing built ahead of need | Pass. Only `CAT` and `TAG` rollups (no `DAY`/`MONTH TOTAL`, no budgets, R1); no Preferences section, no settings routes (R10); no global rules | Pass. The catalog and seed arrive with 02-S02a, the rollups and `PATCH` with 02-S02, the index with 02-S06, rules with 02-S05, the categorizer in the save path with 02-S03 |
| VI. Money is described honestly | Pass. Totals per currency in minor units; `excluded` flows write no rollup and never wait for a category | Pass |
| VII. Secrets and user data stay protected | Pass. Every user item under `USER#<sub>`; the global catalog is written only by the deploy-time seed and read-only to users; no merchant text logged | Pass |

No violations, so Complexity Tracking is empty.

## Diagram updates required in this pull request

Constitution III: these structural decisions differ from, or add to, `docs/diagrams/`, and
every changed Mermaid block must render. They apply on top of feature 001's pending updates
([001 plan](../001-accounts-and-transaction-ingestion/plan.md#diagram-updates-required-in-this-pull-request)).

| Diagram | Change | Source |
|---|---|---|
| `sequences/02-categorization-and-rules.md` | Intro: user rules only. 02-S02: `PATCH` without a client version, rollup deltas per currency and only for `CAT`/`TAG`, `uncatPK` set or removed, `categoryId` cannot be cleared, kind allowed by direction, response `offerRule`. 02-S02a: Settings with Categories and Tags only. 02-S03: `normalize("AUTOMERCADO ESCAZU 042")` → `automercado escazu`; remove the global-rule branch; the rule's kind applies to statement rows and alerts only; no `uncatPK` for an `excluded` flow. 02-S05: `PUT /api/rules/{merchantKey}` files the waiting transactions of that merchant and returns `filed`; toast "Rule saved. Filed {n} more…". 02-S06: query the **uncategorized** index; excluded flows never listed; the emails not understood are 001's `UNPARSED#` entries, not `MSG#` items by status | R1–R6, R10 |
| `sequences/01-accounts-and-ingestion.md` | Restore what 001 removes "for feature 02 to add back": `Normalizer` → `Categorizer` (the user's rules; the rule's kind for statement rows and alerts only) before the duplicate check in 01-S02 and 01-S08b, and before the save in 01-S03 and 01-S05 (a category chosen in the form is kept); the category and tag rollup deltas in the save of 01-S02, 01-S03, 01-S05, 01-S08b, in the 01-S04 merge, and in the 01-S10 delete; `uncatPK` set or removed in each of those writes; 01-S10's row opens `TransactionDialog`, which replaces 001's `TransactionDetailDialog` and keeps its Delete | R1, R2, R3, R7, R10 |
| `sequences/README.md` | Keys: `Aggregates` `MONTH#<yyyy-mm>#CAT#<id>#<currency>` and `#TAG#<id>#<currency>`; `Transactions` GSI **uncategorized** (`uncatPK`, `uncatSK`); `Reference` `RULE#<merchantKey>` user only (drop global `RULE#`). Convention 3: rollups per currency | R1, R2 |
| `class-diagram.md` | §1a: `Transaction` gains `uncatPK`/`uncatSK` (001 already drops `status` and `reviewReason`), `categorizedBy` is `user` or `rule`; `SpendingRollup` gains `currency`, `expenseMinor`/`incomeMinor` replace the USD fields; `Category`/`Tag` without `archived`; `Rule` without `scope`. §3a: `PATCH /api/transactions/{id}` response, `RuleInput` with optional `categoryId` and 20-tag cap. §2a: `ReviewActions.saveRule` returns `{rule, filed}`. §3c: `Keys.month(month, dimension, id, currency)`, `Keys.rule(merchantKey)`; `AggregateRepository.addItems(deltas)` (the read methods arrive with 03 and 04); `TransactionRepository.listUncategorized`; `ReferenceRepository.listRules` and `getRule(userId, merchantKey)`. §4: `TransactionService` uses `Normalizer`, `Categorizer`, and `RollupPlanner` again (001 removes them), gains `fileWaiting` and the conflict retry; `RollupPlanner.plan(oldTxn, newTxn)` without budget arguments until 03, netting deltas per key; `RollupDelta {key, expenseMinor, incomeMinor, count}` (`limitCents` arrives with 03). §5a `processCsv` step 4: `Normalizer` → `Categorizer` again, with the rule set loaded once per import. §5b: `ReviewList.uncategorized` read from the **uncategorized** index. §6: `Categorizer.categorize(ruleSet, merchantKey)` without the global lookup; `Normalizer` keeps runs of 6+ digits; `RuleService.upsert` returns `{rule, filed}`. §2b/§2d: More menu gains Settings; Settings page without Preferences in 002; Transactions page row 4 (`TransactionDialog` with "Filed by" line and type limited by direction); Review copy (rule-saved toast); the wording table of research R10 | R1–R10 |
| `architecture.md` | `Aggregates` holds the category and tag rollups from 002 (no change to the drawing). Global catalog seed note: the custom resource writes the items when the stack is created and whenever the list of items changes, not on every deployment | R1, R9 |

## Project Structure

### Documentation (this feature)

```text
specs/002-categorization-and-rules/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── api.md           # /api/* changes
├── checklists/
│   └── requirements.md  # from /speckit-specify
├── demo.md              # demo steps recorded at the end of each phase
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

Paths are 001's layout ([001 plan](../001-accounts-and-transaction-ingestion/plan.md#source-code-repository-root));
only new and changed files are listed.

```text
shared/
├── schemas/             # + TransactionChanges, RuleInput, NewCatalogEntry; NewTransaction + categoryId, tagIds
├── types.ts             # + Category, Tag, Catalog, Rule, CategorizedBy; Transaction fields
└── kinds.ts             # kinds allowed per direction (research R5)
app/
├── (app)/ReviewNavSlot.tsx  # the shell's nav (001): More menu + Settings; Review badge counts uncategorized
├── (app)/settings/      # page, loading, error, CatalogEditor            (new)
├── (app)/transactions/  # TransactionDialog replaces TransactionDetailDialog; TransactionTable badges
├── (app)/review/        # ReviewInbox: "To categorize" tab and row select
├── (app)/QuickAddTransaction.tsx   # category select and a "More options" tags picker (where 001 built it)
├── ui/                  # + ChipSelect, Disclosure, Badge tones (any 001 did not build)
├── lib/                 # + filing-label.ts ("Filed by …"), remember-prompt.ts (remember wording)
└── actions/             # + catalog.ts; review.ts saveRule (returns {rule, filed}); transactions.ts updateTransaction
api/
├── src/
│   ├── routers/         # + catalog, rules; transactions PATCH; review uncategorized
│   ├── services/        # + CatalogService, RuleService; TransactionService update/fileWaiting,
│   │                    #   rollup deltas in create/save/merge/delete, merged fields (R7); ReviewService list
│   ├── categorize/      # Normalizer, Categorizer, RuleSet                         (new)
│   ├── rollups/         # RollupPlanner, RollupDelta                              (new)
│   ├── ingest/          # IngestPipeline: Normalizer + Categorizer step
│   └── repositories/    # keys.ts + month(), category(), tag(), rule(); AggregateRepository (new);
│                        #   TransactionRepository.listUncategorized; ReferenceRepository catalog and rules
├── scripts/
│   └── backfill-uncategorized.ts   # one-time, after the first 002 deploy (research R2)
└── test/
    ├── unit/            # normalizer, categorizer, rollup planner, services, routers
    ├── golden/          # + categorized re-import of the statement samples (SC-004)
    └── acceptance/      # accuracy.test.ts (SC-003)
infra/
├── lib/data-stack.ts    # + Aggregates table, uncategorized GSI, GlobalCatalogSeed custom resource
├── lib/global-categories.ts   # the sixteen built-in ids and names, read by the seed and its test
├── lib/api-stack.ts     # ApiFn and ImportWorkerFn get the Aggregates table name and grants
└── test/synth.test.ts   # + Aggregates, GSI, seed items; still no AWS::SSM::Parameter
```

**Structure Decision**: 001's layout (`app/`, `shared/`, `api/src/`, `infra/`). The
categorization and rollup classes get their own folders under `api/src/` because ingestion,
manual entry, and the services all call them.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R11, every unknown resolved. The spec changes they led to
  (R4, R5, R8) are made in the spec and `requirements-changes.md`.
- [data-model.md](data-model.md): changed `Transaction`, new `Aggregates`, catalog and rule
  items, states.
- [contracts/api.md](contracts/api.md): the new and changed routes.
- [quickstart.md](quickstart.md): tests, the one-time backfill, and the story scenarios on
  the deployed app.

## Complexity Tracking

No constitution violations to justify.
