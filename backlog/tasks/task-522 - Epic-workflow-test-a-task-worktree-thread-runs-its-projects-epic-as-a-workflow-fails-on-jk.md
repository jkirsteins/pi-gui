---
id: TASK-522
title: >-
  Epic-workflow test "a task worktree thread runs its project's epic as a
  workflow" fails on jk
status: To Do
assignee: []
created_date: '2026-12-28T08:47:03Z'
labels:
  - desktop
  - tests
  - epic-workflow
dependencies: []
priority: medium
type: bug
ordinal: 732000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found while designing the OpenSpec change workflow-plan-changes-follow-design-switch (2026-12-28). The Electron test fails on jk without that change, also when run alone, so it is not only load flakiness. It proves that a workflow started from a task worktree reads the backlog of the primary checkout and starts leads from the base branch.

What is known: apps/desktop/tests/core/epic-workflow.spec.ts:912 fails after about 10 s with "expect(locator).toContainText(expected) failed". The cause is not known: it can be the test or the product.

Run: PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a task worktree thread runs its project's epic as a workflow"

Scope: find the cause and fix it where it is. Do not weaken what the test asserts.
Related tasks: TASK-364.1 (these tests under load), TASK-508 (another test in the same file, fixed).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test passes on jk when run alone and in a whole-file run
- [ ] #2 The test still proves that the workflow uses the primary checkout's backlog and the base branch
<!-- AC:END -->
