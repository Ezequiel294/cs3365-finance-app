# Agent Instructions

Finance App is rebuilt in Part 3 with spec-kit. Read [`docs/process.md`](docs/process.md)
before running any spec-kit command or changing code. It defines the branches, the commit
format, and the Definition of Done.

## Inputs

The design is already done, and these files are its source:

- `docs/one-pagers/`: stories and acceptance criteria. They are the original requirements
  and are not edited. Where they and the design disagree, `docs/requirements-changes.md`
  wins.
- `docs/diagrams/`: context model, architecture, sequence diagrams, class diagram, and
  `bank-formats.md`.
- `docs/samples/`: real bank alerts and statements. The ingestion stories need golden tests
  on them.
- `docs/backlog.md`: what Part 2 left unfinished.
- `docs/vision.md`, `docs/personas.md`.

## Rules

- The stack is fixed: Next.js, with the AWS architecture in `docs/diagrams/architecture.md`,
  deployed with CDK. Every AWS constraint is in `docs/aws-environment.md`. Never open, print,
  or copy the AWS credential files, and never put a secret in the repository.
- `spec.md` describes behavior only. It names no frameworks, libraries, tables, or AWS
  services; those go in `plan.md` and the other plan artifacts.
- Each spec-kit user story keeps its 1-pager ID (for example `01-S03`), and every acceptance
  criterion becomes at least one acceptance scenario.
- Don't edit a spec-kit artifact in the same commit as its generated output. The raw output
  is committed first (`speckit(<step>): …`), and edits follow as `revise(<step>): …`.
- If implementing shows an artifact is wrong, fix the artifact before the code goes beyond
  it.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
