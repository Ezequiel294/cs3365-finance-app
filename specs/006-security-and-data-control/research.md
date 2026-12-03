# Research: Security and Data Control

Phase 0 of [plan.md](plan.md). Each decision resolves an unknown of the Technical Context or
fixes how a requirement of [spec.md](spec.md) is met inside features 001 to 005's design.

## R1 — Where the held alert emails are counted

**Decision.** The held alert emails are the objects under `raw/<userId>/` in the
`raw-ingest` bucket, where `IngestPipeline` stores each email's content
(`RawObjectStore.putRawEmail`). `ConnectionService.heldEmails(userId)` lists that prefix
(`ListObjectsV2`, 1,000 keys a page, every page) and returns `{count, oldestReceivedAt}` over
the objects whose `LastModified` is within the last 30 days. `oldestReceivedAt` is the
earliest of those `LastModified` times.

**Rationale.** The spec counts what the product *holds* (FR-003), and the bucket is the only
place an email's content is kept: `MSG#` items hold no content, and `UNPARSED#` items hold
only a reason. Listing the prefix counts exactly what Disconnect would delete. S3 lifecycle
expiry runs asynchronously and can leave an object for a day past its 30 days, so objects
older than 30 days are left out of the count, as `listUnparsed` already treats entries older
than 30 days as gone. Volume is small: a user receives a few alerts a day, so the listing is
one page.

**Alternatives considered.** Counting `MSG#` items with a `receivedAt` within 30 days:
they are permanent records of processing, not of stored content, and an email whose storage
failed would still be counted. A counter item kept in the ingest path: one more write per
email, and it drifts when lifecycle expiry removes objects without telling it.

## R2 — Order of a disconnection, and partial failure

**Decision.** `ConnectionService.revoke(userId, connectionId)` runs in two steps:

1. The existing `TransactWriteItems`: delete `TOKEN#<hash>` and set `CONN#gmail#<id>` to
   `revoked` with `revokedAt`. If this fails, the call fails and nothing has changed
   (FR-011).
2. `purgeHeldEmails(userId)`: list `raw/<userId>/` (R1, without the 30-day filter, so
   objects that lifecycle has not yet removed also go), delete them with `DeleteObjects` in
   batches of 1,000 (`Quiet: true`, so the response lists only the keys that failed), then
   query the user's `UNPARSED#` items and delete them with `BatchWriteItem` in batches of 25,
   retrying unprocessed items once. `DynamoStore` has no batch write today, so it gains
   `batchDelete(table, keys)`, which returns the keys still unprocessed after the retry.

`revoke` returns `200 {deleted, left}`. `left` is the number of objects and entries that
could not be deleted, or `null` when the listing itself failed, so the count is unknown. A
failure in step 2 never fails the call, because the key is already refused (FR-007a).
`DELETE /api/connections/gmail/emails` runs step 2 alone ("Delete them now"). It answers
`503` when the listing fails (`left: null`), since it has nothing else to report; `revoke`
answers `200` in that case, because its key is already refused. `deleted` counts only the
objects from the last 30 days, the ones the held count showed (R1); older objects that
lifecycle has not yet removed are deleted too but not counted, so the result never reports
more deletions than the confirmation announced.

**Rationale.** The clarification fixed the order: refusing the key first means a failed
cleanup can never keep access open. The two stores cannot share a transaction, so the plan
reports what is left instead of pretending to be atomic. Deleting S3 objects first means a
leftover is always visible in the count (R1). An `UNPARSED#` entry left behind after its
object was deleted is counted in `left` until "Delete them now" removes it. Until then a
retry of it must not fail with a server error: today `ReviewService.retry` answers `410`
only for an email older than 30 days, and for a newer one `reprocessFromStore` throws when
it reads the missing object. So `RawObjectStore.getObject` maps S3's `NoSuchKey` to a
`MissingObjectError`, and `retry` treats it like an email past 30 days: it deletes the entry
and answers `410` "This email is no longer stored. Add the purchase by hand or import its
statement." (spec Edge Cases: a deleted email "can no longer be retried").

**Alternatives considered.** Purge first, then revoke: a storage error would keep the key
working, which the clarification rejected. A background retry of leftovers: the account
allows no scheduler or queue (`aws-environment.md`), so the retry is the user's "Delete them
now".

