# Finance App — Product Documentation

This directory holds the documents that define what Finance App is for and who it
serves, the Part 2 design, and the rules for building it in Part 3. Read
[`process.md`](process.md) before authoring or revising anything here.

The product is called **Finance App**. It is a working name: earlier versions of these
documents used a placeholder, which was replaced everywhere in one pass for the third
design iteration so that the generated application and its documents use the same name.

## Index

| Document | Covers |
|---|---|
| [`vision.md`](vision.md) | What the product is, who it is for, and why they would choose it over a spreadsheet or an existing tracker |
| [`personas.md`](personas.md) | The five people the product is built for, the requirement each is uniquely responsible for, and the user types deliberately excluded |
| [`sizing.md`](sizing.md) | The effort metric, the baseline anchor, the estimation dimensions, and the roll-up of every story |
| [`one-pagers/`](one-pagers/) | One document per initiative: the situation it addresses, the assumptions behind it, its stories, its non-functional requirements, and its sizing |
| [`requirements-changes.md`](requirements-changes.md) | Where the design departs from the 1-pagers, and which stories were removed from scope |
| [`backlog.md`](backlog.md) | The ordered product backlog for the next phase, and the items selected for a first sprint |
| [`diagrams/`](diagrams/) | The Part 2 design: context model, architecture, sequence diagrams, class diagram, and bank formats |
| [`samples/`](samples/) | Real bank alerts and statements, used by the golden tests |
| [`aws-environment.md`](aws-environment.md) | What the AWS account allows, the deploy credentials, and known deploy issues |
| [`process.md`](process.md) | How Part 3 is worked: branches, pull requests, commits, and the Definition of Done |
| [`part3/prompts.md`](part3/prompts.md) | Every spec-kit prompt run in Part 3, with the context added |
| [`assignment/`](assignment/) | The course briefs for Parts 2 and 3 |
| [`drafts/`](drafts/) | Superseded versions of documents, retained with a note of what changed and why |

### 1-Pagers

| Document | Initiative |
|---|---|
| [`01-accounts-and-transaction-ingestion.md`](one-pagers/01-accounts-and-transaction-ingestion.md) | Accounts and Transaction Ingestion |
| [`02-categorization-and-rules.md`](one-pagers/02-categorization-and-rules.md) | Categorization and Rules |
| [`03-budgets-and-limits.md`](one-pagers/03-budgets-and-limits.md) | Budgets and Limits |
| [`04-dashboard-and-insights.md`](one-pagers/04-dashboard-and-insights.md) | Dashboard and Insights |
| [`05-multi-currency-and-fx.md`](one-pagers/05-multi-currency-and-fx.md) | Multi-Currency and Account Roles |
| [`06-security-and-data-control.md`](one-pagers/06-security-and-data-control.md) | Security and Data Control |
| [`07-investments-and-net-worth.md`](one-pagers/07-investments-and-net-worth.md) | Investments and Net Worth |

### Drafts

| Document | Superseded by |
|---|---|
| [`drafts/vision-v1.md`](drafts/vision-v1.md) | `drafts/vision-v2.md` — the UNLIKE clause named competitors the user had never actually tried |
| [`drafts/vision-v2.md`](drafts/vision-v2.md) | `vision.md` — removed a geographic constraint, a timing promise the product cannot keep, and an adjective standing in for a behaviour |
| [`drafts/personas-v1.md`](drafts/personas-v1.md) | `personas.md` — a fifth persona was added after being tested against the existing four for overlap |

## Implementation Status

Status is **derived** from spec-kit, never maintained by hand. A story is *in progress* when
a feature under [`../specs/`](../specs/) has a user story with its ID, and *implemented* when
that feature's tasks are all checked and its pull request is merged into `main`. A story that
no feature names is *not started*.
