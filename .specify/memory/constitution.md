<!--
Sync Impact Report
- Version change: template (unversioned) → 1.0.0
- Principles (template placeholders → defined):
  - [PRINCIPLE_1_NAME] → I. Every Requirement Traces to a 1-Pager Story
  - [PRINCIPLE_2_NAME] → II. Behavior in the Spec, Structure in the Plan
  - [PRINCIPLE_3_NAME] → III. The Stack and the Diagrams Are Fixed
  - [PRINCIPLE_4_NAME] → IV. Test-First, and Every Story Phase Leaves the App Working
    (NON-NEGOTIABLE)
  - [PRINCIPLE_5_NAME] → V. Nothing Is Built Ahead of Need
  - Added: VI. Money Is Described Honestly
  - Added: VII. Secrets and User Data Stay Protected
- Added sections: AWS Environment Constraints; Development Workflow and Quality Gates
- Removed sections: none
- Templates reviewed (not modified by this command; they read the constitution at runtime):
  - .specify/templates/plan-template.md: "Constitution Check" gate applies principles I–VII
  - .specify/templates/spec-template.md: user stories carry 1-pager IDs (Principle I)
  - .specify/templates/tasks-template.md: tests-first per story phase (Principle IV)
- Follow-up TODOs: none
-->

# Finance App Constitution

## Core Principles

### I. Every Requirement Traces to a 1-Pager Story

- Every spec-kit user story MUST be a story from a 1-pager in `docs/one-pagers/`, and its
  title MUST start with that story's ID (for example `01-S03`).
- Every acceptance criterion of a story MUST become at least one acceptance scenario.
- Every scenario and functional requirement MUST trace to a story or one of its criteria.
  Anything that fits a story's intent but is not in the 1-pager MUST be recorded in
  `docs/requirements-changes.md` in the same feature. Anything else MUST be removed, and
  added to `docs/backlog.md` if it is still wanted.
- The 1-pagers MUST NOT be edited. Where they and the design disagree,
  `docs/requirements-changes.md` wins.

**Rationale:** the 1-pagers are the original requirements. Traceability is what lets a
reviewer check that each story was specified, tested, and built, and nothing else was.

### II. Behavior in the Spec, Structure in the Plan

- `spec.md` MUST describe observable behavior only. It MUST NOT name a framework, library,
  module, table, or AWS service.
- Structural decisions MUST live in `plan.md`, `research.md`, and `data-model.md`.

**Rationale:** a spec written in terms of behavior can be reviewed against the 1-pagers
and tested from the outside. Implementation choices change; the behavior a story promises
does not.

### III. The Stack and the Diagrams Are Fixed

- The stack MUST be Next.js with the AWS architecture in `docs/diagrams/architecture.md`,
  deployed with AWS CDK. A plan MUST work within it and MUST NOT choose a new one.
- The diagrams in `docs/diagrams/` (context model, architecture, sequence diagrams, class
  diagram, bank formats) are the design. When a plan makes a structural decision that
  differs from them or adds to them, the affected diagram MUST be updated in the same pull
  request.
- Pages and their charts MUST be rendered on the server. Charts are hand-written SVG and
  HTML, and styling uses Tailwind CSS from one set of design tokens. No component library
  and no chart library is added. Client components are limited to what needs the browser
  (navigation menu, dialogs and their forms, pickers, copy buttons, toasts, the import
  wizard).
- Every page MUST have loading, empty, and error states, and MUST work in a phone browser
  at 360 px wide.
- Every create, edit, and delete from the UI MUST go through a Server Action that calls the
  back-end API with the signed-in user's token. The one direct write from the browser is a
  statement upload, sent to storage with a short-lived presigned POST that the API issues.

**Rationale:** the design was finished before Part 3 began. Holding the stack and the
diagrams fixed keeps every feature consistent with the others and keeps the design
documents true.

### IV. Test-First, and Every Story Phase Leaves the App Working (NON-NEGOTIABLE)

- In every user-story phase, tests MUST be written first and MUST fail before the story's
  implementation tasks run.
