# Implementation Plan: Security and Data Control

**Branch**: `feature/006-security-and-data-control` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/006-security-and-data-control/spec.md`

## Summary

Feature 006 builds 06-S02: one page that states everything that can bring data into Finance
App and what it keeps, and a Disconnect that withdraws the one standing access there is and
deletes what came through it. Feature 001 already builds the Gmail connection, its
Connections page, and a revoke that deletes the key's hash. This feature adds the rest.

The approach keeps 001's structure. `ConnectionService.revoke` keeps its
`TransactWriteItems` (delete `TOKEN#`, mark `CONN#` revoked) as step 1, so the key is refused
before anything else happens. Step 2, `purgeHeldEmails`, lists the user's `raw/<userId>/`
prefix in the `raw-ingest` bucket, deletes the objects with `DeleteObjects`, and deletes the
`UNPARSED#` entries. It reports `{deleted, left}` instead of failing the call (research R2).
The held count shown on the page is the same listing, filtered to the last 30 days (R1).
Two routes are added under `/api/connections/gmail/emails`, and `DELETE
/api/connections/{id}` now returns the purge result (R6). The page gains sections for
statement import, manual entry, and what the app doesn't have, worded by pure functions
(R7). The 1-pager's remaining NFRs are met without new services: AES-256 encryption at rest
is stated in the stack and asserted in the synth test (R8), and a test lists every outbound
call and runtime dependency, so no transaction data can reach a third party unreviewed (R9).

The departures from the design: revoke deletes the held emails, not only the key, and the
Connections page lists three ways in and what the app doesn't have (`requirements-changes.md`,
"What the product can access" and "What disconnecting removes"). A connection already
revoked can't be revoked again, from the spec's edge case of a connection "already replaced
or disconnected in another tab or device" (research R4).

## Technical Context

**Language/Version**: TypeScript 5 on Node.js 24, as features 001 to 005.

**Primary Dependencies**: 001's to 005's (Next.js 16.4, React 19.3, Tailwind CSS 4, Zod,
Powertools event handler and logger, AWS SDK v3 `lib-dynamodb` and `client-s3`,
`aws-cdk-lib`, `cdk-nextjs`). No new dependency: `ListObjectsV2Command` and
`DeleteObjectsCommand` come from `@aws-sdk/client-s3`, which `RawObjectStore` already uses.

**Storage**: Existing only. The `raw-ingest` bucket is listed and deleted from; the
`Ingestion` table's `TOKEN#`, `CONN#`, and `UNPARSED#` items are read and deleted. No new
table, item, index, or attribute ([data-model.md](data-model.md)).

