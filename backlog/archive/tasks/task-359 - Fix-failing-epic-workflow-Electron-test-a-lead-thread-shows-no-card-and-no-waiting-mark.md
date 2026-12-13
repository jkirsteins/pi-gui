---
id: TASK-359
title: >-
  Fix failing epic-workflow Electron test "a lead thread shows no card and no
  waiting mark"
status: To Do
assignee: []
created_date: '2026-12-13T00:05:00Z'
updated_date: '2026-12-13T17:42:52Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/119
  - apps/desktop/tests/core/epic-workflow.spec.ts
priority: medium
type: bug
ordinal: 419000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Electron test `a lead thread shows no card and no waiting mark` in `apps/desktop/tests/core/epic-workflow.spec.ts` (line 795) fails on the base branch `jk`.

It was noticed while working on PR #119 (backlog repository picker fix, OpenSpec change `backlog-single-repository-list`). Its designer ran every spec that uses the backlog test fixtures: 74 passed and this one failed. It also failed with the `jk` version of `apps/desktop/tests/helpers/backlog-fixtures.ts`, so PR #119 did not cause it.

The cause is not known yet. Find out whether the product behaviour (a lead thread shows an approval card or waiting mark it should not) or the test itself is wrong, then fix it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test "a lead thread shows no card and no waiting mark" in apps/desktop/tests/core/epic-workflow.spec.ts passes on the base branch, and the cause of the failure is recorded in the task notes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:42:52Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