- Ingestion stories MUST include golden tests on the real bank alerts and statements in
  `docs/samples/`.
- At the end of each story phase the app MUST build and every test MUST pass. The phase's
  last task MUST record the demo steps that show the story working.
- External services (the exchange-rate API, market price APIs, email) MUST be tested with
  mocked HTTP responses, never with live credentials.

**Rationale:** failing tests first prove the tests check the story. A working app at every
phase boundary means a phase can be demonstrated, reviewed, or shipped on its own.

### V. Nothing Is Built Ahead of Need

- Tasks MUST keep spec-kit's grouping: Setup, Foundational, one phase per user story, then
  Polish.
- Foundational MUST hold only what the first story phase needs. A table, route, page, or
  component MUST be introduced in the first phase that uses it.
- Features MUST be taken up in dependency order. Accounts and ingestion come first, because
  every other feature reads transactions.

**Rationale:** the deadline is fixed. Work done ahead of a story is work that may not be
needed, and it hides which story each part of the code belongs to.

### VI. Money Is Described Honestly

These are product invariants from `docs/vision.md`, `docs/personas.md`, and
`docs/requirements-changes.md`. Every feature MUST preserve them:

- Every amount MUST be stored in the currency it happened in. A conversion between colones
  and US dollars MUST be recorded only when money actually changes currency (an exchange,
  or a transfer between accounts in different currencies), at the rate actually applied.
  Money MUST NOT be converted when it is received or spent.
- Totals and budgets MUST be kept per currency. A figure that combines both currencies MUST
  appear only where it is needed (such as net worth), converted at the latest reference
  rate, labeled as an estimate with that rate and its date, and never stored.
- Every amount MUST be stored and computed in integer minor units (cents and céntimos),
  never as a floating-point number.
- A transaction recognized as a transfer between the user's own accounts MUST NOT be counted
  as income or spending. How transfers are recognized, and whether their two sides are
  paired, is decided by the features.
- An investment's value MUST be shown net of the fees it would take to cash it out, where
  those fees are known.
- The app MUST be fully usable without linking any bank account. Manual statement import is
  a first-class path, not a fallback.
- The app MUST stay usable by someone with one account and one currency who configures
  nothing. Multi-account and multi-currency features MUST NOT be prerequisites for basic
  use.
- The app describes what money has done and what it is worth. It MUST NOT recommend, rank,
  or give financial advice.

**Rationale:** these details are why the product exists. Existing trackers get exactly these
wrong, and getting them wrong once is enough for the people it serves to stop trusting it.

### VII. Secrets and User Data Stay Protected

- The repository is public. A secret MUST NOT appear in code, a file, an environment
  variable, or a log. Configuration secrets live in SSM Parameter Store and are read at
  runtime; only parameter names are passed as environment variables.
- The value of the exchange-rate API token MUST never be read, printed, logged, or stored by
  a person or an agent.
- AWS credential files MUST NOT be opened, printed, copied, or changed, and no profile other
  than the one named in `docs/aws-environment.md` may be used.
- Logs MUST NOT contain amounts, merchants, account numbers, or email bodies.
- Every API request on behalf of a user MUST be authenticated, and every read and write of
  user data MUST be scoped to that user. The one shared exception is the global category
  catalog: it is written only at deploy time and is read-only to users.

**Rationale:** the product handles personal financial data and runs from a public
repository. A leaked secret or a cross-user read cannot be undone.

## AWS Environment Constraints

`docs/aws-environment.md` holds the full detail. Every plan MUST work within these limits:

- **Region.** Only `us-east-2`. CloudFront is used with its default `*.cloudfront.net`
  domain; custom domains, ACM, Lambda@Edge, and WAF are unavailable.
- **Allowed in a stack.** Lambda, DynamoDB, S3, CloudFront (including CloudFront Functions),
  API Gateway, Cognito user pools, CloudWatch Logs and metrics, reading SSM parameters, and
  IAM roles whose names start with `FinanceApp`. Anything else (VPC, EC2, NAT, SQS, SNS,
  EventBridge, Step Functions, SES, KMS keys, Secrets Manager, Route 53, creating SSM
  parameters) MUST NOT be used.
