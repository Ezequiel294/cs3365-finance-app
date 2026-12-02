# Research: Accounts and Transaction Ingestion

**Feature**: `specs/001-accounts-and-transaction-ingestion/spec.md` | **Date**: 2026-12-01

Each entry resolves an unknown from the plan's Technical Context or a place where the spec
and the design disagree. Format: decision, rationale, alternatives considered.

## R1. Amounts are not converted to USD in this feature

- **Decision**: A transaction stores `amountMinor` and `currency` only. `FxService`,
  `toUsd`, the BCCR client, and the `amountUsdCents`, `fxRate`, and `fxDate` fields are not
  built in feature 001. The transaction list totals money in and money out **per currency**.
- **Rationale**: Spec FR-038 and the clarified Assumptions; `docs/requirements-changes.md`
  (Currency row) and constitution VI: "Money MUST NOT be converted when it is received or
  spent." The 01 sequence diagrams and the class diagram still call `toUsd` on every save
  and still show a "rate unavailable" (503) branch for manual entry. They predate the
  currency decision and are updated in this feature's pull request (see plan, Diagram
  updates).
- **Alternatives considered**: Keep the diagrams' USD conversion (rejected: contradicts the
  constitution and the spec). Keep the fields but leave them empty (rejected: builds ahead of
  need, principle V).

## R2. No rollups, categories, or budgets in this feature

- **Decision**: `RollupPlanner`, `BudgetMatcher`, `Categorizer`, `Normalizer`, the
  `Aggregates` and `InvestmentTransactions` tables, and the global category seed are not
  built. Transactions are saved with no category. The "To categorize" review tab is not
  shown. The app shell lists only pages that exist in 001: Transactions and Review as primary
  items, and Accounts, Import a statement, Connections, and Sign out under More. The brand and
  `/` lead to `/transactions` until feature 04 adds the dashboard; each later feature adds its
  own items.
