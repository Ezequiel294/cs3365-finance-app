# Personal Finances App

**CS 3365 - Fall 2026 - Project 3: Spec-Driven Development**

By Keisy Núñez Fallas and Ezequiel Buck Martínez

Repository: <https://github.com/Ezequiel294/cs3365-finance-app>

---

## 1. Repository and Tooling

The code and every spec-kit artifact are in the public repository
<https://github.com/Ezequiel294/cs3365-finance-app>, on `main`. The constitution is in
[`.specify/memory/constitution.md`](../.specify/memory/constitution.md), each feature's
artifacts are in [`specs/`](../specs/), and every prompt we gave is in
[`docs/part3/prompts.md`](part3/prompts.md). Part 2 stays on the tag `part2-final` and the
`attempt*` branches.

We used **spec-kit 1.4.5**
([`4ac535f`](https://github.com/Ezequiel294/cs3365-finance-app/commit/4ac535f)), installed
for two agents, and we split the work by step:

| Person | Tool | Steps |
|---|---|---|
| Ezequiel Buck | Claude Code (Claude Opus 5.5) | constitution, and specify, clarify, plan, and tasks for all seven features, plus an analyze run before each implementation |
| Keisy Núñez | Kiro CLI sub-agents (Claude Opus 5.5) | implement, converge, and the final analyze runs for all seven features, and the fixes that followed them |

We chose this split so that one feature could be built while the next one was being
specified. Each Kiro sub-agent worked on its own in a separate worktree, from a prompt that
is copied in full in [`prompts.md`](part3/prompts.md).

**Commit rule.** Since the brief grades the changes we make to what spec-kit generates, every
step is committed twice (section 3 of [`process.md`](process.md)). The raw output is committed first,
unedited, as `speckit(<step>): generated <artifact>`, and each change follows as
`revise(<step>): <what changed>`, with a body that gives the reason. The prompt of a step is
added to `prompts.md` in the same commit as its raw output. Pull requests are merged with
merge commits only, so the raw and revise commits stay visible. On `main` there are **102
`speckit(...)` commits** and **269 `revise(...)` commits** (52 specify, 9 clarify, 59 plan, 42
tasks, 23 analyze, 69 implement, 6 converge, and 9 constitution).

| PR | What it holds | Commits | Files | Lines | Tests at merge |
|---|---|---|---|---|---|
| [#3](https://github.com/Ezequiel294/cs3365-finance-app/pull/3) | Constitution 1.0.0: raw output and seven revisions | 8 | 3 | +197/−36 | — |
| [#4](https://github.com/Ezequiel294/cs3365-finance-app/pull/4) | Constitution 1.1.0: the pull request approval rule | 1 | 2 | +11/−7 | — |
| [#5](https://github.com/Ezequiel294/cs3365-finance-app/pull/5) | 001 Accounts and transaction ingestion | 85 | 234 | +21,866/−4,373 | 301 |
| [#6](https://github.com/Ezequiel294/cs3365-finance-app/pull/6) | 002 Categorization and rules | 52 | 106 | +6,511/−360 | 452 |
| [#7](https://github.com/Ezequiel294/cs3365-finance-app/pull/7) | 003 Budgets and limits | 42 | 83 | +5,352/−245 | 576 |
| [#8](https://github.com/Ezequiel294/cs3365-finance-app/pull/8) | 004 Dashboard and insights | 52 | 92 | +5,545/−229 | 696 |
| [#9](https://github.com/Ezequiel294/cs3365-finance-app/pull/9) | 005 Multi-currency and FX | 42 | 74 | +4,707/−200 | 821 |
| [#10](https://github.com/Ezequiel294/cs3365-finance-app/pull/10) | Docs only: the sub-agents' full prompts, the Mermaid rule in section 8 of `process.md`, and a note on 004's backfill | 11 | 3 | +1,015/−3 | — |
| [#11](https://github.com/Ezequiel294/cs3365-finance-app/pull/11) | 006 Security and data control | 35 | 44 | +3,116/−92 | 891 |
| [#12](https://github.com/Ezequiel294/cs3365-finance-app/pull/12) | 007 Investments and net worth | 55 | 96 | +9,519/−163 | 1,102 |
| [#13](https://github.com/Ezequiel294/cs3365-finance-app/pull/13) | Docs only: this report | 1 | 2 | +388/−1 | — |
| [#14](https://github.com/Ezequiel294/cs3365-finance-app/pull/14) | Docs only: the demo video link | 1 | 1 | +1/−1 | — |
| [#15](https://github.com/Ezequiel294/cs3365-finance-app/pull/15) | Docs only: why we stopped at constitution 1.1.0, the walkthrough video link, and the last three pull requests | 1 | 1 | +15/−7 | — |

---

## 2. Constitution

The constitution was generated with the prompt below, given in Claude Code:

    /speckit-constitution @docs/process.md @docs/aws-environment.md @docs/vision.md @docs/personas.md @docs/diagrams/architecture.drawio @docs/diagrams/architecture-aws.jpg @docs/diagrams/architecture.md

We gave it our own process rules ([`process.md`](process.md)), the limits of the AWS account
([`aws-environment.md`](aws-environment.md)), the product rules from the vision (currencies
kept apart, own-account transfers not counted, investments valued net of fees), the
personas, and the Part 2 architecture ([`architecture.md`](diagrams/architecture.md), the
draw.io file, and its image). The raw output
([`5b2ee56`](https://github.com/Ezequiel294/cs3365-finance-app/commit/5b2ee56)) already had
all seven principles, a summary of the AWS limits, and a summary of the process. We checked
it against `process.md`, `requirements-changes.md`, section 1 of `backlog.md`, and
`aws-environment.md`, and made the changes below
([PR #3](https://github.com/Ezequiel294/cs3365-finance-app/pull/3) and
[PR #4](https://github.com/Ezequiel294/cs3365-finance-app/pull/4)).

| Commit | What changed | Why |
|---|---|---|
| [`88be48d`](https://github.com/Ezequiel294/cs3365-finance-app/commit/88be48d) | VI: every amount is stored in its own currency, and a conversion is recorded only when money actually changes currency. Totals and budgets are kept per currency | The raw text said colones and dollars are "kept distinct", which contradicted `requirements-changes.md` (USD base). Neither matched how money moves, since converting money when it is received or spent records an exchange that never happened |
| [`55cb5d6`](https://github.com/Ezequiel294/cs3365-finance-app/commit/55cb5d6) | Added page states and 360 px (III), integer minor units (VI), and no amounts, merchants, account numbers, or email bodies in logs (VII) | Section 1 of `backlog.md` requires these on every item, and without them plans and tasks would not be checked against them |
| [`5184b6b`](https://github.com/Ezequiel294/cs3365-finance-app/commit/5184b6b) | VI: only a transaction *recognized* as an own-account transfer is left out of income and spending | The raw text promised more than the design does, since pairing the two sides of a transfer is in the backlog |
| [`b717c87`](https://github.com/Ezequiel294/cs3365-finance-app/commit/b717c87) | VII: the global category catalog is the one shared exception to per-user scoping | The architecture seeds sixteen global categories that every user reads, so the raw rule broke the design |
| [`78dd05a`](https://github.com/Ezequiel294/cs3365-finance-app/commit/78dd05a) | III: the statement upload by presigned POST is the one direct write from the browser | The architecture sends statements to S3 this way, so a plan that follows it would otherwise fail the Constitution Check |
| [`3686657`](https://github.com/Ezequiel294/cs3365-finance-app/commit/3686657) | Definition of Done: every changed Mermaid block renders | Two Mermaid syntax errors reached `main` in Part 2 (backlog TECH-01) |
| [`6ce9e3a`](https://github.com/Ezequiel294/cs3365-finance-app/commit/6ce9e3a) | Removed the Sync Impact Report comment | spec-kit writes it as scratch for reviewing an amendment, and it stayed in the raw commit only because the raw output is committed unedited |
| [`dd0602b`](https://github.com/Ezequiel294/cs3365-finance-app/commit/dd0602b) | Version 1.1.0: the other team member reviews a PR before merging, and approval in the team chat also counts | The brief asks only that changes are shown in pull requests, and PR #3 was approved outside GitHub. Changed in `process.md` at the same time, as the Governance section requires |

The constitution also points to supporting files that every step reads.
[`process.md`](process.md) holds our branch, commit, and Definition of Done rules,
[`aws-environment.md`](aws-environment.md) holds the account limits (one region, the allowed
services, no scheduler, the `cdk-nextjs` workaround), and
[`requirements-changes.md`](requirements-changes.md) records every place the design departs
from the 1-pagers. The diagrams in [`docs/diagrams/`](diagrams/) are fixed by principle III,
and each feature updated the ones its plan changed in the same pull request. The only later
change to these files that came from the constitution is
[`2cea7c8`](https://github.com/Ezequiel294/cs3365-finance-app/commit/2cea7c8), which copied
the Mermaid rule into section 8 of `process.md` so the two lists of the Definition of Done agree.

### Why we stopped

We considered version 1.1.0 good enough because, before any feature was specified, we went
back and forth between it and the design documents, the diagrams, the personas, and the rest
of its inputs until we judged that it matched them. No amendment was needed after
[`dd0602b`](https://github.com/Ezequiel294/cs3365-finance-app/commit/dd0602b): all seven
features were specified, planned, built, and merged under version 1.1.0, and no later commit
touches `.specify/memory/`. The constitution was still used as a check in every step. The
analyze runs raised 11 CRITICAL findings against its principles (listed in
[Section 6](#6-additional-artifacts)), and 10 of them were closed by changing a feature
artifact, `requirements-changes.md`, or the code through a new task, not the constitution.
For example, 007's final analyze runs kept finding spec rules that 1-pager 07 does not state,
and each was fixed with a row in `requirements-changes.md` instead of loosening principle I.
The one finding that questioned the constitution's own wording was 005's token read: an
implement sub-agent decrypted the BCCR token to check the rate series, which principle VII
forbids even though the prompt allowed the check. It was disclosed
([`aa2ef61`](https://github.com/Ezequiel294/cs3365-finance-app/commit/aa2ef61)), and we
decided not to rotate the token
([`69aa5bf`](https://github.com/Ezequiel294/cs3365-finance-app/commit/69aa5bf)). Whether VII
needs an amendment for checks like that one is still open.

---

## 3. Specs

We made one feature per 1-pager, in dependency order, so the seven features cover the seven
1-pagers. Every spec was generated with the same pattern of prompt:

    /speckit-specify SPECIFY_FEATURE_DIRECTORY=specs/001-accounts-and-transaction-ingestion Accounts and transaction ingestion (1-pager 01) @docs/one-pagers/01-accounts-and-transaction-ingestion.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/01-accounts-and-ingestion.md @docs/diagrams/bank-formats.md @docs/personas.md
    /speckit-specify SPECIFY_FEATURE_DIRECTORY=specs/002-categorization-and-rules Categorization and rules (1-pager 02) @docs/one-pagers/02-categorization-and-rules.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/02-categorization-and-rules.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md
    /speckit-specify SPECIFY_FEATURE_DIRECTORY=specs/003-budgets-and-limits Budgets and limits (1-pager 03) @docs/one-pagers/03-budgets-and-limits.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/03-budgets-and-limits.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md @specs/002-categorization-and-rules/spec.md
    /speckit-specify SPECIFY_FEATURE_DIRECTORY=specs/004-dashboard-and-insights Dashboard and insights (1-pager 04) @docs/one-pagers/04-dashboard-and-insights.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/04-dashboard-and-insights.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md @specs/002-categorization-and-rules/spec.md @specs/003-budgets-and-limits/spec.md
    /speckit-specify SPECIFY_FEATURE_DIRECTORY=specs/005-multi-currency-and-fx Multi-currency and FX (1-pager 05) @docs/one-pagers/05-multi-currency-and-fx.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/05-multi-currency-and-roles.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md @specs/002-categorization-and-rules/spec.md @specs/003-budgets-and-limits/spec.md @specs/004-dashboard-and-insights/spec.md
    /speckit-specify SPECIFY_FEATURE_DIRECTORY=specs/006-security-and-data-control Security and data control (1-pager 06) @docs/one-pagers/06-security-and-data-control.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/06-security-and-data-control.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md
    /speckit-specify SPECIFY_FEATURE_DIRECTORY=specs/007-investments-and-net-worth Investments and net worth (1-pager 07) @docs/one-pagers/07-investments-and-net-worth.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/07-investments-and-net-worth.md @docs/personas.md

| Context file | Why it was added |
|---|---|
| The feature's 1-pager | The stories and acceptance criteria. Principle I requires every criterion to become a scenario |
| [`requirements-changes.md`](requirements-changes.md) | Overrides the 1-pager where the design departs from it (for example, Gmail alerts instead of bank connections) |
| [`backlog.md`](backlog.md) | Adds stories the design was missing (such as 01-S10 Delete a transaction) and records the ones left for later |
| The feature's sequence diagrams | The flows of each story, and supporting stories such as 01-S02a Register an account |
| [`personas.md`](personas.md) | The people the stories name |
| [`bank-formats.md`](diagrams/bank-formats.md) (001 only) | The two supported banks and the expected result of each sample |
| The specs of the earlier features | So that a new spec builds on the transactions, categories, budgets, and dashboard already specified instead of restating or contradicting them |

Each new spec received the specs of the features before it, until 005. 006 received only
001's spec, since it builds on 001's Gmail connection, and 007 received none, since
investments share no story with the earlier features. After each spec we ran
`/speckit-clarify` with no extra context, and we recorded its answers in
`requirements-changes.md` when they departed from the 1-pager. The full prompts and the
reason for each context file are in [`prompts.md`](part3/prompts.md).

| Feature | Stories | Spec revisions | Clarify answers | PR |
|---|---|---|---|---|
| [001 Accounts and transaction ingestion](../specs/001-accounts-and-transaction-ingestion/spec.md) | 9 | 9 | 5 | [#5](https://github.com/Ezequiel294/cs3365-finance-app/pull/5) |
| [002 Categorization and rules](../specs/002-categorization-and-rules/spec.md) | 5 | 11 | 3 | [#6](https://github.com/Ezequiel294/cs3365-finance-app/pull/6) |
| [003 Budgets and limits](../specs/003-budgets-and-limits/spec.md) | 4 | 8 | 5 | [#7](https://github.com/Ezequiel294/cs3365-finance-app/pull/7) |
| [004 Dashboard and insights](../specs/004-dashboard-and-insights/spec.md) | 4 | 9 | 4 | [#8](https://github.com/Ezequiel294/cs3365-finance-app/pull/8) |
| [005 Multi-currency and FX](../specs/005-multi-currency-and-fx/spec.md) | 3 | 6 | 4 (two sessions) | [#9](https://github.com/Ezequiel294/cs3365-finance-app/pull/9) |
| [006 Security and data control](../specs/006-security-and-data-control/spec.md) | 1 | 4 | 4 | [#11](https://github.com/Ezequiel294/cs3365-finance-app/pull/11) |
| [007 Investments and net worth](../specs/007-investments-and-net-worth/spec.md) | 6 | 5 | 6 | [#12](https://github.com/Ezequiel294/cs3365-finance-app/pull/12) |

"Spec revisions" counts the `revise(specify)` commits. In 006 and 007, two of the clarify
answers were given while the specify command ran. Most revisions fixed a place where the raw
spec departed from the 1-pager or the design without recording it. Some representative ones
are below.

| Commit | Feature | Change | Why |
|---|---|---|---|
| [`997fa60`](https://github.com/Ezequiel294/cs3365-finance-app/commit/997fa60) | 001 | FR-042 back from "encrypted" to "TLS 1.3 or later" | The raw spec weakened the 1-pager's transport requirement without recording it. Planning later found the account allows no custom certificate, so [`656051a`](https://github.com/Ezequiel294/cs3365-finance-app/commit/656051a) made it "HTTPS only, with TLS 1.3 where the client supports it" |
| [`6136da4`](https://github.com/Ezequiel294/cs3365-finance-app/commit/6136da4) | 001 | Removed the raw "3 days" window for near duplicates | No source gave that number. Clarify then asked the question, and the answer "up to 3 days" put it back as a recorded decision ([`00b0d26`](https://github.com/Ezequiel294/cs3365-finance-app/commit/00b0d26)) |
| [`b573c99`](https://github.com/Ezequiel294/cs3365-finance-app/commit/b573c99) | 001 | Five rows in `requirements-changes.md` for the clarify answers (one Gmail connection, 30-day email retention, and others) | Analyze rated the unrecorded answers CRITICAL under principle I. 002 and later features did the same step, with 71d9125, 033e6fd, and 0d3cd00 |
| [`379ee4d`](https://github.com/Ezequiel294/cs3365-finance-app/commit/379ee4d) | 004 | The dashboard shows one currency at a time, with a switch only for users with both | The design's "all amounts in USD" is overruled by principle VI, and showing both currencies side by side doubles every figure at 360 px |
| [`b4ff098`](https://github.com/Ezequiel294/cs3365-finance-app/commit/b4ff098) | 005 | Combined figures default to colones at the BCCR buy rate, not dollars at the sell rate | The dollar default came from the USD base the spec rejects. The buy rate is what a bank pays for dollars changed into colones, which is the direction of the persona's own exchanges |
| [`34cc603`](https://github.com/Ezequiel294/cs3365-finance-app/commit/34cc603) | 007 | Four rows in `requirements-changes.md` (removing a transaction, deposit fees, price refresh, rounding) | Principle I. Prices are refreshed when a page needs them because the account allows no scheduler |

007's clarify answers had no `revise(clarify)` commit, so four of them reached
`requirements-changes.md` only when the final analyze rated them CRITICAL under principle I
([`1a6d6d7`](https://github.com/Ezequiel294/cs3365-finance-app/commit/1a6d6d7)). 003 had the
same gap, closed by [`e521617`](https://github.com/Ezequiel294/cs3365-finance-app/commit/e521617).

---

## 4. Plans

The first two plans were given the design files as context:

    /speckit-plan @docs/diagrams/architecture.md @docs/diagrams/class-diagram.md @docs/diagrams/context.md @docs/diagrams/sequences/README.md @docs/aws-environment.md @docs/samples/
    /speckit-plan @docs/diagrams/architecture.md @docs/diagrams/class-diagram.md @docs/diagrams/context.md @docs/diagrams/sequences/README.md @docs/diagrams/sequences/02-categorization-and-rules.md @docs/aws-environment.md @specs/001-accounts-and-transaction-ingestion/plan.md @specs/001-accounts-and-transaction-ingestion/data-model.md @specs/001-accounts-and-transaction-ingestion/contracts/api.md

001's plan needed the architecture (the fixed stack), the class diagram (the classes, routes,
and pages to build), the context model (module boundaries), the sequence conventions, the
account limits, and the bank samples for the golden tests. 002 added its own sequences and
001's plan, data model, and contract, since it changes 001's save path and routes. Plans 003
to 007 were run as `/speckit-plan` alone. For each one, `prompts.md` records the files the
agent read on its own: the class diagram sections, the feature's sequences, and the plan
artifacts of the earlier features, and from 005 on also the code they built.

Every plan produced `plan.md`, `research.md`, `data-model.md`, `contracts/api.md`, and
`quickstart.md`. Each `plan.md` has a **Constitution Check** table, filled in before research
and again after design, and a **Diagram updates required in this pull request** table, which
principle III requires. The diagram changes were then made in phase 1 of each
implementation, with a task that parses every changed Mermaid block.

| Feature | Main structural decisions | Research | Plan revisions | Diagrams updated in |
|---|---|---|---|---|
| [001](../specs/001-accounts-and-transaction-ingestion/plan.md) | Three CDK stacks (`FinanceAppP3Data`, `Api`, `Web`), the `Reference`, `Transactions`, and `Ingestion` tables, the `raw-ingest` bucket, and no conversion to USD (R1) | R1–R16 | 15 | [`a4a96b7`](https://github.com/Ezequiel294/cs3365-finance-app/commit/a4a96b7), [`17b7993`](https://github.com/Ezequiel294/cs3365-finance-app/commit/17b7993) |
| [002](../specs/002-categorization-and-rules/plan.md) | Categorizing in 001's save path, and an `Aggregates` table of totals per month and currency written in the same transaction | R1–R11 | 9 | [`cf2aa55`](https://github.com/Ezequiel294/cs3365-finance-app/commit/cf2aa55) |
| [003](../specs/003-budgets-and-limits/plan.md) | Daily spending slices that the Budgets page sums when it is read, instead of a total per budget | R1–R12 | 3 | [`5d77251`](https://github.com/Ezequiel294/cs3365-finance-app/commit/5d77251) |
| [004](../specs/004-dashboard-and-insights/plan.md) | A month total and a month untagged item per currency, one analytics route, and pages rendered per request | R1–R10 | 9 | [`497f6dc`](https://github.com/Ezequiel294/cs3365-finance-app/commit/497f6dc) |
| [005](../specs/005-multi-currency-and-fx/plan.md) | One shared BCCR rate item, checked the first time a page needs it each day, and the estimate computed on the page | R1–R11 | 7 | [`cd926c5`](https://github.com/Ezequiel294/cs3365-finance-app/commit/cd926c5) |
| [006](../specs/006-security-and-data-control/plan.md) | No new service or table. Disconnect refuses the key first and then deletes the held emails | R1–R11 | 8 | phase 1 (T001–T004) |
| [007](../specs/007-investments-and-net-worth/plan.md) | A fifth table for investment transactions, units to 8 decimals, and prices from Yahoo Finance cached for 30 days | R1–R18 | 8 | [`b8717b3`](https://github.com/Ezequiel294/cs3365-finance-app/commit/b8717b3) |

"Plan revisions" counts the `revise(plan)` commits. Most of them came from checking the plan
against the account limits and against DynamoDB's write limits. Some representative ones are
below.

| Commit | Feature | Change | Why |
|---|---|---|---|
| [`1153b74`](https://github.com/Ezequiel294/cs3365-finance-app/commit/1153b74) | 001 | The Web stack owns the upload bucket's CORS rule | `PutBucketCors` replaces the whole configuration, so if both stacks set it the CloudFront origin would silently disappear |
| [`ba64944`](https://github.com/Ezequiel294/cs3365-finance-app/commit/ba64944) | 001 | An import updates the account's counter once, not once per row | Concurrent writes to the same item would stall imports and miss SC-004 |
| [`1a3294a`](https://github.com/Ezequiel294/cs3365-finance-app/commit/1a3294a) | 001 | Measure the lowest TLS version on the first deploy instead of assuming it | The research said "TLS 1.2 or later", but CloudFront's default certificate is believed to allow TLS 1.0 |
| [`6ef7473`](https://github.com/Ezequiel294/cs3365-finance-app/commit/6ef7473) | 001 | A justification row in the Constitution Check for sign-in | Principle III sends every write through the API, but sign-in has no user token yet |
| [`6d37524`](https://github.com/Ezequiel294/cs3365-finance-app/commit/6d37524) | 003 | Daily spending slices instead of per-budget totals | The raw design could miss or double count a transaction, and one merge reached 105 items, over DynamoDB's limit of 100 |
| [`bb8738b`](https://github.com/Ezequiel294/cs3365-finance-app/commit/bb8738b) | 004 | Render the dashboard pages per request, never from the cache | The web stack has a shared Next.js cache, and one user's figures must never be served to another (principle VII) |
| [`b3cd6e4`](https://github.com/Ezequiel294/cs3365-finance-app/commit/b3cd6e4) | 007 | Yahoo Finance only, leaving out the design's Twelve Data fallback | Its key is not among the account's parameters and the account cannot create one, so it could not run or be checked |

**When we moved on.** After tasks, Ezequiel ran `/speckit-analyze` in Claude Code and fixed
its findings in the spec, plan, or tasks. We moved on to implementation once a run had no
CRITICAL finding, which is the analyze rule of the Definition of Done. For example, 001 needed
a second run after [`b573c99`](https://github.com/Ezequiel294/cs3365-finance-app/commit/b573c99),
and 005's CRITICAL D1 was fixed in
[`4ca58b3`](https://github.com/Ezequiel294/cs3365-finance-app/commit/4ca58b3) first.

---

## 5. Tasks (a Sample)

Every task list was generated with `/speckit-tasks` and no extra context, and from 004 on
each followed the format of the one before. A task list has a Setup phase (including the
diagram updates and their Mermaid check), a Foundational phase with only what the first
story needs (principle V), and then one phase per story in priority order. Each story phase
starts with failing tests and ends with demo steps on the deployed app, recorded in
`demo.md` (principle IV). During implementation, a task's text was changed only in a
`revise(...)` commit, never in the `speckit(implement)` commit that ticks it.

| Feature | Generated | Added by hand | Added by converge | Moved to backlog | Final |
|---|---|---|---|---|---|
| [001](../specs/001-accounts-and-transaction-ingestion/tasks.md) | 145 | 3 (T102a, and T178 and T179 from the final analyze) | 32 | — | 180 |
| [002](../specs/002-categorization-and-rules/tasks.md) | 95 | — | 7 | 7 (TECH-09) | 95 |
| [003](../specs/003-budgets-and-limits/tasks.md) | 70 | 1 | 2 | 1 (TECH-09) | 72 |
| [004](../specs/004-dashboard-and-insights/tasks.md) | 63 | 2 | 3 | 2 (TECH-10) | 66 |
| [005](../specs/005-multi-currency-and-fx/tasks.md) | 47 | 2 | 4 | 2 (TECH-11) | 51 |
| [006](../specs/006-security-and-data-control/tasks.md) | 31 | — | 3 | 2 (TECH-12) | 34 |
| [007](../specs/007-investments-and-net-worth/tasks.md) | 90 | 1 (T094, from the final analyze) | 3 | 1 (TECH-13) | 94 |

In 006 and 007 the tasks moved to the backlog stay in `tasks.md`, marked as moved, so they
count in the final number. Three samples of tasks and their revisions follow.

**001, T006 (Setup)**, changed by
[`368ce83`](https://github.com/Ezequiel294/cs3365-finance-app/commit/368ce83) before phase 1.
The generated task said to "render every Mermaid block changed by T001–T005 with
`npx -y @mermaid-js/mermaid-cli`". The revised task parses each block with `mermaid.parse`
from `mermaid@11` and `jsdom` in a scratch folder outside the repository. We changed it
because mermaid-cli downloads a headless Chrome that the deploy machine's sandbox cannot run,
and the same check was then used in every feature.

**004, T026 (US1)**, changed by
[`76ced5a`](https://github.com/Ezequiel294/cs3365-finance-app/commit/76ced5a) before phase 2.
The generated task said to "make `app/page.tsx` redirect to `/dashboard`" and to change the
navigation in `app/(app)/layout.tsx`. The revised task uses `app/(app)/page.tsx`, since there
is no `app/page.tsx`, and the navigation that 003 moved to `ReviewNavSlot.tsx`. The reason
is that 004's tasks were written before 003's code existed, so they named files that 003
built differently. The same commit gave the backfill tasks a `--user` option, so an agent
never reads real users' data.

**005, the test notes of US1 and US3 (T012, T042)**, changed by
[`4ca58b3`](https://github.com/Ezequiel294/cs3365-finance-app/commit/4ca58b3) after the
analyze run before implementation. The generated notes said that where features 001 to 004
already meet a scenario, "the test passes on first run". Analyze rated this CRITICAL under
principle IV, because most of 05-S01 and 05-S06 was already built. The revised notes ask the
agent to prove each test can fail by breaking the code path in a scratch change, and to
record which break made it fail. This is what produced the scratch-break tables in 005's
[`demo.md`](../specs/005-multi-currency-and-fx/demo.md).

---

## 6. Additional Artifacts

| Artifact | What it holds | Example of a change and its reason |
|---|---|---|
| `research.md` | One numbered decision per open question, with the options considered | 007's R6: Twelve Data was dropped in the plan, and the deployed app then showed that Yahoo answers `200` with no price for a ticker it cannot price ([`a719c4b`](https://github.com/Ezequiel294/cs3365-finance-app/commit/a719c4b)) |
| `data-model.md` | The stored items, their keys, and the derived records, named as in the class diagram | [`f143c88`](https://github.com/Ezequiel294/cs3365-finance-app/commit/f143c88) renamed 001's entities to the class diagram's names, because the tasks' citations did not resolve |
| `contracts/api.md` | The routes, request and response shapes, errors, and the wording of each page | [`218f260`](https://github.com/Ezequiel294/cs3365-finance-app/commit/218f260) added an upload-failed route, because a failed upload left the file refused for good |
| `quickstart.md` | The tests, the deploy steps, and each story's scenarios on the deployed app | [`9050c87`](https://github.com/Ezequiel294/cs3365-finance-app/commit/9050c87) uses a real bank alert, since a forwarded sample has no bank DKIM signature |
| `checklists/requirements.md` | spec-kit's quality checklist for the spec | Updated as the spec's open questions were resolved |

We also added files that spec-kit does not generate:

- `specs/<feature>/demo.md`: one section per phase with the demo steps, the measurements, the
  checks on the deployed app, the synthetic data deleted, and the checks that still need a
  person. Our tasks write it, and it is the main record for the demo video.
- [`requirements-changes.md`](requirements-changes.md): every feature added rows to it, for
  example the clarify answers and the 15-second import target. 007 added the most, 20 rows.
- [`backlog.md`](backlog.md): the LOW tasks from converge that we did not build went here as
  TECH-09 to TECH-13, because the Definition of Done requires every task in `tasks.md` to be
  checked and we chose to spend the remaining time on the next feature
  ([`842bc54`](https://github.com/Ezequiel294/cs3365-finance-app/commit/842bc54)). 007's
  final analyze also added 07-S08 Delete a broker
  ([`ea500b0`](https://github.com/Ezequiel294/cs3365-finance-app/commit/ea500b0)).

**Analyze.** We ran `/speckit-analyze` before implementing each feature (Ezequiel in Claude
Code, plus a second run by a Kiro sub-agent for 001) and again after converge (Keisy's
sub-agents). Analyze is read-only, so its findings
appear in the commits that fixed them. The table lists the CRITICAL findings, which block a
merge under the Governance section.

| Feature | Runs (before / final) | CRITICAL findings | How they were fixed |
|---|---|---|---|
| 001 | 2 / 2 | Before: clarify answers not recorded (I). Final: diagrams not updated (III), and the Accounts page built as a client component (III) | Rows in [`b573c99`](https://github.com/Ezequiel294/cs3365-finance-app/commit/b573c99); diagrams in [`17b7993`](https://github.com/Ezequiel294/cs3365-finance-app/commit/17b7993); new task T178 ([`c2cfadf`](https://github.com/Ezequiel294/cs3365-finance-app/commit/c2cfadf)) |
| 002 | 1 / 1 | None | — |
| 003 | 1 / 2 | Final: 03-S15 and two clarify answers with no row (I) | Rows in [`e521617`](https://github.com/Ezequiel294/cs3365-finance-app/commit/e521617) |
| 004 | 1 / 1 | None in the final run (the earlier run's severities were not recorded) | — |
| 005 | 1 / 2 | Before: tests allowed to pass at once (IV). Final: the agent's token read (VII) | Task notes in [`4ca58b3`](https://github.com/Ezequiel294/cs3365-finance-app/commit/4ca58b3); disclosure in [`aa2ef61`](https://github.com/Ezequiel294/cs3365-finance-app/commit/aa2ef61), re-rated HIGH by the second run |
| 006 | 1 / 1 | None | — |
| 007 | 1 / 5 | Final runs 1 to 3: four groups of spec rules with no row (I) | Rows in [`1a6d6d7`](https://github.com/Ezequiel294/cs3365-finance-app/commit/1a6d6d7), [`92d4020`](https://github.com/Ezequiel294/cs3365-finance-app/commit/92d4020), [`03971e1`](https://github.com/Ezequiel294/cs3365-finance-app/commit/03971e1), [`ea500b0`](https://github.com/Ezequiel294/cs3365-finance-app/commit/ea500b0). Run 4 had two HIGH, which we also fixed (T094), and run 5 was clean |

**Converge.** After the story phases, `/speckit-converge` compared the code with the
artifacts and added a Convergence phase of tasks, each graded by severity. It found 32 tasks
for 001, and much fewer after that (7, 2, 3, 4, 3, and 3), since the later features were
planned on top of code that already existed. We built the HIGH and MEDIUM tasks and moved the
LOW ones to the backlog, as described above.

---

## 7. Implementation and Gaps

The brief expects that tasks may need changes during implementation. Our rule
([`AGENTS.md`](../AGENTS.md), section 7 of [`process.md`](process.md)) is that when implementing shows
an artifact is wrong, the artifact is fixed in a `revise(implement)` commit before the code
goes beyond it. The most important cases are below.

| Commit | Feature | What implementing showed | Artifact fixed |
|---|---|---|---|
| [`4e54ea6`](https://github.com/Ezequiel294/cs3365-finance-app/commit/4e54ea6) | 001 | A 5,000-row import took 9.8 to 10.6 s of worker time at three memory sizes, since the time goes to 5,000 conditional writes and not to CPU | SC-004 from 10 s to 15 s, with the plan, research R10, task T151, and an "Import speed" row. It was re-measured after 002, 004, and 005 and held |
| [`d1bb34d`](https://github.com/Ezequiel294/cs3365-finance-app/commit/d1bb34d) | 001 | Measured on the deploy: CloudFront accepts TLS 1.0 to 1.3 and API Gateway 1.2 to 1.3 | Research R14 and the "Transport" row record the measured minimums |
| [`10009b5`](https://github.com/Ezequiel294/cs3365-finance-app/commit/10009b5) | 002 | A 5,000-row statement filed by rules failed after 1.5 s, because writes in flight updated the same totals and DynamoDB cancelled them | Research R8, the class diagram, and the 01-S02 sequence: no two writes of an import in flight share a total |
| [`76ced5a`](https://github.com/Ezequiel294/cs3365-finance-app/commit/76ced5a) | 004 | The tasks were written before 003's code existed and named files and helpers that 003 built differently | The plan, quickstart, research R3, and nine tasks |
| [`50589c3`](https://github.com/Ezequiel294/cs3365-finance-app/commit/50589c3) | 005 | A check against the BCCR showed series 317 is the buy rate the spec uses, while the Part 2 parameter holds 318, the sell rate | Research R1 and R10, the plan, five tasks, and the diagrams: the series is set in the stack, and the parameter grant narrows to two parameters |
| [`aa2ef61`](https://github.com/Ezequiel294/cs3365-finance-app/commit/aa2ef61) | 005 | The final analyze found that the check above decrypted the BCCR token in the agent's process, which principle VII forbids | `demo.md`, research R1, and the quickstart disclose it and now forbid any decryption outside the Lambda |
| [`a7eac26`](https://github.com/Ezequiel294/cs3365-finance-app/commit/a7eac26) | 005 | SC-006 asked for the whole list in 1 s, but 001's month read alone took 1.7 to 1.9 s | SC-006 measures what the estimate adds, as the 1-pager's "Conversion performance" does |
| [`278e8a8`](https://github.com/Ezequiel294/cs3365-finance-app/commit/278e8a8) | 006 | After a partial delete, the page said "Holds no alert emails." while some were still listed | The held count gains its entries in the data model, the contract, and the class diagram |
| [`a719c4b`](https://github.com/Ezequiel294/cs3365-finance-app/commit/a719c4b) | 007 | Yahoo answered `200` with no price for VTX, so the quote route said "unavailable" | Research R6, T016, and the quickstart: that answer is NOT_FOUND |
| [`73260b9`](https://github.com/Ezequiel294/cs3365-finance-app/commit/73260b9) | 007 | Final analyze run 4: the buy form could show a stored price up to 30 days old as if it were current | The spec, data model, contract, research R7, the diagrams, and a new task T094, built tests first in [`b6ab6ca`](https://github.com/Ezequiel294/cs3365-finance-app/commit/b6ab6ca) |

The sub-agents checked every feature on the deployed app through the API with synthetic
users, since their role cannot create sign-in users. The checks that need a signed-in browser
or real data are left for a person, and the demo video covers them.

| Feature | Still needs a person |
|---|---|
| 001 | T171 (save and confirm times on a phone), a real sign-up, and the Gmail flow with a real bank alert |
| 002 | The screens at 360 px, and SC-002 (filing 20 rows in under 2 minutes) |
| 003 | The budget pages in a browser, and SC-005 (a budget created in under a minute) |
| 004 | T061 (SC-001 timing) and the first screen at 360 × 640 px |
| 005 | T045a (page time in Chrome's mid-tier mobile profile), T046 (BCCR terms of use), and the rate compared with the BCCR website |
| 006 | The Connections page signed in, and a real Gmail script after Disconnect |
| 007 | T089 (`/portfolio` at 360 × 640 px in each state) and T090 (the browser scenarios, including the one-minute buy) |

---

## 8. Links

- Repository: <https://github.com/Ezequiel294/cs3365-finance-app>
- Deployed app (all seven features): <https://d1e1bv50ijakn8.cloudfront.net>
- Walkthrough video: <https://drive.google.com/file/d/1Ion-HZrYRM9yGBZt_oqEgH5shYDG0x-6/view?usp=sharing>
- Demo video: <https://drive.google.com/file/d/1dF7fiek7LmeC2chHNIiqv1ZSyx8VDQQ1/view?usp=sharing>
- Prompts: [`docs/part3/prompts.md`](part3/prompts.md)
- Constitution: [`.specify/memory/constitution.md`](../.specify/memory/constitution.md)
- Feature artifacts: [`specs/`](../specs/)
- Pull requests:
  - [PR #3](https://github.com/Ezequiel294/cs3365-finance-app/pull/3) Constitution
  - [PR #4](https://github.com/Ezequiel294/cs3365-finance-app/pull/4) Constitution 1.1.0
  - [PR #5](https://github.com/Ezequiel294/cs3365-finance-app/pull/5) 001 Accounts and transaction ingestion
  - [PR #6](https://github.com/Ezequiel294/cs3365-finance-app/pull/6) 002 Categorization and rules
  - [PR #7](https://github.com/Ezequiel294/cs3365-finance-app/pull/7) 003 Budgets and limits
  - [PR #8](https://github.com/Ezequiel294/cs3365-finance-app/pull/8) 004 Dashboard and insights
  - [PR #9](https://github.com/Ezequiel294/cs3365-finance-app/pull/9) 005 Multi-currency and FX
  - [PR #10](https://github.com/Ezequiel294/cs3365-finance-app/pull/10) Part 3 records: sub-agent prompts and two doc fixes
  - [PR #11](https://github.com/Ezequiel294/cs3365-finance-app/pull/11) 006 Security and data control
  - [PR #12](https://github.com/Ezequiel294/cs3365-finance-app/pull/12) 007 Investments and net worth
  - [PR #13](https://github.com/Ezequiel294/cs3365-finance-app/pull/13) Part 3 report
  - [PR #14](https://github.com/Ezequiel294/cs3365-finance-app/pull/14) Report: demo video link
  - [PR #15](https://github.com/Ezequiel294/cs3365-finance-app/pull/15) Report: walkthrough video link and the constitution's stopping point
