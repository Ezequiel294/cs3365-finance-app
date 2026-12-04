# Demo: Security and Data Control

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-006…`), because the agent's role cannot create Cognito users (as in the
demos of [001](../001-accounts-and-transaction-ingestion/demo.md) to
[005](../005-multi-currency-and-fx/demo.md)). Disconnect and "Delete them now" delete held
emails, so they were run only for those synthetic users; the one real user's data was never
read or changed. Lambda times are the `Duration` of the function's own `REPORT` log line:
this machine's calls to AWS are slow.

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T005). The 06-S02
sequence diagram reads `GET /api/connections` and `GET /api/connections/gmail/emails` in
parallel, shows the held count, states the count in the Disconnect confirmation, and makes
`revoke` the `TransactWriteItems` (delete `TOKEN#hash`, `CONN#` `REVOKED`) followed by
`purgeHeldEmails` (`ListObjectsV2`, `DeleteObjects`, query and `BatchWriteItem` delete of
`UNPARSED#`), returning `200 {deleted, left}`, with an `alt` for `left > 0` and "Delete them
now", and the old key's `401` read with `ConsistentRead`. The sequences README has the new
06-S02 row and the `S3 raw-ingest` row. The class diagram has the Connections page's seven
sections and wording (§2d), the two new routes (§3a), `MissingObjectError`, the store and
repository methods (§3c), `heldEmails`, `purgeHeldEmails`, `HeldEmails`, `PurgeResult`, and
`ConnectionService --> RawObjectStore` (§5b), the notes on `revoke` and `retry`, and the
paragraph on module 06. The architecture diagram has the `apifn → s3raw` label, SSE-S3
(AES-256) on `raw-ingest`, and the note on the tables' default AES-256 encryption with no
KMS key. All Mermaid blocks of `docs/diagrams/` parse (`mermaid@11` with `jsdom`,
`mermaid.parse` per block, a scratch script outside the repository): 63 blocks, 0 failures.

## Phase 2: Foundational

What it shows: feature 005 is done, so 006 starts from a working app (T006).

- **Baseline commit**: `ea18873` (branch `feature/006-security-and-data-control`), based on
  `006694b`, the tip of `feature/005-multi-currency-and-fx`, which is merged into `main` as
  `e3af2eb`.
- `specs/005-multi-currency-and-fx/tasks.md`: every task is checked or moved to the backlog
  (`TECH-11`) except **T045a** (SC-006's browser timing, superseded by its T048, which timed
  the estimate on the deployed stack) and **T046** (reading the BCCR terms of use, for a
  person). Both are known and outside 006: neither touches the Gmail connection, the
  `raw-ingest` bucket, or the Connections page that 06-S02 builds on. The older open tasks
  (001 T171, 004 T061) are phone timings for a person and are equally unrelated.
