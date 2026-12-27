---
id: TASK-505
title: 'task-pills spinner test: Lead pill reads "unseen" instead of "none"'
status: To Do
assignee: []
created_date: '2026-12-27T03:23:32Z'
labels:
  - desktop
  - tests
dependencies: []
ordinal: 711000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #273 (change sub-thread-cards-reach-entry-point, task "Sub-thread cards reach the entry point").

The test `apps/desktop/tests/core/task-pills.spec.ts` "a running worker's pill shows the spinner" failed in the implementer's run: the Lead pill reads `data-indicator="unseen"` where the test expects `"none"`. The run opens no card, and the reviewer found no changed line in PR #273 that causes it. It was not run on a clean `jk` base, so it may be an existing failure.

Next step: run the test on a clean `jk` checkout. If it fails there, find why the Lead pill is marked unseen while a worker runs, and fix the test or the indicator.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test was run on a clean jk base and the result is recorded
- [ ] #2 The test passes on jk, or the cause of the failure is fixed
<!-- AC:END -->
