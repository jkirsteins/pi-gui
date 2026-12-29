---
id: TASK-508
title: >-
  Epic-workflow test "a lead's question is answered through the workflow thread"
  fails on jk since PR #272
status: Done
assignee: []
created_date: '2026-12-27T06:49:36Z'
updated_date: '2026-12-28T08:47:53Z'
labels:
  - desktop
  - tests
  - epic-workflow
dependencies: []
type: bug
ordinal: 714000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while merging jk into PR #273 (task "Sub-thread cards reach the entry point").

The core e2e test "a lead's question is answered through the workflow thread" in `apps/desktop/tests/core/epic-workflow.spec.ts` fails on a clean origin/jk. PR #272 (commit dd184eaa0, "Route a subtask lead's question by its own decision type") routes a subtask lead's ask_user card by its own decision type. The test asks with the default "Questions: Ask me", so the card is no longer relayed to the workflow agent.

Fix: make the test set the Questions decision type to Lead decides before the lead asks, and keep the assertions it makes today.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The test sets Questions to Lead decides and passes on jk
- [x] #2 The test still checks that the answer comes back through the workflow thread
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed on jk by commit 1b695c5de (Epic tests for one Questions type): the test sets Other questions to Lead decides first and still checks the answer through the workflow thread. Seen passing in a whole-file run on 2026-12-28.
<!-- SECTION:FINAL_SUMMARY:END -->