## R3 — An email in flight during a disconnection

**Decision.** Not prevented. An ingest request that authenticated before step 1 can store
its email after step 2 has listed the prefix (`ApiFn` stops at 15 s). That email is
recorded, as the spec's edge case allows, and its content then shows in the held count. The
Connections page shows the count and "Delete them now" whenever the count is above zero, so
such an email is visible and can be deleted.

**Rationale.** Closing the window would need a second token check after every email is
stored, on every ingest call, to cover a race that a few seconds of a page's life would also
reveal. The count already makes any leftover visible.

**Alternatives considered.** Re-checking the token after `putRawEmail` and deleting the
object if it is gone: one more `GetItem` on every email for a rare case.

## R4 — Disconnecting a connection that is already disconnected

**Decision.** `revoke` of a connection whose status is `revoked` answers `409` "That
connection is already disconnected." and changes nothing; the page shows the current state.
An unknown id stays `404`.

**Rationale.** The spec's edge case ("already replaced or disconnected in another tab or
device"). Today `revoke` writes `revoked` again and moves `revokedAt`, which would change the
date FR-005 shows.

**Alternatives considered.** Returning `200` with a fresh purge: it would hide the other
tab's action, and "Delete them now" already covers the purge.

## R5 — How fast the key is refused

**Decision.** `IngestionRepository.getToken` reads `TOKEN#<hash>` with `ConsistentRead`.
`DynamoStore.get` takes no read options today, so it gains an optional `{consistent: true}`;
every other caller keeps the eventually consistent read.
Step 1 of R2 deletes that item synchronously, so the next request that reads it is refused.

**Rationale.** SC-001 allows 5 seconds. An eventually consistent read usually reflects a
delete within a second, but not always. A strongly consistent read of one item costs one
read unit instead of half of one, and it makes "immediately" (FR-008) literally true.

**Alternatives considered.** Keeping the eventually consistent read: almost always within
SC-001, but the guarantee would rest on DynamoDB's typical behavior rather than on the read.

## R6 — Routes

**Decision.** Two new routes under the existing `ConnectionsRouter`, and one changed:

- `GET /api/connections/gmail/emails` returns `HeldEmails {count, oldestReceivedAt?}`.
- `DELETE /api/connections/gmail/emails` returns `PurgeResult {deleted, left}`.
- `DELETE /api/connections/{id}` now returns `200 PurgeResult` instead of `204`.

They sit under the existing `/api/{proxy+}` route with the Cognito authorizer, so API
Gateway does not change. The path has two segments after `connections`, so it never matches
`DELETE /api/connections/{id}`.

**Rationale.** `GET /api/connections` is also read by the stale banner on every page. A
separate route keeps the bucket listing off every page load; only the Connections page reads
the count.

**Alternatives considered.** Adding `heldEmails` to `GET /api/connections`: it would list the
bucket on every page, for the banner, which never shows it.

## R7 — The Connections page

