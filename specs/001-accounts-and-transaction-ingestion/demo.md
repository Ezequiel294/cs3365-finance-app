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