- **Rationale**: Principle V ("a table, route, page, or component MUST be introduced in the
  first phase that uses it"). Nothing in spec 001 reads a rollup; the transaction list sums
  its own rows. Categorization is feature 02, budgets 03, dashboard 04.
- **Alternatives considered**: Build `RollupPlanner` now so features 03 and 04 find it ready
  (rejected: ahead of need, and its per-currency shape is decided by feature 04/05).

## R3. Duplicate matching

- **Decision**: `DuplicateMatcher.findMatch(userId, candidate)` loads the account's
  transactions from 3 days before to 3 days after the candidate's `localDate`
  (`TransactionRepository.findNear`) and classifies:
  - **exact**: the candidate comes from a statement row and an existing transaction comes
    from an alert email (or the reverse), with the same `accountId`, `currency`,
    `amountMinor`, and `localDate`, and the existing transaction does not already carry the
    candidate's source. Result: `TransactionService.merge`.
  - **near**: same `accountId`, `currency`, and `amountMinor`; dates up to 3 days apart; the
    two transactions share no source; not exact; and neither lists the other in
    `declinedDuplicateIds`. Result: the candidate is saved with `possibleDuplicateOf` set and
    appears in the review inbox.
  - **none**: anything else.
  Two rows of the same statement never match each other (they share the `csv` source).
  Within one import, each existing transaction is matched to at most one row: rows are
  matched in file order, and a row whose match was already taken by an earlier row is
  matched against the remaining transactions, or saved as new when none is left.
  Manual entries take part as a source (`manual`), so a typed purchase followed by its alert
  is proposed, never merged automatically.
- **Merged fields** (FR-029, "the richer value of each field"). The kept transaction is the
  existing one for an exact match and `keepId` for a pair the user merges. Its fields become:
  - `accountId`, `currency`, `amountMinor`, `direction`: equal on both sides by the match rule.
  - `localDate`, `createdAt`, `id`: the kept transaction's. For a near pair the user chooses
    which date stays by choosing which transaction to keep.
  - `occurredAt`: the side that has one (only alerts carry a time).
  - `merchantRaw`: the kept transaction's when `merchantRaw` is in its `userSetFields`, or the
    other's when it is in theirs; otherwise the alert's, which is not cut short (BN statements
    cut it at 30 characters); otherwise the longer non-empty value.
  - `statementRef`: the statement row's; otherwise the side that has one.
  - `kind`: the statement row's, because it is resolved with the holder's IBANs
    (`bank-formats.md` §4); otherwise the kept transaction's.
  - `sources`, `sourceRefs`, `userSetFields`, `declinedDuplicateIds`: the union of both.
  - `possibleDuplicateOf`, `reviewPK`, `reviewSK`: cleared.
  The dropped transaction is deleted in the same write, and its account's `transactionCount`
  is decremented (research R6).
- **Rationale**: Spec FR-027 to FR-030 and Clarification 1 (3 days). The class diagram's
  "date window of the same day" and the 01-S04 sequence's "different amount" contradict each
  other and the 1-pager; both are corrected in this pull request.
- **Alternatives considered**: Same-day window only (rejected by Clarification 1).
  Matching by amount within a tolerance (rejected: the 1-pager says matching amount).

## R4. Declined pairs are never proposed again

- **Decision**: Dismissing a pair ("Different purchases, keep both") clears
  `possibleDuplicateOf` and the review index entry, and adds each transaction's id to the
  other's `declinedDuplicateIds`. `DuplicateMatcher` skips any pair listed there.
- **Rationale**: 1-pager 01-S04 "A pair he declines to merge is not proposed again" (FR-030).
  The design's `dismiss` only removed the flag, so a later re-match could propose the pair
  again.
- **Alternatives considered**: A separate `DECLINED#<a>#<b>` item (rejected: one more read per
  match; the list lives on items already loaded by `findNear`).

## R5. Deleting a transaction (01-S10)

- **Decision**: `DELETE /api/transactions/{id}?version=n` → `TransactionService.delete`,
  one `TransactWriteItems` that deletes the `TXN#` item with a `version` condition,
  decrements the account's `transactionCount`, and clears `possibleDuplicateOf` on a
  transaction that pointed at it. `ROWFP#` and `MSG#` claims are kept, which is what stops a
  re-import (FR-036). A failed condition returns `409` (FR-037).
- **Rationale**: `docs/backlog.md` 01-S10 ("Design to add"). There are no rollups in this
  feature to subtract (R2); feature 03/04 adds the rollup deltas to the same write.
- **Alternatives considered**: Soft delete with a `deleted` flag (rejected: every query would
  have to filter it, and the claims already prevent re-import).

## R6. Account bank and currency lock

- **Decision**: `Account.transactionCount` is incremented in the same `TransactWriteItems` as
  each manual entry and each alert's transaction, and decremented on delete and on the
  dropped side of a merge. A statement import does not write the account item per row: after
  its rows are written, `processCsv` adds the number of rows it saved to the counter in one
  update. `AccountService.update` refuses a change of `bank` or `currency` while it is
  above 0.
- **Rationale**: Spec FR-004 (from class diagram 5c). There is no index of transactions by
  account, so a counter on the account is the cheapest way to know. Writing the account item
  in every row's transaction would make the import's concurrent writes (R10) conflict on that
  one item. If a worker stops between its rows and the final update, the counter misses those
  rows until a later write; the lock then guards less, but no transaction is lost.
- **Alternatives considered**: A GSI on `accountId` (rejected: a new index for one check).
  Querying a month of transactions (rejected: incomplete).

## R7. Alert emails: retention, claims, and the review inbox

- **Decision**:
  - Raw emails are stored in the `raw-ingest` bucket under `raw/<userId>/<messageId>.eml`
    with an S3 lifecycle rule that expires `raw/` objects after **30 days** (Clarification 3,
    FR-025a). CSV uploads under `imports/` expire after 30 days too.
  - `MSG#<messageId>` is the permanent processing claim (status, reason, `transactionId`,
    `receivedAt`). It has **no TTL** and holds no email content, so a re-sent email is
    never recorded twice after its content is gone (FR-026).
  - An email that is not understood also gets an `UNPARSED#<receivedAt>#<messageId>` item
    with a DynamoDB TTL of `receivedAt + 30 days`. The review inbox lists these items; retry
    reprocesses the stored object and deletes the item only once that ends `imported` or
    `rejected` (a still-`unparsed` outcome rewrites the same item with its new reason).
    **Δ** If reprocessing throws (a DKIM `503`, a failed read or write), the `MSG#` record goes
    back to `unparsed` with its reason and the item stays, so the email is still listed and can
    be retried: the script will not send it again, because it was labelled on the first run
    (T179). A retry whose object has expired returns `410` and the item is removed.
  - DynamoDB TTL and S3 lifecycle rules delete with a delay (TTL typically within 48 hours),
    so `listUnparsed` and `retry` treat every entry whose `receivedAt` is more than 30 days
    old as gone, whatever the TTL has done: it is not listed, and a retry returns `410`.
- **Rationale**: The design's `IngestMessage.ttl` would have deleted the claim itself and
  allowed duplicates; listing unparsed emails by scanning every `MSG#` grows without bound.
- **Alternatives considered**: A sparse GSI on `MSG#` status (rejected: needs its own
  expiry handling anyway).

## R8. One Gmail connection at a time

- **Decision**: `ConnectionService.createGmail` first revokes any connection whose status is
  not `revoked` (deletes its `TOKEN#` item, sets `status = revoked`), then creates the new
  one, in one `TransactWriteItems`. `rotate` (Reconnect, "Replace the key") swaps the token on
  the same connection. Staleness: `lastSeenAt` older than 24 hours while status is `active`.
- **Rationale**: Clarification 4 and FR-019a. The design already lists past connections.
- **Alternatives considered**: Several connections (rejected by Clarification 4).

## R9. DKIM verification and MIME parsing

- **Decision**: `mailparser` (`simpleParser`) for MIME, as `bank-formats.md` §6 specifies.
  `mailauth` for DKIM signature verification, wrapped in `DkimVerifier` with an injectable DNS
  resolver; unit tests stub the resolver. Golden tests call the template parsers directly,
  because the redacted samples' signatures no longer verify (`docs/samples/README.md`).
- **Rationale**: FR-022. `mailauth` verifies DKIM signatures without sending mail and runs in
  Lambda (DNS lookups over the internet; Lambdas run outside a VPC).
- **Alternatives considered**: `dkim-verify`-style smaller packages (rejected: less
  maintained). Skipping DKIM (rejected: anyone could forge an alert to the ingest route
  with a stolen token's help).

## R10. Import throughput (SC-004: 5,000 rows in 15 s)

- **Decision**: `processCsv` parses and validates all rows first, loads every transaction of
  the account between the statement's first date − 3 days and last date + 3 days in one
  paginated query, matches duplicates in memory (each existing transaction to at most one
  row, R3), then writes rows with a concurrency of 16
  `TransactWriteItems`. No two row writes touch the same item: the account counter is
  updated once at the end (R6). `ImportWorkerFn`: 3,008 MB memory (Lambda gives CPU in
  proportion to memory), 60 s timeout. The browser polls
  `GET /api/imports/{id}` every 2 s.
- **Rationale**: One write per row is required so a bad row cannot stop the file and a
  re-run is safe (`requirements-changes.md`, Import durability). Sequential writes at
  ~20 ms each would take ~100 s for 5,000 rows. At 1,024 MB a 5,000-row import took
  10.6 s of worker time (`demo.md`, T142), over SC-004. At 1,769 MB (one full vCPU) it took
  9.9 s cold and 10.5 s warm, and at 3,008 MB 10.1 s cold and 9.8 s warm (`demo.md`,
  Phase 13). Memory barely changes it: the time goes to waiting on 5,000 conditional
  `TransactWriteItems` 16 at a time, not to CPU. 3,008 MB is kept as the best measured
  setting. The team set SC-004 to 15 s from these measurements (about 10.3 to 11.9 s from
  upload to `DONE`), recorded in `docs/requirements-changes.md` (Import speed), instead of
  putting more writes in flight, which would risk throttling for a file far larger than a
  real statement.
- **Alternatives considered**: Batch writes of 25 items (rejected: `BatchWriteItem` has no
  conditions, so the row claim and the transaction could not be atomic).

## R11. Sign-in

- **Decision**: Cognito user pool with self sign-up, email as username, and email
  verification codes sent by Cognito's default email. Custom pages `/sign-up`,
  `/sign-up/confirm`, and `/sign-in` call Server Actions that use
  `@aws-sdk/client-cognito-identity-provider` (`SignUp`, `ConfirmSignUp`, `InitiateAuth` with
  `USER_PASSWORD_AUTH`, `REFRESH_TOKEN_AUTH`). An app client with no secret. The pool and the app client are created
  in `FinanceAppP3Api` (R15). `SessionService`
  stores the ID, access, and refresh tokens in `HttpOnly`, `Secure`, `SameSite=Strict`
  cookies. `proxy.ts` (Next.js 16's renamed middleware) redirects requests without a session
  cookie to `/sign-in`; every Server Action still verifies the session.
- **Rationale**: The spec assumes signed-in users; the design names `SessionService` and
  says sign-in pages use the UI kit but does not draw them. `docs/aws-environment.md`:
  "Signed-in flows are tested by signing up through the app." The Next.js 16 docs
  (`node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md`) say Proxy is for
  optimistic checks only, not full session management.
- **Alternatives considered**: Cognito Hosted UI (rejected: a second look and feel, and a
  redirect domain to configure). Amplify (rejected: a client library for what three SDK
  calls do).

## R12. API router and validation

- **Decision**: `ApiFn` uses `@aws-lambda-powertools/event-handler`'s HTTP router (API
  Gateway HTTP API, payload v2), Zod schemas from `shared/`, and Powertools `Logger` with
  amounts, merchants, account numbers, and email bodies never logged. API Gateway's JWT
  authorizer protects `/api/*`; `/ingest/gmail*` has no authorizer and authenticates the
  bearer ingest token by its SHA-256 hash.
- **Rationale**: Class diagram 3a and sequences README conventions 1 and 5.
- **Alternatives considered**: Hand-written routing (rejected: the design names the
  Powertools router).

## R13. The `raw-ingest` CORS rule without a stack cycle

- **Decision**: The Api stack creates the bucket with **no** CORS configuration, so
  CloudFormation never manages it. The Web stack, which knows the CloudFront domain, owns the
  whole rule: an `AwsCustomResource` calls `s3:PutBucketCors` with `POST` allowed from the
  CloudFront origin and from `http://localhost:3000`, after the distribution exists. Both
  origins are in its parameters, so it runs again whenever either changes, and on delete it
  calls `s3:DeleteBucketCors`. The Api stack's outputs flow to the Web stack only.
- **Rationale**: The Web stack needs the API URL and the Api stack would need the CloudFront
  domain, a cross-stack cycle. Custom resources are Lambda-backed and allowed; their role
  name starts with the stack name.
- **Alternatives considered**: CORS `*` (rejected: wider than the architecture's "POST from
  app origin"). Two-pass deploy with a context value (rejected: a manual step that a fresh
  deploy can forget, the failure mode TECH-07 describes). A localhost rule declared in the
  Api stack as well (rejected: `PutBucketCors` replaces the whole configuration, and
  CloudFormation would restore its own rule whenever it updates the bucket).

## R14. Transport security (FR-042: TLS 1.3 or later)

- **Decision**: TLS 1.3 as a minimum is not enforceable on this platform. With the default
  `*.cloudfront.net` certificate, CloudFront's security policy cannot be chosen, and it is
  believed to be its `TLSv1` policy, which also accepts TLS 1.0 and 1.1; API Gateway's
  default endpoint is believed to accept TLS 1.2 and up. Both were measured after deploying (T143): CloudFront accepts TLS 1.0 and up, API Gateway TLS 1.2 and up, and both negotiate TLS 1.3.
  What the platform does guarantee: both endpoints negotiate TLS 1.3 with clients that
  support it, plain HTTP never reaches the app (CloudFront redirects to HTTPS; API Gateway
  serves HTTPS only), and the Gmail script's `UrlFetchApp` validates certificates by default.
  The requirement becomes "HTTPS only, with TLS 1.3 negotiated where the client supports
  it"; the minimum version the deployed endpoints accept is measured on the first deployment
  (for example with `openssl s_client -tls1_1` and `-tls1_2` against both URLs) and written
  into `requirements-changes.md`.
- **Rationale**: `docs/aws-environment.md` rules out ACM and custom domains, which a stricter
  security policy would need. A minimum version written before it is measured could be wrong
  in either direction. Following `process.md` §7, the spec and `requirements-changes.md` are
  revised before code goes beyond them.
- **Alternatives considered**: A custom domain with an ACM certificate (not allowed).

## R15. Infrastructure: stacks, prefix, and `cdk-nextjs`

- **Decision**: Prefix `FinanceAppP3`: stacks `FinanceAppP3Data`, `FinanceAppP3Api`,
  `FinanceAppP3Web`. Data holds `Transactions`, `Reference`, and `Ingestion` (on-demand,
  PITR, `RETAIN`); the other two tables of the architecture arrive with the features that use
  them. Api holds the Cognito user pool and app client, the HTTP API with its JWT authorizer,
  `ApiFn`, `ImportWorkerFn`, and the `raw-ingest` bucket. Web holds the Next.js app and the
  CORS custom resource (R13). Outputs flow Data → Api → Web only: the Web stack reads the API
  URL, the pool and client ids, and the bucket name. No physical names. The Web stack uses `cdk-nextjs` with the full workaround of
  `docs/aws-environment.md`: `DistributionIdParameter` and `InvalidationPolicy` removed right
  after the construct is created, and a property deletion override of
  `Environment.Variables.CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME` on the function of every
  function group. An `infra` test asserts that no synthesized template contains
  `AWS::SSM::Parameter` and that no function has that environment variable. Lambdas are bundled with local
  `esbuild` through `NodejsFunction` (no Docker).
- **Open risk**: `cdk-nextjs` support for Next.js 16.4. The Setup phase verifies it with a
  first `cdk synth` and `next build`; if it fails, the failure is recorded and the plan is
  revised before any workaround (constitution, Deploying).
- **Rationale**: Constitution III and AWS Environment Constraints.

## R16. Testing

- **Decision**: Vitest for unit, golden, and synth tests, run from the repository root
  across `shared/`, `api/`, `app/lib/`, and `infra/`. AWS SDK calls are mocked with
  `aws-sdk-client-mock`; there is no local DynamoDB (it would need Java or Docker). Golden
  tests read `docs/samples/` and assert every expected result in `bank-formats.md` §5 and
  §6c. Signed-in flows are checked on the deployed app by the quickstart scenarios.
- **Rationale**: Constitution IV; Docker is unavailable (`docs/aws-environment.md`). The
  automated signed-in checks are backlog item TECH-02.
- **Alternatives considered**: Jest (rejected: slower TypeScript setup; Vitest is in the
  Next.js 16 testing guides). Playwright end-to-end now (rejected: TECH-02, not in spec 001).
