---
id: TASK-503
title: >-
  Fix two core e2e tests that fail on jk: start_thread Plan task and epic lead
  cards title prefix
status: To Do
assignee: []
created_date: '2026-12-27T03:16:35Z'
labels: []
dependencies: []
type: bug
ordinal: 709000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while building TASK-437.4 (PR #272, change auto-archive-finished-sub-threads). These two desktop core e2e tests fail the same way on the jk primary checkout without that change:
- apps/desktop/tests/core/start-thread-tool.spec.ts: "start_thread starts a Plan task..."
- apps/desktop/tests/core/epic-workflow.spec.ts: "a lead's cards are answered in the workflow thread". The thread title now shows a "[Discuss]" prefix that the test does not expect.
Find out whether the tests or the product are wrong, then fix it.
Related tasks: TASK-437.4
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Both tests pass on jk
- [ ] #2 The fix keeps the intended title and Plan-task behaviour
<!-- AC:END -->
