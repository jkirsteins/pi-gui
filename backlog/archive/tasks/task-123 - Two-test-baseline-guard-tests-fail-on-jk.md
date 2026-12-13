---
id: TASK-123
title: Two test:baseline guard tests fail on jk
status: To Do
assignee: []
created_date: '2026-12-06T18:42:48Z'
updated_date: '2026-12-13T17:42:28Z'
labels:
  - ci
dependencies: []
priority: medium
type: bug
ordinal: 123000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-06 by the TASK-116 implementer (PR #23): `pnpm test:baseline` fails two tests, and they fail the same way with the PR's changes stashed, so they are on jk itself:
- "the public Electron helper loads through Playwright and the marketing script loader"
- "Core shards cover each discovered test exactly once and default to one worker in CI"
This makes `pnpm check` fail on every branch, so a task's own breakage cannot be told apart from these. Not yet investigated: check whether CI on jk shows the same failures or whether it is local to the worktree environment.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Both tests pass in pnpm test:baseline on jk, or the cause is shown to be local and documented
- [ ] #2 pnpm check exits 0 on a clean jk checkout
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:42:28Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
