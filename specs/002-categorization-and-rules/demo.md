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