**Decision.** The page stays server-rendered and gains sections in this order: the Gmail
connection (status, last contact, what it reads, the held count and oldest date, the 30-day
retention, the actions), statement import (reads only the files you choose, files deleted
after 30 days, transactions kept), manual entry (only what you type), and "What the app
doesn't have" (no linked bank account, no bank or email password, nothing shared with
anyone, no transaction data sent to any third party). Past connections show their
disconnection date. `GmailActions` receives the held count, so the Disconnect confirmation
states it, and it shows "Delete them now" whenever the count is above zero or could not be
read, with or without a working connection. Spec FR-007a keeps the button until no held emails are left, so emails a
failed purge left behind keep it even after the user connects again. With a working
connection the button also deletes emails received since, which the confirmation says,
and the connection keeps working; it is the same purge as R2's step 2. The wording is built by pure functions in `app/lib/access-labels.ts`, which
are unit tested. The exact wording is in [contracts/api.md](contracts/api.md#connections-page).

The held count is read on its own: when listing the bucket fails, the page still renders,
the held line says the number couldn't be checked, and Disconnect stays available, with a
confirmation that names no number. A storage error must never stand between the user and
withdrawing access (spec FR-007a, FR-008).

**Rationale.** Constitution III: pages render on the server, and client components only
where the browser is needed (`GmailActions` already holds the dialogs). Keeping the wording
in pure functions follows 004's presentation functions (`dashboard-labels.ts`).

**Alternatives considered.** A separate "Privacy" page: 06-S02 asks for *one* screen, and
`/connections` is already where the More menu sends the user for access.

## R8 — Encryption at rest

**Decision.** FR-013 is met by the services' own encryption: every DynamoDB table is
encrypted at rest with AES-256 under an AWS owned key, and every S3 bucket encrypts new
objects with SSE-S3 (AES-256). The `raw-ingest` bucket, the one bucket that holds user data,
states `BucketEncryption.S3_MANAGED` explicitly, and an assertion in
`infra/test/synth.test.ts` checks that it has an AES256 default encryption rule and that no
table sets `SSESpecification.SSEEnabled` to `false`. No KMS key is created.

The assertion covers `raw-ingest` only. The web stack's buckets are created by `cdk-nextjs`
and hold the built app, not user data; when they set no rule, S3 still encrypts their
objects with SSE-S3 by default, but the template shows nothing an assertion could check.

The same test asserts that `ApiFn`'s policy allows `s3:List*` on the `raw-ingest` bucket and
`s3:DeleteObject*` on its objects, which `grantReadWrite` grants (Constitution Check III),
so purge cannot reach production without the permission it needs.

**Rationale.** KMS keys are not allowed (`aws-environment.md`), and both defaults already
use AES-256. Stating the bucket's rule makes the requirement visible in the code, and the
assertion fails a change that would turn it off. Setting S3 encryption on an existing bucket
updates it in place.

**Alternatives considered.** A customer-managed KMS key: not allowed in the account.

**Note on backups.** The tables have point-in-time recovery (35 days). Email content is
never in a table (R1), and the bucket is not versioned, so deleting an object deletes the
content. `UNPARSED#` items hold a reason ("Card ending 1111 isn't linked to an account") and
a Message-ID, and their deletion reaches the recovery window only after 35 days. This is
recorded rather than changed: those items carry no email content.

## R9 — No transaction data to third parties

**Decision.** FR-014 is checked by a unit test, `api/test/unit/outbound-calls.test.ts`,
with two parts:

1. It scans the non-test sources of `api/src/`, `shared/`, and `app/` for the identifier
   `fetch` and for imports of `http`, `https`, `dns`, `net`, or `undici` (with or without the
   `node:` prefix). It fails unless every hit is in an allowed file:
   `api/src/fx/bccr-rate-provider.ts` (the BCCR rate, which sends no user data),
   `app/lib/api-client.ts` (the front end calling the product's own API),
   `app/(app)/import/ImportWizard.tsx` (the presigned upload to the product's own bucket),
   and `api/src/gmail-script/code.ts` (the script text, which runs in the user's Google
   account and calls only the product's API).
2. It reads the runtime `dependencies` of the root, `api/`, and `infra/` `package.json` files
   and fails on any package not in a reviewed list. `mailauth`, which looks up the banks'
   public DKIM keys in DNS, is on that list. The list contains no analytics, advertising, or
   tracking package.

Logs stay in the account's CloudWatch. The ways *in* are checked by the synth test of R8:
the HTTP API has only `/api/{proxy+}` (signed in) and `/ingest/{proxy+}` (the Gmail key),
which is what SC-003's "no other way for data to reach it" rests on.

**Rationale.** The product has exactly these outbound calls today. A test that lists them
turns "never transmitted to a third party" into a check that fails when someone adds an
analytics script or a new outbound call without reviewing it.

**Alternatives considered.** A statement in the README only: it would not fail when the code
changes.

## R10 — The key never kept on the device

**Decision.** SC-005 is already met by feature 001: the key is returned only by
`createGmail` and `rotate`, held in `GmailActions`' React state while the setup panel is
open, and never written to cookies, `localStorage`, or `sessionStorage`. The R9 test also
fails if `app/(app)/connections/` uses `localStorage`, `sessionStorage`, or `document.cookie`.

**Rationale.** It turns the token custody NFR into a check without changing behavior.

## R11 — Logging

**Decision.** `revoke` and `purgeHeldEmails` log one line each with counts only
(`deleted`, `left`) and the connection id. They never log Message-IDs, object keys, or
reasons.

**Rationale.** Constitution VII and the 1-pager's logging NFR. A Message-ID can identify an
email, and an object key contains it.
