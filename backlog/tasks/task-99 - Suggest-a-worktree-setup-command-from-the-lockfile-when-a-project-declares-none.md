---
id: TASK-99
title: >-
  Suggest a worktree setup command from the lockfile when a project declares
  none
status: To Do
assignee: []
created_date: '2026-12-06T15:22:38Z'
updated_date: '2026-12-06T15:27:59Z'
labels:
  - fork
  - desktop
  - worktrees
  - ux
dependencies:
  - TASK-94
  - TASK-98
priority: low
type: enhancement
ordinal: 98000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-94 does nothing for projects with no setup config. That is the right default, but users will not know the feature exists, so most projects keep the original problem (agents starting without dependencies). A one-click suggestion based on the lockfile closes that gap without running guessed commands. Guessing must stay a suggestion only: lockfiles do not say whether a build step is also needed (this repo needs `pnpm build:shared` on top of the install), and a wrong command run automatically would waste time or change files.

Likely mappings to confirm during design: pnpm-lock.yaml -> pnpm install --frozen-lockfile; package-lock.json -> npm ci; yarn.lock -> yarn install --immutable; bun.lock or bun.lockb -> bun install --frozen-lockfile; uv.lock -> uv sync --frozen; poetry.lock -> poetry install; Gemfile.lock -> bundle install; Cargo.lock and go.sum -> probably no suggestion, since cargo and go fetch on first build.

Depends on TASK-98 because the suggestion should appear where setup status is shown.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Creating a worktree in a project with no setup config but a recognised lockfile shows a suggestion naming the exact command (test per supported lockfile)
- [ ] #2 The suggested command is never run unless the user accepts it (test)
- [ ] #3 Accepting writes the command into the project's setup config file in the primary checkout, so it follows TASK-94's normal approval rules from then on (test)
- [ ] #4 Dismissing the suggestion stops it appearing for that project (test)
- [ ] #5 A project with no recognised lockfile sees no suggestion (test)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: archived as speculative at the user's choice. The core worktree setup is TASK-94, TASK-95 and TASK-98. Restore this task if projects without a setup config turn out to be a real source of the missing-dependencies problem.
<!-- SECTION:NOTES:END -->
