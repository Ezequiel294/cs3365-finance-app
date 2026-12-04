---

description: "Task list for feature 006: Security and Data Control"
---

# Tasks: Security and Data Control

**Input**: Design documents from `/specs/006-security-and-data-control/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Required. Constitution IV makes tests first non-negotiable: in the story phase the
test tasks come first and MUST fail before the story's implementation tasks run. S3 and
DynamoDB are mocked with `aws-sdk-client-mock` (001-R16); no test touches AWS.

**Organization**: One user story, US1 = 06-S02. Test tasks name the spec scenarios they cover
as "S1.<scenario>" (for example S1.5 = Story 1, scenario 5), and the edge cases as "EC".

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to
- Field rules are cited as `data-model.md <heading> Entity.field`; wording comes from
  contracts/api.md "Wording" unless the task says otherwise

## Path Conventions

001's layout (001 plan.md): Next.js app at the root (`app/`), shared types in `shared/`, API
in `api/src/` with tests in `api/test/`, CDK in `infra/`. App tests run in 001's `app/lib`
Vitest project (plan.md Structure Decision).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Bring the design documents in line with the plan before any code
(`process.md` §5, §7).

- [X] T001 [P] Rewrite the intro and the 06-S02 diagram of `docs/diagrams/sequences/06-security-and-data-control.md` per plan.md "Diagram updates required": the page reads `GET /api/connections` and `GET /api/connections/gmail/emails` in parallel and shows the held count; the ConfirmDialog states the count; `revoke` is the `TransactWriteItems` (delete `TOKEN#hash`, `CONN#` `REVOKED`) followed by `purgeHeldEmails` (`ListObjectsV2`, `DeleteObjects`, query and `BatchWriteItem` delete of `UNPARSED#`); `200 {deleted, left}`; an `alt` for `left > 0` with "Delete them now" (`DELETE /api/connections/gmail/emails`); the old token's `401` read with `ConsistentRead`; the consequence is no longer only "Imported transactions stay."
- [X] T002 [P] Update `docs/diagrams/sequences/README.md`: the 06-S02 row title, and the `S3 raw-ingest` participant row ("`raw/<userId>/` is listed and deleted on Disconnect") per plan.md
- [X] T003 [P] Update `docs/diagrams/class-diagram.md` with every class-diagram item of plan.md "Diagram updates required": §2d Connections (sections and the wording table of contracts/api.md), §3a (`ConnectionsRouter` routes), §3c (`DynamoStore.get` options and `batchDelete`, `RawObjectStore.listRawEmails` and `deleteObjects`, `IngestionRepository.deleteUnparsedAll`, `getToken` with `ConsistentRead`), §5b (`ConnectionService.heldEmails`, `purgeHeldEmails`, `revoke` returning `PurgeResult`, classes `HeldEmails` and `PurgeResult`, `ConnectionService --> RawObjectStore`, the `revoke` and `ReviewService.retry` notes), the error hierarchy (`MissingObjectError`), and the paragraph on module 06 under the table of contents
- [X] T004 [P] Update `docs/diagrams/architecture.md`: the `apifn → s3raw` label ("list and delete raw/ on Disconnect"), "SSE-S3 (AES-256)" in the `raw-ingest` box, and a Data stack note that the tables use DynamoDB's default AES-256 encryption with no KMS key (research R8)
- [X] T005 Parse every Mermaid block changed by T001–T004 in `docs/diagrams/` with a scratch validator outside the repository (`mermaid@11` and `jsdom` from `https://registry.npmjs.org/`, running `mermaid.parse` on each block) and fix any syntax error (constitution, Definition of Done)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Feature 001 already holds the Gmail connection, its key, the Connections page,
the review inbox, and the `raw-ingest` bucket. US1 needs nothing else built first, so this
phase only confirms that baseline (constitution V).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T006 Confirm feature 005's baseline: `npm test` and `npm run typecheck` pass on this branch, and the 005 stacks are deployed; record the baseline commit in `specs/006-security-and-data-control/demo.md`, and record there that 005's open T045a (superseded by its T048) and T046 (the BCCR terms of use, for a person) are known and outside 006, since neither touches what US1 builds on

