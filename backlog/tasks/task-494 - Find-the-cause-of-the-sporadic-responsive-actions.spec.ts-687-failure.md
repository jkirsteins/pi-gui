---
id: TASK-494
title: Find the cause of the sporadic responsive-actions.spec.ts:687 failure
status: To Do
assignee: []
created_date: '2026-12-26T09:52:00Z'
labels:
  - desktop
  - tests
dependencies: []
priority: low
type: bug
ordinal: 683000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The test 'a pending action does not hide the error of another action on the same thread' (apps/desktop/tests/core/responsive-actions.spec.ts:687) failed once in a full core e2e run during TASK-473.20 (PR #263) and passed on repeat. The reviewer found no causal path through the new slow-step code (Pin is immediate IPC, Rename is queued without a slow step). Find the root cause and make the test reliable.
Related tasks: TASK-473.20
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause of the failure is found and fixed, and the test passes 20 repeated runs in a full core lane run
<!-- AC:END -->
