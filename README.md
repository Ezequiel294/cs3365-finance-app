# Finance App — CS 3365 Project

Finance App is a personal finance tracker. It reads transactions from Costa Rican bank
alerts and statements, categorizes them, tracks budgets, and reports spending, net worth, and
investments across colones and dollars. The product itself is described in
[`docs/vision.md`](docs/vision.md) and the 1-pagers in [`docs/one-pagers/`](docs/one-pagers/).

This repository is now in **Part 3** of the project: the app is built again from scratch
with [spec-kit](https://github.com/github/spec-kit) (Spec-Driven Development), starting from
the 1-pagers and the Part 2 diagrams ([assignment brief](docs/assignment/part3.md)).

| Part | Where |
|---|---|
| Part 1: vision, personas, 1-pagers, sizing | [`docs/`](docs/) |
| Part 2: diagrams, one-shot builds, report | Tag [`part2-final`](https://github.com/Ezequiel294/cs3365-finance-app/tree/part2-final), branches `attempt1`–`attempt3` |
| Part 3: spec-kit | This branch: [`.specify/`](.specify/), [`specs/`](specs/), report [`docs/report.md`](docs/report.md) |

## Repository layout

| Path | Contents |
|---|---|
| `docs/one-pagers/`, `docs/vision.md`, `docs/personas.md`, `docs/sizing.md` | Product requirements from Part 1 |
| `docs/diagrams/` | Part 2 design: context model, architecture, sequence diagrams, class diagram, bank formats |
| `docs/samples/` | Real BAC and Banco Nacional alert and statement samples, used by the golden tests |
| `docs/requirements-changes.md` | Where the design departs from the 1-pagers, and what was removed from scope |
| `docs/backlog.md` | What Part 2 left unfinished |
| `docs/aws-environment.md` | What the AWS account allows, credentials, and deploy notes |
| `docs/process.md` | How we work in Part 3: branches, PRs, commits, and the Definition of Done |
| `docs/part3/prompts.md` | Every spec-kit prompt we ran, with the context we added |
| `.specify/` | spec-kit: constitution (`memory/constitution.md`), templates, scripts |
| `specs/NNN-slug/` | One folder per feature: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/`, `tasks.md` |
| `.claude/skills/speckit-*`, `.kiro/prompts/speckit.*` | The spec-kit commands for Claude Code and Kiro CLI |
| `app/`, `public/`, `package.json` | The Next.js app. The stack and AWS hosting are the same as in Part 2 |

## Setup

Install the spec-kit CLI, which needs [uv](https://docs.astral.sh/uv/):

```bash
uv tool install specify-cli
specify version      # 1.4.5 or later
specify check
```

The repository is already initialized. Don't run `specify init` again, except to upgrade
spec-kit (`specify init --here --force --integration claude`, then
`specify integration install kiro-cli`).

Install the app's dependencies with `npm install`, then run `npm run dev` (it serves
<http://localhost:3000>).

## The spec-kit flow

| Step | Claude Code | Kiro CLI | Produces |
|---|---|---|---|
| Constitution | `/speckit-constitution` | `speckit.constitution` | `.specify/memory/constitution.md` |
| Specify | `/speckit-specify` | `speckit.specify` | `specs/NNN-slug/spec.md` |
| Clarify (optional) | `/speckit-clarify` | `speckit.clarify` | Answers written into `spec.md` |
| Plan | `/speckit-plan` | `speckit.plan` | `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md` |
| Checklist (optional) | `/speckit-checklist` | `speckit.checklist` | `checklists/*.md` |
| Tasks | `/speckit-tasks` | `speckit.tasks` | `tasks.md` |
| Analyze (optional) | `/speckit-analyze` | `speckit.analyze` | A read-only consistency report |
| Implement | `/speckit-implement` | `speckit.implement` | Code, with tasks checked off |
| Converge | `/speckit-converge` | `speckit.converge` | New tasks for anything still unbuilt |

spec-kit records the active feature in `.specify/feature.json`, which is local and
gitignored. Switching git branches doesn't switch the feature.

Before running any step, read [`docs/process.md`](docs/process.md). Every command's raw output is
committed before it is edited, and each feature is one pull request.

## Deploying

The app deploys to AWS with CDK, from Keisy's machine. The account's restrictions, the
credential variables, the `cdk-nextjs` SSM-parameter workaround, and the clean-up steps are in
[`docs/aws-environment.md`](docs/aws-environment.md).