**Checkpoint**: Foundation ready; user story work can begin

---

## Phase 3: User Story 1 - 06-S02 See what the product can access and withdraw it (Priority: P1) 🎯 MVP

**Goal**: One Connections page listing the Gmail connection, statement import, manual entry,
and what the app doesn't have, with what each reads and keeps and the held alert emails;
a Disconnect that refuses the key first and then deletes every held email, reporting what is
left; "Delete them now" whenever emails are held; and the data-protection checks of FR-013
and FR-014.

**Independent Test**: With a working Gmail connection, one imported statement, and an email
waiting under "Emails not understood", open Connections and see the three ways in, what each
reads and keeps, and "Holds {n} alert emails, the oldest from {date}"; choose Disconnect, read
that {n} emails will be deleted and what stays, confirm, and see the connection under Past
connections with today's date and "Holds no alert emails"; then send an alert with the old
key and get `401`, while a statement import and a manual entry still work (quickstart.md §3).

### Tests for User Story 1 ⚠️

> Write these first, and see each one fail before the phase's implementation tasks run
> (constitution IV). Where 001 already meets a scenario (for example, a revoked key gets
> `401`), a new test would pass at once, so prove it can fail instead: in a scratch change,
> break the code path it guards (for example, skip the token delete), run the test and see it
> fail, revert the scratch change, and record in the task's commit which break made it fail.