**Testing**: Vitest with `aws-sdk-client-mock` (001-R16). Unit tests for `DynamoStore` (consistent `get`, `batchDelete`), `ConnectionService`
(order of revoke, partial failure, `409`, held count), `RawObjectStore` (listing pages,
`DeleteObjects` batches and errors), `IngestionRepository` (`ConsistentRead`, batch delete
of `UNPARSED#`), `ReviewService.retry` (a missing stored email), the connections router,
`access-labels.ts`, the outbound-calls test (R9),
and the `infra` synth assertions (R8). SC-001 and the scenarios are checked on the deployed
app ([quickstart.md](quickstart.md)). Feature 001's tests that expect `204` from `DELETE
/api/connections/{id}`, or a second revoke of the same connection to succeed
(`connections-router.test.ts`, `connection-service.test.ts`), are updated to this contract.
001's `contracts/api.md` stays as 001's record; this feature's contract supersedes its
`DELETE` row.

**Target Platform**: AWS `us-east-2` (CloudFront global), phone and desktop browsers down to
360 px.

**Project Type**: Web application: Next.js front end, serverless API, CDK infrastructure
(001's layout).

**Performance Goals**: The key is refused on the next request after `revoke`'s write (R5;
SC-001 allows 5 s). The Connections page adds one bucket listing (one page for any real
user) in parallel with `GET /api/connections`. The stale banner on every other page reads
nothing new (R6).

**Constraints**: 001's to 005's (AWS services and naming of `docs/aws-environment.md`, no
Docker, no physical names, no `AWS::SSM::Parameter`, no logging of amounts, merchants, or
email content), plus: no queue or scheduler, so leftovers are retried by the user (R2); no
KMS key, so encryption uses the services' AES-256 defaults (R8); logs carry counts only
(R11).

**Scale/Scope**: The team and test accounts. 1 user story; 2 new routes, 1 changed route; 1
page changed (`/connections`); no new page, table, or stack.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-research | Post-design |
|---|---|---|
| I. Every requirement traces to a 1-pager story | Pass. 06-S02 keeps its ID; 06-S01 and 06-S03 to 06-S06 removed by `requirements-changes.md`; departures recorded there ("What the product can access", "What disconnecting removes", breach notification under Removed from scope) | Pass. The `409` on a second revoke (R4) traces to the spec's edge case; the outbound-calls test (R9) to FR-014; the encryption assertion (R8) to FR-013 |
| II. Behavior in the spec, structure in the plan | Pass. Buckets, items, routes, and S3 calls appear only in plan artifacts | Pass |
| III. The stack and the diagrams are fixed | Pass. No new AWS service: `ApiFn` already has read and write on `raw-ingest` (`grantReadWrite` includes `s3:List*` and `s3:DeleteObject*`; the synth test asserts both, research R8) | Pass, provided the diagram updates below land in this pull request. No new client component: `GmailActions` gains the held count and "Delete them now"; the new sections are server-rendered. Every write goes through a Server Action |
| IV. Test-first; each story phase leaves the app working | Pass by plan: the story phase starts with failing tests of the order of revoke, partial failure, and the wording; S3 and DynamoDB are mocked | Pass |
| V. Nothing built ahead of need | Pass. No export, deletion of the account, device lock, or recovery; no background job | Pass. Every change serves 06-S02 or one of its kept NFRs |
| VI. Money is described honestly | Pass. Nothing about amounts changes; the page states that the app works without a connection | Pass. FR-010: no transaction, rollup, or budget is touched by revoke or purge |
| VII. Secrets and user data stay protected | Pass. Purge lists and deletes only under the caller's `raw/<userId>/` and `USER#<sub>`; the key is never returned again | Pass. Logs carry counts only (R11); `getToken` stays the one global-key read, unchanged in scope |

No violations, so Complexity Tracking is empty.

## Diagram updates required in this pull request