- **Capacity.** On-demand and serverless options only, never provisioned capacity.
- **Naming.** Stack, table, function, and role names start with a Part 3 prefix beginning
  with `FinanceApp`, chosen in the first plan. Physical names (`tableName`, `functionName`,
  `bucketName`, `roleName`, and similar) MUST NOT be set. Stacks with another prefix and the
  `CDKToolkit` stack MUST NOT be touched, and `cdk bootstrap` is never run.
- **`cdk-nextjs`.** Its `DistributionIdParameter` and `InvalidationPolicy` children MUST be
  removed before the first deploy, and `cdk synth` MUST confirm that no template contains
  `AWS::SSM::Parameter` before any `cdk deploy`.
- **Deploying.** One deploy at a time. A deploy that fails because a service or permission
  is not allowed MUST NOT be worked around; the error is recorded and the approach changed
  within the design.
- **Tooling.** Node.js 24 and TypeScript; no Docker. Every npm project or workspace has an
  `.npmrc` pointing at `https://registry.npmjs.org/`.
- **Supported banks.** Ingestion reads BAC Credomatic and Banco Nacional formats only, as
  described in `docs/diagrams/bank-formats.md`.

## Development Workflow and Quality Gates

`docs/process.md` holds the full detail.

- **Units of work.** The constitution is built on the `constitution` branch. Each feature is
  built on `feature/NNN-slug`, with its artifacts in `specs/NNN-slug/`. A feature is one
  1-pager unless both team members agree to split or merge them. Each person has at most one
  active feature at a time.
- **Pull requests.** Each unit has one pull request into `main`, opened as a draft once its
  first artifact is committed. The other team member MUST approve it, and it MUST be merged
  with a merge commit; squash and rebase merges are not used.
- **Commits.** Every spec-kit command's raw output MUST be committed before any edit, as
  `speckit(<step>): generated <artifact>`, and the same commit appends the exact prompt and
  context files to `docs/part3/prompts.md`. Every later change is its own commit,
  `revise(<step>): <what changed>`, with a body stating why and which 1-pager, diagram, or
  decision it comes from. A spec-kit artifact MUST NOT be edited in the same commit as its
  generated output.
- **Implementation.** When implementing shows that `spec.md`, `plan.md`, or `tasks.md` is
  wrong or incomplete, the artifact MUST be fixed in a `revise(implement)` commit before the
  code goes beyond it. `/speckit-converge` MUST be run before a feature is called done.
- **Definition of Done.** A feature is done when every task in its `tasks.md` is checked and
  every automated test passes; `/speckit-analyze` reports no CRITICAL findings; every diagram
  affected by a structural decision is updated, and every changed Mermaid block renders; it is deployed to AWS and its stories'
  scenarios were checked on the deployed app; and its pull request is approved and merged
  with a merge commit.

## Governance

- This constitution supersedes other practices. `docs/process.md` and
  `docs/aws-environment.md` hold the detailed rules it summarizes; `AGENTS.md` holds runtime
  guidance for agents. A change to either document that alters a rule stated here MUST be
  accompanied by an amendment to this constitution in the same pull request.
- **Amendments** are made on a branch with its own pull request, follow the raw-then-revise
  commit rules above, and MUST be approved by the other team member before merging.
- **Versioning** follows semantic versioning: MAJOR for removing or redefining a principle,
  MINOR for adding a principle or section or materially expanding guidance, PATCH for
  clarifications and wording.
- **Compliance.** Every `plan.md` MUST pass the Constitution Check against principles I–VII
  before research and again after design. A violation MUST be justified in the plan's
  Complexity Tracking table or removed. `/speckit-analyze` treats a conflict with a MUST in
  this constitution as CRITICAL. The reviewer of each pull request checks compliance.

**Version**: 1.0.0 | **Ratified**: 2026-11-28 | **Last Amended**: 2026-11-28
