# Part 3 Process

These are the rules both team members follow while building Finance App with
[spec-kit](https://github.com/github/spec-kit). They adapt a subset of the OpenSpec process
rules we used in another project, cut down to fit the deadline (2026-12-04).

Part 3 is graded only on the pull requests and commit history that show how we changed
spec-kit's default output ([assignment brief](assignment/part3.md)). Most of the rules below
exist so that history is easy to read.

## 1. Units of work

| Unit | Branch | Artifacts |
|---|---|---|
| Constitution | `constitution` | `.specify/memory/constitution.md` and any supporting files it references |
| Feature | `feature/NNN-slug` | `specs/NNN-slug/`, with the same number and slug as the branch, plus the code that implements it |

A feature is one 1-pager in [`one-pagers/`](one-pagers/), unless the two of us agree to split or
merge them when the feature is specified. Each person has at most one active feature at a
time, and features are taken up in dependency order. Accounts and ingestion come first,
because every other feature reads transactions.

## 2. Pull requests

- Each unit has **one pull request** into `main`.
- Open it as a **draft** once the first artifact (`spec.md`, or the constitution) is
  committed, so the other person can follow along and review early.
- The other team member reviews it before it is merged, preferably with an approving review
  in GitHub. Approval given elsewhere, such as in our chat, also counts.
- Merge with a **merge commit**. Squash and rebase merges are not used, because they would
  collapse the per-step commits that the grade is based on.

## 3. Commits: raw first, then revisions

Every spec-kit command is committed in two stages:

1. **Raw output.** Immediately after the command finishes, before anything is edited, commit
   exactly what it produced:

   ```
   speckit(<step>): generated <artifact>
   ```

   `<step>` is one of `constitution`, `specify`, `clarify`, `plan`, `checklist`, `tasks`,
   `analyze`, `implement`, `converge`. The same commit appends the exact prompt used, and the
   files given as context, to [`part3/prompts.md`](part3/prompts.md).

2. **Revisions.** Every change made after that is its own commit:

   ```
   revise(<step>): <what changed>

   <why: what was wrong or missing, and which 1-pager, diagram, or decision it comes from>
   ```

   Re-running a spec-kit command to regenerate an artifact counts as a new raw commit for that
   step.

The diff between a step's raw commit and its last revision is the evidence the report
describes.

## 4. Specs

- **Stories keep their IDs.** Each spec-kit user story is a story from the 1-pager, and its
  title starts with the 1-pager ID, for example `01-S03`. The 1-pagers are the original
  requirements and are not edited. Where the design departs from them, or removes a story
  from scope, [`requirements-changes.md`](requirements-changes.md) wins.
- **Acceptance criteria become scenarios.** Every acceptance criterion of a story becomes at
  least one acceptance scenario, so it gets a test and gets built.
- **Everything traces back to a story.** Every scenario and functional requirement traces to a
  story or one of its criteria. If it fits the story's intent, record it as a change in
  `requirements-changes.md` in the same feature. Otherwise remove it, and add it to
  [`backlog.md`](backlog.md) if it is still wanted.
- **Behavior in the spec, structure in the plan.** `spec.md` describes observable behavior
  only. It names no framework, library, module, table, or AWS service. Those belong in
  `plan.md`, `research.md`, and `data-model.md`.

## 5. Plans

- The stack is fixed: Next.js and the AWS architecture in
  [`diagrams/architecture.md`](diagrams/architecture.md), deployed with CDK as in Part 2.
  A plan works within it. It does not choose a new one.
- The diagrams in [`diagrams/`](diagrams/) are the design. When a plan makes a structural
  decision that differs from them, or adds to them, the affected diagram is updated in the
  same pull request.

## 6. Tasks

- Keep spec-kit's grouping: Setup, Foundational, one phase per user story, then Polish.
- **Tests come first in every story phase**, and they must fail before the story's
  implementation tasks run. Golden tests on the bank samples in [`samples/`](samples/) are
  part of the ingestion stories.
- **Each story phase leaves the app working.** At the end of each phase the app builds, every
  test passes, and the phase's last task records the demo steps that show the story working.
- **Nothing is built ahead of need.** Foundational holds only what the first story phase
  needs. A table, route, page, or component goes in the first phase that uses it.

## 7. Implementation

- **Fix the artifacts before the code diverges.** If implementing a task shows that
  `spec.md`, `plan.md`, or `tasks.md` is wrong or incomplete, first fix the artifact in a
  `revise(implement)` commit, and only then change the code beyond what the artifact
  describes. These commits are what the demo video uses to explain the gaps we found.
- Use `/speckit-converge` (`speckit.converge` in Kiro) to check the code against the
  artifacts before calling a feature done.

## 8. Definition of Done

A feature is done when:

- every task in its `tasks.md` is checked, and every automated test passes;
- `/speckit-analyze` reports no CRITICAL findings;
- any diagram affected by a structural decision is updated;
- every changed Mermaid block renders, checked as each feature's T006 does: `mermaid.parse`
  from `mermaid@11`, with `jsdom`, runs on every block without an error;
- it is deployed to AWS and its stories' scenarios were checked on the deployed app;
- its pull request is reviewed and merged with a merge commit.

## 9. Not adopted

These OpenSpec rules are deliberately left out for this phase: a separate `develop` branch
and version tags, a review after every vertical slice, time-boxed spikes, and status rules
for the backlog.