- [X] T007 [P] [US1] Write `api/test/unit/dynamo-store.test.ts` (new): `get(table, key, {consistent: true})` sends `ConsistentRead: true` and `get(table, key)` does not; `batchDelete(table, keys)` sends `BatchWriteItem` delete requests in batches of 25, retries the unprocessed items once, and returns the keys still unprocessed (research R2, R5)
- [X] T008 [P] [US1] Write `api/test/unit/raw-object-store.test.ts` (new): `listRawEmails(userId)` lists only the prefix `raw/<userId>/`, follows every continuation token, and returns each key with its `LastModified`; `deleteObjects(keys)` sends `DeleteObjects` with `Quiet: true` in batches of 1,000 and returns the keys of the response's `Errors`; `getObject` of a missing key throws `MissingObjectError` (S3 `NoSuchKey`) (research R1, R2; `data-model.md` "Stored items it touches", raw email). Since every read of the bucket now throws it, extend `api/test/unit/ingest/process-csv.test.ts` so a missing CSV still marks the import failed with 001's message, and `api/test/unit/ingest-router.test.ts` so an incoming email whose object vanished before it was read still answers `5xx` with its message claim released (research R3)
- [X] T009 [P] [US1] Extend `api/test/unit/ingestion-repository.test.ts`: `getToken` reads with `ConsistentRead` (S1.6, FR-008, SC-001; research R5); `deleteUnparsedAll(userId)` queries every `UNPARSED#` item of the user's partition, including one without a reason, deletes them through `batchDelete`, returns how many are left, and never touches `MSG#` or another partition (S1.5, FR-007; research R2)
- [X] T010 [P] [US1] Extend `api/test/unit/connection-service.test.ts` with a fake connection store and a fake raw store: `revoke` writes the token delete and `revoked` status before any bucket call (FR-007a); then lists `raw/<userId>/`, deletes every object regardless of age, deletes the `UNPARSED#` entries, and returns `{deleted, left: 0}`, where `deleted` counts only the objects from the last 30 days (S1.5, FR-007; `data-model.md` PurgeResult `PurgeResult.deleted`, `PurgeResult.left`); a `DeleteObjects` error or an `UNPARSED#` entry left gives `left > 0` and a failed listing gives `left: null`, and `revoke` still resolves (EC, FR-007a; research R2); a failed token write throws and makes no bucket call (EC, FR-011); a second `revoke` of a `revoked` connection throws `ConflictError` and keeps `revokedAt` (EC; research R4); an unknown id is `NotFoundError`; after `revoke`, `authenticate` with the old token throws `UnauthorizedError` (S1.6, FR-008); after `revoke` and then `createGmail`, the old token is still refused and only the new one is accepted (S1.7, FR-009); `heldEmails` counts only objects from the last 30 days and gives the oldest (S1.2, FR-003; `data-model.md` HeldEmails `HeldEmails.count`, `HeldEmails.oldestReceivedAt`); `createGmail` and `rotate` never call the raw store (spec Assumptions); an object that appears after the purge's listing (an email in flight, research R3) is not deleted by that purge and shows in the next `heldEmails` (EC: email in flight); `revoke` and `purgeHeldEmails` log only counts and the connection id (research R11). Update the 001 cases that expect a repeated `revoke` to succeed (plan.md Testing)
- [X] T011 [P] [US1] Extend `api/test/unit/connections-router.test.ts` against contracts/api.md "Routes": `DELETE /api/connections/{id}` answers `200 PurgeResult` (replacing 001's `204` case), `409` when already disconnected, `404` when unknown; `GET /api/connections/gmail/emails` answers `200 HeldEmails` and `503` when the listing fails; `DELETE /api/connections/gmail/emails` answers `200 PurgeResult` with or without a connection, and with a connection leaves its token and status unchanged (S1.9), and `503` when the listing fails, while `DELETE /api/connections/{id}` answers `200` with `left: null` in that case (research R2); neither `gmail/emails` route reaches the `{id}` handler; every route needs the user's token (S1.1, S1.5, FR-001, FR-007, FR-007a; research R6). Through the factory's real repositories with `aws-sdk-client-mock`, neither `DELETE` route sends any DynamoDB command whose `TableName` is the Transactions or Aggregates table, so no transaction, total, or budget changes; prove it can fail with a scratch write to either table (S1.8, FR-010, SC-004)
- [X] T012 [P] [US1] Extend `api/test/unit/review-service.retry.test.ts`: retrying an "Emails not understood" entry received less than 30 days ago whose stored email is missing (`MissingObjectError`) deletes the entry, answers `GoneError` with "This email is no longer stored. Add the purchase by hand or import its statement.", and leaves the message neither `processing` nor retryable (EC, FR-007; research R2)
- [X] T013 [P] [US1] Write `app/lib/access-labels.test.ts` (new) for the functions of `app/lib/access-labels.ts`: every line of contracts/api.md "Wording" (subtitle; Gmail key line, which shows only the prefix; Gmail "Can read", held line for `count` 1, 14, 0, and a failed count, and retention; statement import and manual entry "Can read" and "Keeps"; the four "Doesn't have" lines), singular and plural; the Disconnect consequence for `n` = 14, 0, and a failed count (S1.4, FR-006); the "Delete them now" consequence with and without a connection; the toasts for `left` = 0, > 0, and `null`, for a failed disconnection, and for an already disconnected one; a past connection reads "•••• {prefix} · Disconnected {MMM d}" in Costa Rica's date; `showsDeleteNow(count)` is true exactly when `count > 0` or the count failed (`undefined`) (FR-007a, EC: count unavailable); and extend `app/lib/stale-banner.test.ts` so a stopped connection that becomes `revoked` gives no notice (EC: the stopped notice disappears) (S1.1–S1.5, FR-001–FR-006, FR-007a, FR-012; research R7; `data-model.md` HeldEmails `HeldEmails.count`, `HeldEmails.oldestReceivedAt`; PurgeResult `PurgeResult.left`)
- [X] T014 [P] [US1] Write `api/test/unit/outbound-calls.test.ts` (new) per research R9 and R10, resolving every path from the repository root found from the test file's own location (`new URL('../../../', import.meta.url)`), so it works from `api/`: the identifier `fetch` and imports of `http`, `https`, `dns`, `net`, or `undici` (with or without `node:`) appear in the non-test sources of `api/src/`, `shared/`, and `app/` only in the four allowed files; the runtime `dependencies` of the root, `api/`, and `infra/` `package.json` files are all in a reviewed list; `app/(app)/connections/` uses no `localStorage`, `sessionStorage`, or `document.cookie`. Prove it can fail by adding a scratch `fetch` and a scratch dependency (FR-014, SC-005)
- [X] T015 [P] [US1] Extend `infra/test/synth.test.ts` per research R8: the `raw-ingest` bucket (the one with `imports/` in its lifecycle rules) has an AES256 default encryption rule; no table sets `SSESpecification.SSEEnabled` to `false`; `ApiFn`'s policy allows `s3:List*` on the bucket and `s3:DeleteObject*` on its objects; the HTTP API has exactly two routes, `ANY /api/{proxy+}` with the Cognito authorizer and `ANY /ingest/{proxy+}`, so the Gmail key, a signed-in user, and the statement upload (a presigned POST the signed-in API issues) are the only ways in; still no `AWS::SSM::Parameter` (FR-013, SC-003)

### Implementation for User Story 1

- [X] T016 [P] [US1] Add `HeldEmails` and `PurgeResult` to `shared/types.ts` (`data-model.md` HeldEmails `HeldEmails.count`, `HeldEmails.oldestReceivedAt`; PurgeResult `PurgeResult.deleted`, `PurgeResult.left`)
- [X] T017 [P] [US1] In `api/src/repositories/dynamo-store.ts`, give `get` an optional `{consistent}` argument and add `batchDelete(table, keys)` (batches of 25, one retry of unprocessed items, returns the keys left) (research R2, R5)
- [X] T018 [P] [US1] Add `MissingObjectError` to `api/src/errors.ts`; in `api/src/repositories/raw-object-store.ts`, add `listRawEmails(userId)` and `deleteObjects(keys)` and map S3's `NoSuchKey` in `getObject` to `MissingObjectError` (research R1, R2)
- [X] T019 [US1] In `api/src/repositories/ingestion-repository.ts`, read `getToken` with `{consistent: true}` and add `deleteUnparsedAll(userId)` (depends on T017; research R2, R5)
- [X] T020 [US1] In `api/src/services/connection-service.ts`, add `heldEmails(userId)` and `purgeHeldEmails(userId)`, make `revoke` the two steps of research R2 returning `PurgeResult` and refusing a `revoked` connection with `ConflictError` (R4), and log counts only (R11); pass the `RawObjectStore` to `ConnectionService` in `api/src/factory.ts` (depends on T018, T019)
- [X] T021 [US1] In `api/src/services/review-service.ts`, make `retry` treat a `MissingObjectError` from `reprocessFromStore` as gone before its catch resets the message: delete the entry and throw `GoneError` (depends on T018; research R2)
- [X] T022 [US1] In `api/src/routers/connections.ts`, add `GET` and `DELETE /api/connections/gmail/emails` and return `200 PurgeResult` from `DELETE /api/connections/{id}`, mapping a purge listing failure (`left: null`) to `503` on `DELETE /api/connections/gmail/emails` only, and a failed `GET` listing to `503` (depends on T020; contracts/api.md "Routes"; research R6)
- [X] T023 [P] [US1] Set `encryption: BucketEncryption.S3_MANAGED` on the `raw-ingest` bucket in `infra/lib/api-stack.ts`; create no KMS key (research R8)
- [X] T024 [P] [US1] Implement `app/lib/access-labels.ts` with the wording of contracts/api.md "Wording" and `showsDeleteNow` (research R7)
- [X] T025 [US1] In `app/actions/connections.ts`, add `getHeldEmails()` (returns `undefined` on any failure, never throws) and `deleteHeldEmails()`, make `revokeConnection` return `ActionResult<PurgeResult>`, and have both write actions revalidate `/connections`, `/review`, and the app layout, so the stopped notice and the review badge update without a reload (EC; contracts/api.md "Server Actions")
- [X] T026 [US1] In `app/(app)/connections/page.tsx`, read `listConnections()` and `getHeldEmails()` in parallel and render, in order: the header with the new subtitle; the Gmail section (status, the key line with the current key's prefix, last contact, "Can read", the held line or its failed-count line, retention) or the 001 empty state with the held line when `count > 0`; Statement import with a link to `/import`; Manual entry; "What the app doesn't have"; Past connections with the disconnection date (S1.1–S1.3, FR-001–FR-005, FR-012; contracts/api.md "Connections page")
- [X] T027 [US1] In `app/(app)/connections/GmailActions.tsx`, take `heldCount` (a number, or `undefined` when the count failed) and whether a connection exists; state the count in the Disconnect consequence; after Disconnect show the toast for `left`; show "Delete them now" when `showsDeleteNow(heldCount)`, through `ConfirmDialog` "Delete held emails?", calling `deleteHeldEmails()`; show the already-disconnected and failed toasts; Disconnect takes one action and one confirmation, with no other step (S1.4, S1.5, S1.9, FR-006, FR-007a, FR-011, SC-002; contracts/api.md "Wording")
- [X] T028 [US1] Confirm every test of T007–T015 was seen to fail first, by a real gap or by the scratch break the note above describes; build, run all tests and `npm run typecheck`, deploy, run quickstart.md §3 rows 1–9a, and record the demo steps and the time between confirming and the `401` in `specs/006-security-and-data-control/demo.md` (S1.1–S1.9, SC-001–SC-005)

**Checkpoint**: The Connections page states every way in and what it keeps, Disconnect refuses the key at once and deletes the held emails, and the data-protection checks pass

---

## Phase 4: Polish & Cross-Cutting Concerns

**Purpose**: Checks that span the feature

- [X] T029 [P] Extend `api/test/unit/logging.test.ts`: `revoke`, `purgeHeldEmails`, `heldEmails`, the two new routes, and a retry of a missing stored email never log a Message-ID, an object key, an unparsed reason, an amount, or merchant text (constitution VII; research R11)
- [X] T030 Check `/connections` (`app/(app)/connections/page.tsx`) at 360 × 640 px with a working connection, with none and no held emails, with none and held emails ("Delete them now"), and with a failed count: no horizontal scrolling, nothing cut off, contrast 4.5:1, the loading and error states of 001 still shown (class diagram 2b rules 7 and 8); fix what fails in the page's own files
- [X] T031 On the deployed app, run quickstart.md §3 row 10 with a new test user, and any row of §3 that T028 did not record, and record the results in `specs/006-security-and-data-control/demo.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No code dependencies. T001–T005 come before any code, so the code
  never goes beyond the design (`process.md` §7)
- **Foundational (Phase 2)**: Depends on Setup and on feature 005 being done; blocks US1
- **User story (Phase 3)**: Depends on Foundational
- **Polish (Phase 4)**: Depends on US1

### Within the User Story

- Tests first (T007–T015), each seen to fail
- Shared types, the store, and the bucket client (T016–T018), then the repository (T019),
  the services (T020, T021), and the router (T022); infrastructure (T023) at any point
- The app's pure functions (T024), then the actions (T025), the page (T026), and
  `GmailActions` (T027)
- The phase's last task (T028) deploys and records the demo

### Parallel Opportunities

- T001–T004 touch different diagrams
- Every test task, T007–T015
- T016, T017, T018, T023, and T024 together

---

## Parallel Example: User Story 1

```bash
# All US1 tests together:
Task: "api/test/unit/dynamo-store.test.ts"          Task: "api/test/unit/raw-object-store.test.ts"
Task: "api/test/unit/ingestion-repository.test.ts"  Task: "api/test/unit/connection-service.test.ts"
Task: "api/test/unit/connections-router.test.ts"    Task: "api/test/unit/review-service.retry.test.ts"
Task: "app/lib/access-labels.test.ts"               Task: "api/test/unit/outbound-calls.test.ts"
Task: "infra/test/synth.test.ts extension"

# Then the independent building blocks:
Task: "shared/types.ts"     Task: "api/src/repositories/dynamo-store.ts"
Task: "api/src/errors.ts and raw-object-store.ts"   Task: "infra/lib/api-stack.ts"
Task: "app/lib/access-labels.ts"
```

---

## Implementation Strategy

### MVP First

The feature is one story, so the MVP is the whole of Phase 3:

1. Setup (diagrams first) and the Foundational check
2. US1: tests, then the back end (store, bucket client, repository, services, router), then
   the page. **Stop and validate** on the deployed app with quickstart.md §3
3. Polish

### Two-Person Strategy

- Person A: Setup's diagram updates and US1's back end (T007–T012, T014, T015, T016–T023)
- Person B: US1's front end (T013, T024–T027)
- Both meet at T028, the demo task

---

## Notes

- [P] tasks touch different files and do not depend on incomplete tasks
- The story phase leaves the app building, every test passing, and the demo recorded
- If a task shows that spec.md, plan.md, or this file is wrong, fix the artifact in a
  `revise(implement)` commit before the code goes beyond it (`process.md` §7)
- Commit after each task or logical group; the raw output of `/speckit-implement` is
  committed per phase as `speckit(implement): …` (`process.md` §3)
- No test or script reads, lists, or deletes objects in a real bucket except the quickstart's
  read-only `aws s3 ls` on the test user's own prefix

## Phase 5: Convergence

- [X] T032 MEDIUM: Keep "Delete them now" on the Connections page while `UNPARSED#` entries outlive their deleted emails. Today `ConnectionService.heldEmails` in `api/src/services/connection-service.ts` counts only `raw/<userId>/` objects, and `purgeHeldEmails` deletes the objects before `deleteUnparsedAll`. When that delete leaves entries, or its query fails (`left: null`), `heldEmails` gives `{count: 0}`, `showsDeleteNow(0)` in `app/lib/access-labels.ts` is false, and `app/(app)/connections/page.tsx` shows "Holds no alert emails." with no "Delete them now", although the Disconnect toast says "Delete them from this page." and the entries stay under "Emails not understood". Make the page's held state cover the leftover entries, for example `HeldEmails` gains the number of the user's `UNPARSED#` entries and `showsDeleteNow` is true when either count is above zero or unknown. First record the shape and wording change in `data-model.md` (HeldEmails), `contracts/api.md` ("Routes", "Wording"), and `docs/diagrams/class-diagram.md` §2d and §5b in a `revise(implement)` commit (process.md §7, constitution III). Add a `api/test/unit/connection-service.test.ts` case where the objects are deleted, `deleteUnparsedAll` returns 1, and `heldEmails` still reports the entry; add the same case with a failing `deleteUnparsedAll` query; add `app/lib/access-labels.test.ts` cases for `showsDeleteNow` with only entries left. Per FR-007a (partial)
- [X] T033 LOW (moved to the backlog as `TECH-12` in `docs/backlog.md`, not built in 006): Make the 409 of a repeated Disconnect and the irreversibility of a Disconnect hold under a stale read. Today `revoke` and `rotate` in `api/src/services/connection-service.ts` check `status` from `listConnections`, an eventually consistent Query, and `IngestionRepository.connectionItems` in `api/src/repositories/ingestion-repository.ts` puts the connection with no condition. So a second Disconnect inside the replication window rewrites `revokedAt` instead of answering 409, and a "Replace the key" racing a Disconnect can put the connection back to `pending` with a new key. Give the connection `Put` written by `revoke` and `rotate` (not `createGmail`) the condition `attribute_not_exists(#status) OR #status <> :revoked`, and map its `TransactionCanceledException` (`isConditionFailure`) to `ConflictError` "That connection is already disconnected." (rotate: "That connection is disconnected."). Add an `api/test/unit/ingestion-repository.test.ts` case asserting the condition on those writes only. Add `api/test/unit/connection-service.test.ts` cases where the conditional write fails: `revoke` answers `ConflictError` with `revokedAt` unchanged and no purge, and `rotate` answers `ConflictError` with no new token stored. Per research R4 and FR-009 (partial)
- [X] T034 LOW (moved to the backlog as `TECH-12` in `docs/backlog.md`, not built in 006): Resolve the `staleNotice` guard in `app/lib/stale-banner.ts` (`c.connection.status !== "revoked"`), which no implementation task, no plan.md source-tree entry, and no `revise(implement)` commit records, and which `ConnectionService.list` already makes redundant (it sets `stale` only for `active` connections). Either add `app/lib/stale-banner.ts` to plan.md "Project Structure" and to T013's scope in a `revise(implement)` commit, or remove the guard and change the `app/lib/stale-banner.test.ts` case to feed `staleNotice` what `GET /api/connections` returns for a revoked connection (`stale: false`), so the EC "the stopped notice disappears" is still tested. Per process.md §7 and plan: Project Structure (unrequested)