Constitution III: these structural decisions differ from, or add to, `docs/diagrams/`, and
every changed Mermaid block must render (process §8, as each feature's T006 checks).

| Diagram | Change | Source |
|---|---|---|
| `sequences/06-security-and-data-control.md` | Intro: the only standing access is the ingest key; Disconnect deletes the key first, then the held emails. The 06-S02 diagram: the page reads `GET /api/connections` and `GET /api/connections/gmail/emails` (`ListObjectsV2 raw/<userId>/`) in parallel and shows the held count; the ConfirmDialog states the count; `revoke` is the `TransactWriteItems` (delete `TOKEN#hash`, `CONN#` `REVOKED`), then `purgeHeldEmails` (`ListObjectsV2`, `DeleteObjects`, query and `BatchWriteItem` delete of `UNPARSED#`); `200 {deleted, left}`; an `alt` for `left > 0` (toast and "Delete them now", which calls `DELETE /api/connections/gmail/emails`); the old-token `401` read with `ConsistentRead`. Remove "Imported transactions stay." as the whole consequence | R1, R2, R5, R6 |
| `sequences/README.md` | 06-S02 row: "See and withdraw access (count and delete held emails)". The `S3 raw-ingest` participant row: "The private bucket for raw emails and CSV uploads; `raw/<userId>/` is listed and deleted on Disconnect" | R1, R2 |
| `class-diagram.md` | §2d Connections: sections and wording of [contracts/api.md](contracts/api.md#connections-page) (Gmail with held line and retention; Statement import; Manual entry; What the app doesn't have; Past connections with the disconnection date; "Delete them now"). §3a: `ConnectionsRouter` gains `GET` and `DELETE /api/connections/gmail/emails`; `DELETE /api/connections/{id}` returns `PurgeResult`. §3c: `DynamoStore` gains `get(table, key, options)` with `consistent` and `batchDelete(table, keys) Key[]`; `RawObjectStore` gains `listRawEmails(userId) RawObject[]` and `deleteObjects(keys) string[]` (the keys that failed); `IngestionRepository` gains `deleteUnparsedAll(userId) number` (entries left), and the note says `getToken` reads with `ConsistentRead`. §5b: `ConnectionService` gains `heldEmails(userId) HeldEmails` and `purgeHeldEmails(userId) PurgeResult`; `revoke` returns `PurgeResult`; classes `HeldEmails` and `PurgeResult`; `ConnectionService --> RawObjectStore : list, delete raw/`; the note on `revoke` describes the two steps, the `409`, and that `createGmail` and `rotate` do not purge; the note on `ReviewService.retry` adds that a stored email that is missing is gone (`410`, entry deleted), as one past 30 days is. Error hierarchy: `MissingObjectError`. The paragraph under the table of contents ("Module 06 … has no classes of its own") gains the held-email methods | R1, R2, R4–R7 |
| `architecture.md` | The `apifn → s3raw` arrow: "raw email, presigned POST, list and delete raw/ on Disconnect". The `raw-ingest` box: "SSE-S3 (AES-256)". A note under the Data stack that tables use DynamoDB's default AES-256 encryption and no KMS key is created | R2, R8 |

`context.md` does not change: its module 06 row already lists "One screen of everything the
product can access, immediate revocation", and the removed stories stay listed as out of
this iteration in the sequences README.

## Project Structure

### Documentation (this feature)

```text
specs/006-security-and-data-control/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── api.md           # /api/connections changes and the Connections page
├── checklists/
│   └── requirements.md  # from /speckit-specify
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

Paths are 001's layout ([001 plan](../001-accounts-and-transaction-ingestion/plan.md#source-code-repository-root));
only new and changed files are listed.

```text
shared/
└── types.ts             # + HeldEmails, PurgeResult
app/
├── (app)/connections/
│   ├── page.tsx         # reads connections and held emails in parallel; Gmail, Statement import,
│   │                    #   Manual entry, What the app doesn't have, Past connections (with date)
│   └── GmailActions.tsx # takes heldCount; Disconnect consequence with the count; "Delete them now" when heldCount > 0
├── actions/connections.ts   # + getHeldEmails, deleteHeldEmails; revokeConnection returns PurgeResult
└── lib/
    └── access-labels.ts # + test: every line of the wording table, toasts for left = 0, > 0, null
api/
├── src/
│   ├── repositories/
│   │   ├── raw-object-store.ts      # + listRawEmails(userId), deleteObjects(keys); getObject: NoSuchKey → MissingObjectError
│   │   ├── ingestion-repository.ts  # + deleteUnparsedAll(userId); getToken with ConsistentRead
│   │   └── dynamo-store.ts          # get(table, key, {consistent}); + batchDelete(table, keys), one retry of unprocessed keys
│   ├── errors.ts                        # + MissingObjectError (research R2)
│   ├── services/connection-service.ts  # + heldEmails, purgeHeldEmails; revoke: two steps, 409, PurgeResult
│   ├── services/review-service.ts      # retry: a missing stored email is gone (410, entry deleted), research R2
│   ├── routers/connections.ts       # + GET/DELETE /api/connections/gmail/emails; DELETE {id} → 200
│   └── factory.ts                   # ConnectionService gets the RawObjectStore
└── test/unit/
    ├── connection-service.test.ts   # extended
    ├── connections-router.test.ts   # extended
    ├── ingestion-repository.test.ts # extended
    ├── dynamo-store.test.ts         # new: consistent get; batchDelete batches of 25, retry, keys left
    ├── raw-object-store.test.ts     # new
    ├── review-service.retry.test.ts # extended: missing stored email → 410, entry deleted
    └── outbound-calls.test.ts       # new (research R9, R10)
infra/
├── lib/api-stack.ts     # raw-ingest: encryption: BucketEncryption.S3_MANAGED
└── test/synth.test.ts   # + raw-ingest AES256; no table with SSE disabled; ApiFn may list and delete on raw-ingest
```

**Structure Decision**: 001's layout (`app/`, `shared/`, `api/src/`, `infra/`). The design
gives module 06 no classes of its own (class diagram, under the table of contents), so the
held-email logic goes in `ConnectionService`, which owns the connection's lifecycle, rather
than in a new service. Bucket calls stay in `RawObjectStore` and table calls in
`IngestionRepository`, the only classes that touch S3 and DynamoDB.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R11, every unknown resolved.
- [data-model.md](data-model.md): the items touched, the two derived shapes, the state
  transitions.
- [contracts/api.md](contracts/api.md): the routes, Server Actions, and the Connections page
  with its wording.
- [quickstart.md](quickstart.md): tests, deploy, and the story's scenarios on the deployed
  app.

## Complexity Tracking

No constitution violations to justify.