- `npx vitest run`: 111 files, 821 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data` (`UPDATE_COMPLETE`, last
  updated 2026-12-02 17:05 UTC), `FinanceAppP3Api` and `FinanceAppP3Web`
  (`UPDATE_COMPLETE`, 2026-12-03 16:41 UTC, by 005's convergence deploy).

## Phase 3: US1 (06-S02) See what the product can access and withdraw it

What it shows: one Connections page lists the Gmail connection, statement import, manual
entry, and what the app doesn't have, with what each reads and keeps and how many alert
emails are held; Disconnect refuses the key first, then deletes every held email and its
"Emails not understood" entry, and says what is left; "Delete them now" deletes them without
touching the connection; and the data-protection checks of FR-013 and FR-014 are tests.

### Demo steps (in a browser, as a person would)

1. Sign in with a working Gmail connection, one imported statement, and an alert under
   "Emails not understood". Open More → Connections: "Gmail connection" shows "Working",
   "Key •••• {prefix}", the last contact, "Reads only the BAC and Banco Nacional alert
   emails…", "Holds 2 alert emails, the oldest from Dec 3.", and the 30-day retention line;
   then "Statement import" (with "Import a statement"), "Manual entry", "What the app
   doesn't have", and "Past connections".
2. Choose Disconnect: "Disconnect Gmail?" says new bank emails stop, "2 alert emails the app
   holds will be deleted, including any waiting under Emails not understood", and that
   transactions, statement import, and manual entry stay. Confirm.
3. The toast reads "Disconnected. 2 alert emails deleted."; the page offers "Connect Gmail";
   Past connections lists "•••• {prefix} · Disconnected Dec 3"; Review no longer lists the
   email. The script's next run gets `401` and stops its trigger.
4. Connect Gmail again, let the script forward one alert, choose "Delete them now" ("Delete
   held emails?" says the connection keeps working), confirm: "Holds no alert emails.", and
   the next alert is still recorded.

### Tests first (T007–T015)

New files `api/test/unit/dynamo-store.test.ts`, `api/test/unit/raw-object-store.test.ts`,
`api/test/unit/outbound-calls.test.ts`, and `app/lib/access-labels.test.ts`; extensions of
`connection-service`, `connections-router`, `ingestion-repository`, `review-service.retry`,
`ingest/process-csv`, `ingest-router`, `stale-banner`, and `infra/test/synth.test.ts`. Run
before any code (`~/tmp/p006/us1-red.log`): 9 of 12 files failed.

| Test file | Seen failing first |
|---|---|
| `dynamo-store` (new) | 5 of 5 failed (no `{consistent}`, no `batchDelete`) |
| `raw-object-store` (new) | 8 of 8 failed (no `listRawEmails`, `deleteObjects`, `MissingObjectError`) |
| `ingestion-repository` | 5 of 13 failed (all 5 new: `getToken` eventual, no `deleteUnparsedAll`) |
| `connection-service` | 11 of 27 failed (11 of the 15 new) |
| `connections-router` | 8 of 12 failed (8 of the 9 new) |
| `review-service.retry` | 1 of 13 failed (the new one: the missing email answered a 500, its entry stayed) |
| `access-labels` (new) | the file failed: `./access-labels` did not exist (11 tests) |
| `stale-banner` | 1 of 4 failed (a revoked connection still flagged stale gave the notice) |
| `synth` | first run: the synth failed (the web build type-checks the app, and `access-labels.ts` was missing); run again once the app code existed and before T023: 1 of 26 failed (no AES256 rule on `raw-ingest`) |
| `outbound-calls` (new), `process-csv`, `ingest-router` | passed at once (the code already met them), so proved below |

The tests that passed at once, each on a code path 001 already met, were proved able to fail
with a scratch break of the code they guard (`~/tmp/p006/breaks-us1.py`, outside the
repository; each file restored from a copy taken before the break, and the full suite run
green afterwards):

| Scratch break | Test file | Result |
|---|---|---|
| a `fetch` added to `connection-service.ts` | `outbound-calls` | 1 failed, 3 passed |
| `left-pad` added to `api/package.json` dependencies | `outbound-calls` | 1 failed, 3 passed |
| `localStorage` used in `GmailActions.tsx` | `outbound-calls` | 1 failed, 3 passed |
| `processCsv` rethrows `MissingObjectError` | `ingest/process-csv` | 1 failed, 23 passed |
| `processEmail` keeps the claim when the stored email is missing | `ingest-router` | 1 failed, 4 passed |
| `revoke` purges before the token write | `connection-service` | 2 failed, 25 passed |
| `revoke` skips the token delete | `connection-service` | 3 failed, 24 passed |
| `createGmail` purges the held emails | `connection-service` | 3 failed, 24 passed |
| `DELETE /api/connections/{id}` answers 200 to a conflict | `connections-router` | 1 failed, 11 passed |
| a scratch write to Transactions on Disconnect | `connections-router` | 4 failed, 8 passed |
| a scratch write to Aggregates on "Delete them now" | `connections-router` | 2 failed, 10 passed |
| `ApiFn` gets `grantRead` and `grantPut` instead of `grantReadWrite` | `synth` | 1 failed, 25 passed |
| a third HTTP API route `ANY /public/{proxy+}` | `synth` | 1 failed, 25 passed |
| the Ingestion table with `SSESpecification.SSEEnabled: false` | `synth` | 1 failed, 25 passed |

### Implementation (T016–T027)

`HeldEmails` and `PurgeResult` in `shared/types.ts`; `DynamoStore.get(table, key,
{consistent})` and `batchDelete` (25 a call, one retry, a failed call's keys returned as
left); `MissingObjectError` and `RawObjectStore.listRawEmails`, `deleteObjects` (1,000 a call,
`Quiet`), and `getObject` mapping `NoSuchKey`; `IngestionRepository.getToken` with
`ConsistentRead` and `deleteUnparsedAll`; `ConnectionService.heldEmails`, `purgeHeldEmails`,
and the two-step `revoke` with `409` (logs: "connection revoked" with the connection id, and
"held emails deleted" with `deleted` and `left`); `ReviewService.retry` turning a missing
email into `410` and deleting its entry (the message goes back to `unparsed`, as one past 30
days stays, and a retry answers `410` again); the two routes and `200 PurgeResult`; SSE-S3 on
`raw-ingest`; `app/lib/access-labels.ts`; `getHeldEmails`, `deleteHeldEmails`, and
`revokeConnection` returning `PurgeResult` (each revalidating `/connections`, `/review`, and
the layout; a `409` revalidates too, so the page shows the current state); the page's seven
sections; and `GmailActions` with the held count, the toasts, and "Delete them now". One
guard beyond the listed files: `staleNotice` skips a `revoked` connection (the stale-banner
test of T013).

`npx vitest run`: 115 files, 884 tests, all pass (baseline 111 / 821). `npm run typecheck`:
clean.

### Deploy

`~/tmp/p006/deploy.sh us1` (`cdk synth --quiet`, a check that no template contains
`AWS::SSM::Parameter`, then `cdk deploy --all --require-approval never`): Data no changes;
`FinanceAppP3Api` `UPDATE_COMPLETE` (the `raw-ingest` bucket updated in place with its
encryption rule, and `ApiFn`'s code); `FinanceAppP3Web` `UPDATE_COMPLETE`; 139 s in all.
`aws s3api get-bucket-encryption` on `raw-ingest`: one rule, `SSEAlgorithm` `AES256`. No
grant was added: `grantReadWrite` already gave `ApiFn` `s3:List*` and `s3:DeleteObject*` on
the bucket, which the synth test now holds.

### Verified on the deployed app (quickstart.md §3 rows 1–9a)

`~/tmp/p006/verify-us1.mts`, user `synthetic-p3-006a`: "BAC colones" (card `1111`), "BAC
dólares" with `bac-statement-usd.csv` imported (65 rows), a manual entry, and a budget; Connect
Gmail through `ApiFn`; the script's calls sent to the real HTTP API with the key that call
returned (a test value, kept in the script's memory only). Two emails were held: the redacted
`docs/samples/bac-card-alert.eml`, which is stored and then rejected at DKIM (as in 001), and
a synthetic message from BAC's sender whose subject matches no template, which is recorded as
not understood (`NO_TEMPLATE`) before any DKIM check. 35 of 35 checks passed:

| Row | Result |
|---|---|
| 1 | `GET /api/connections`: `active` with a last contact; `GET /api/connections/gmail/emails`: `{count: 2, oldestReceivedAt: today}`; the review inbox lists the not-understood email; neither response contains the key or its hash ✅ |
| 2 | The dialog's text is `disconnectConsequence(2)` (unit-tested); needs a person to see it |
| 3 | `DELETE /api/connections/{id}` → `200 {deleted: 2, left: 0}`; then "Holds no alert emails" (`{count: 0}`), the connection `revoked` with today's `revokedAt`, nothing active, the review inbox empty ✅ |
| 4, SC-001 | The first request with the old key after the Disconnect returned, 272 ms later (as seen from this machine): `401`; an alert with the old key: `401`, nothing recorded ✅ |
| 5 | `aws s3api list-objects-v2 --prefix raw/<sub>/`: 2 objects before, 0 after ✅ |
| 6, SC-004 | Every one of the 66 transactions (id, amount, currency, version), the spending totals, and the budgets' progress are identical before and after; `bn-statement-usd.csv` imports `DONE` (5 rows) and a manual entry answers `201` ✅ |
| 7, FR-009 | Connect Gmail gives a new key; the old key is still `401`; the new one `204`; the same not-understood email sent again through it is `duplicate` (the `MSG#` record kept) ✅ |
| 8, R4 | `DELETE` of the old connection again: `409` "That connection is already disconnected.", `revokedAt` unchanged ✅ |
| 9 | The new connection's last contact moved back two days on its own item: `stale: true`; after Disconnect, no connection is stale, so no page shows the notice ✅ |
| 9a | One more alert forwarded: 2 held (the re-sent duplicate's content is stored again before its claim is checked, a 001 behavior, so it counts too); `DELETE /api/connections/gmail/emails` → `200 {deleted: 2, left: 0}`, `{count: 0}`, the connection still `active`; the next alert is recorded (1 held) ✅ |

Lambda times (`REPORT` `Duration`): `GET /api/connections` 11 ms, `GET
/api/connections/gmail/emails` 39 ms, `DELETE /api/connections/{id}` 125 ms, `DELETE
/api/connections/gmail/emails` 79 ms. `ApiFn`'s log group
(`FinanceAppP3Api-ApiFnLogsADB874AE-t8wFVwPa7IED`) for the run has "connection revoked" with
the connection id only and "held emails deleted" with `deleted` and `left` (and the
connection id on Disconnect); no line contains the synthetic user's id or `.eml`.

Needs a person (Cognito sign-in, a real Gmail script): the page and its dialogs and toasts in
a browser (rows 1–3, 8, 9a), the script's trigger stopping after the `401` (row 4), and the
stopped banner disappearing from the pages (row 9).

## Phase 4: Polish

### T029: logging

`api/test/unit/logging.test.ts` gains a 006 case, run three ways (storage working, the
deletes failing, the listing failing), through the real handler with the real
`ConnectionService` and `ReviewService` over in-memory stores whose errors carry a Message-ID,
an object key, and an unparsed reason: `GET` and `DELETE /api/connections/gmail/emails`,
`DELETE /api/connections/{id}`, and the retry of an email whose content is gone (`410`). No
log line or console output contains the Message-ID, the key, `raw/user-1`, `.eml`, the
reason, `UNPARSED#`, `MSG#`, or any amount or merchant of the earlier cases. The test passed
at once, since phase 3 already logged counts only, so it was proved able to fail with scratch
breaks (`~/tmp/p006/breaks-polish.py`, each file restored from a copy):

| Scratch break | Test file | Result |
|---|---|---|
| `purgeHeldEmails` logs the object keys | `logging` | 2 failed, 14 passed |
| the held-count route logs the listing's error message | `logging` | 1 failed, 15 passed |
| `retry` logs the gone message's id and reason | `logging` | 3 failed, 13 passed |

`npx vitest run`: 115 files, 887 tests, all pass. `npm run typecheck`: clean. No code changed
in this phase, so nothing was deployed.

### T030: 360 px, states, and contrast (static check)

Checked in the code. Every section of `/connections` is a `Section` or the 001 `EmptyState`,
full width with wrapping text; the longest unbroken word is "•••• {prefix}" (11 characters),
so nothing scrolls or is cut at 360 px. The buttons were the one thing that failed: with a
connection and held emails there are three ("Replace the key", "Disconnect", "Delete them
now"), and 001's row was `flex gap-2` without wrapping, about 420 px wide at 360. Both button
rows of `GmailActions.tsx` are now `flex flex-wrap gap-2` (done in phase 3, when the third
button was added). The held line is `text-text` and the other lines `text-text-secondary`
(`#52514e` on white, 001's 4.5:1 token); the status keeps `StatusBadge`'s icon and label, never
colour alone. `loading.tsx` and `error.tsx` are 001's, unchanged; a failed count is not an
error state: the page renders with the held line's failed-count text and every button.
**Still needs a person**: the page at 360 × 640 px in a signed-in browser in the four states
(a working connection; none and nothing held; none with held emails and "Delete them now"; a
failed count), with a browser accessibility audit.

### T031: row 10 and the rows T028 did not record

`~/tmp/p006/verify-row10.mts`, new user `synthetic-p3-006b`, 4 of 4:

| Row | Result |
|---|---|
| 10 | `GET /api/connections` → `[]` (the page shows "Bank emails can file themselves" and "Connect Gmail"); `GET /api/connections/gmail/emails` → `{count: 0}` (no held line, no "Delete them now"); `ApiFn` 46 ms ✅ |
| FR-007a | "Delete them now" with no connection and nothing held → `200 {deleted: 0, left: 0}` ✅ |
| 001 | `DELETE` of an unknown connection → `404` ✅ |

Every other row of §3 was recorded in phase 3; row 2 (the dialog's text) needs a person to see,
and its wording is unit-tested. **Still needs a person**: row 10 in a browser, to see that
nothing on the page suggests the app is incomplete without a connection.

## Phase 5: Convergence

`speckit.converge` (run read-only in a fresh context) found 0 CRITICAL, 0 HIGH, 1 MEDIUM, and
2 LOW: T032 (MEDIUM, FR-007a: an `UNPARSED#` entry that outlived its deleted email left the
page saying "Holds no alert emails." with no "Delete them now"), T033 (LOW: a repeated
Disconnect or a racing "Replace the key" under a stale read), and T034 (LOW: the
`staleNotice` guard no task names). T033 and T034 moved to the backlog as `TECH-12`.

### T032: the entries left keep "Delete them now"

The contract, data model, and class diagram were revised first
(`revise(implement): count the entries left under Emails not understood in the held
emails`): `HeldEmails` gains `entries`, the user's `UNPARSED#` entries. The Mermaid check
after that revision: 63 blocks, 0 failures.

Tests first (`~/tmp/p006/conv-red.log`): `ingestion-repository` 1 of 14 failed (no
`countUnparsed`), `connection-service` 5 of 29 failed (no `entries`; an entry left after the
objects were deleted gave `{count: 0}`; a failing entries query did not make the count
unknown), `access-labels` 4 of 11 failed (the held line, the "Delete them now" consequence,
and `showsDeleteNow` with only entries left); 10 failed, 60 passed in all.

Code: `IngestionRepository.countUnparsed` (the same query as `deleteUnparsedAll`);
`ConnectionService.heldEmails` reads the listing and the count in parallel and throws if
either fails (so the route answers `503` and the page shows the failed-count line with every
button); `heldLine` adds "{e} entry/entries are still listed under Emails not understood."
when no email is held; `deleteNowConsequence` names the entries alone; `showsDeleteNow` takes
`HeldEmails` and is true while either count is above 0 or the count failed; `GmailActions`
takes `held` instead of `heldCount`. `npx vitest run`: 115 files, 891 tests, all pass;
`npm run typecheck` clean.

Deploy: `~/tmp/p006/deploy.sh conv`: Data no changes, Api and Web `UPDATE_COMPLETE`, 113 s.

Verified on the deployed app (`~/tmp/p006/verify-conv.mts`, user `synthetic-p3-006c`), 8 of
8: an alert under "Emails not understood" gives `{count: 1, entries: 1}`; after the user's
own stored email is deleted by its exact key (what a failed purge leaves),
`{count: 0, entries: 1}`, so "Delete them now" stays; that entry's retry answers `410` (the
email is no longer stored, research R2) and the entry goes; with another such entry, "Delete
them now" answers `200 {deleted: 0, left: 0}` and then `{count: 0, entries: 0}`, and the
review inbox is empty (`ApiFn` 27 ms for the count).

## Synthetic data cleanup

`~/tmp/p006/cleanup.mjs` deleted only this run's synthetic data: each exact
`USER#synthetic-p3-006a`, `…006b`, and `…006c` partition in the four FinanceAppP3 tables
(a `Query` on the exact `PK`, never a scan), the global `TOKEN#<hash>` items of those users'
connections (a `GetItem` by exact key, refused if the item named another user), and the
objects under `raw/<user>/` and `imports/<user>/` in `raw-ingest`.

| Where | Deleted |
|---|---|
| Reference | 4 (006a) |
| Transactions | 72 (006a) |
| Ingestion | 83 (80 of 006a, 3 of 006c) |
| Aggregates | 30 (006a) |
| Ingestion `TOKEN#` items | 0 (every synthetic connection had been disconnected, which deleted its key) |
| `raw-ingest` `raw/<user>/` | 0 (Disconnect and "Delete them now" had deleted them all) |
| `raw-ingest` `imports/<user>/` | 2 (006a's two statement files) |

`synthetic-p3-006b` wrote nothing. A dry run afterwards found 0 items and 0 objects left
everywhere. The web stack's buckets and cache table hold the built app and Next.js cache tags,
no user data, so nothing of the synthetic users is there. The real user's data was never
read or changed. No backfill or migration is needed: 006 adds no table, item, or attribute
(data-model.md).

## Still needs a person

- The Connections page in a signed-in browser, with a working connection, one imported
  statement, and an email under "Emails not understood" (quickstart.md §3 rows 1–3): the
  seven sections and their wording, the Disconnect dialog's count, the toast, and Past
  connections with the date.
- A real Gmail script after Disconnect (row 4): its next run gets `401` and stops its trigger.
- The second tab's Disconnect (row 8) and the stopped banner disappearing from every page
  after disconnecting a stopped connection (row 9), in a browser.
- "Delete them now" with a working connection in a browser (row 9a): its dialog says the
  connection keeps working.
- Row 10 in a browser: nothing on the page suggests the app is incomplete without a
  connection.
- `/connections` at 360 × 640 px in the four states of T030, with a browser accessibility
  audit.
- An "Emails not understood" entry from a real bank alert with a valid DKIM signature (an
  unknown card): the redacted samples fail DKIM on the deployed route, so the deployed check
  used a message whose subject matches no template, which is recorded before any DKIM check.
