# Demo: Accounts and Transaction Ingestion

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`.

## Phase 1: Setup

What it shows: the design documents match the plan, and the workspaces build.

1. `node <validator>/check.mjs docs/diagrams/*.md docs/diagrams/sequences/*.md`, where the
   validator runs `mermaid.parse` (mermaid 11 with jsdom) on every Mermaid block: all blocks of
   the five changed diagram files parse (38 of 38).
2. `npm install` at the root installs the app and the `api` and `infra` workspaces from
   `https://registry.npmjs.org/` (each has its own `.npmrc`).
3. `npx next build` builds the starter app with Next.js 16.4.6 (Turbopack, Cache Components).
4. `cd infra && <aws-env> npx cdk synth --quiet` synthesizes `FinanceAppP3Web` with
   `cdk-nextjs` 0.8.0, which runs `next build` with its deployment adapter. The template has no
   `AWS::SSM::Parameter` resource and no `CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME` variable, and
   the distribution redirects HTTP to HTTPS. Research R15's open risk (cdk-nextjs with
   Next.js 16.4) is closed: both commands succeed.

Notes:

- `cdk synth` warns that the distribution's `minimumProtocolVersion` has no effect with the
  default CloudFront certificate, "whose security policy is fixed at TLSv1". That is what
  research R14 expected; T143 measures it on the deployed app.
- The CDK synthesizer is set with `generateBootstrapVersionRule: false`, so no template
  carries the `BootstrapVersion` parameter, whose type names `AWS::SSM::Parameter::Value`.

## Phase 2: Foundational

What it shows: sign-in, the app shell, the API skeleton, the `Reference` table, and the three
stacks, deployed.

Tests (write-first confirmed failing, then passing): `npm test` runs 36 tests across
`api` (error handler, logger redaction, auth context), `app/lib` (session, API client), and
`infra` (synth). The synth test asserts no `AWS::SSM::Parameter`, no
`CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME`, no physical names, on-demand DynamoDB, HTTP→HTTPS on
every CloudFront behavior, the `Reference` table with PITR and RETAIN, and a JWT authorizer
on `/api/{proxy+}`. `npm run typecheck` is clean.

Deploy: `cd infra && <aws-env> npx cdk deploy --all --require-approval never`. All three
stacks reached `CREATE_COMPLETE`:

- `FinanceAppP3Data`: ✅ (the `Reference` table)
- `FinanceAppP3Api`: ✅
- `FinanceAppP3Web`: ✅

Stack outputs:

- App URL (CloudFront): `https://d1e1bv50ijakn8.cloudfront.net`
- API URL (API Gateway): `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`
- Cognito user pool `us-east-2_Kvdey1Rqy`, app client `5mng0a0p212e5bi6e13oooqj73`
- `ApiFn`: `FinanceAppP3Api-ApiFnE0725F78-e04uOCsUMA1T`

Verified on the deployed app (no sign-up, because the agent role cannot create Cognito users
and confirming a sign-up needs a mailbox):

- `GET /` returns 307 to `/sign-in` (the proxy redirect), and `http://…/sign-in` returns
  301 to `https://…/sign-in` (FR-042, HTTP→HTTPS).
- `/sign-in`, `/sign-up`, `/sign-up/confirm` render (200); the sign-in page shows the
  "Sign in" heading.
- A headless-Chrome run at 360 px: signing in with a wrong password shows "Email or password
  is wrong.", sign-up with a bad email and short password shows the two field errors, and the
  page's `scrollWidth` is 360 (nothing scrolls sideways).
- `GET /api/accounts` on the API URL with no token returns `401 {"message":"Unauthorized"}`
  from the JWT authorizer, before `ApiFn` runs.

Demo steps for a person (sign-up needs a real mailbox):

1. Open `https://d1e1bv50ijakn8.cloudfront.net`; it redirects to `/sign-in`.
2. "Create an account", enter an email and a password (8+ chars, a number, upper and lower
   case), submit.
3. Enter the code Cognito emails, confirm, then sign in.
4. The signed-in landing page appears; "Sign out" is under the More menu and returns to
   `/sign-in`.

Still needs a person: a real sign-up with a mailbox (SC-001/SC-002 timings are measured in
US2).
