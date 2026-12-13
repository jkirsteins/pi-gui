---
id: TASK-281.23
title: >-
  Core test fails on jk: multi-window "projects sender state emissions from the
  in-flight selection"
status: To Do
assignee: []
created_date: '2026-12-12T12:35:35Z'
updated_date: '2026-12-13T17:43:17Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - apps/desktop/tests/core/multi-window.spec.ts
  - TASK-204.7
  - TASK-204.4
  - https://github.com/jkirsteins/pi-gui/pull/102
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 399000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-12 by the TASK-204.7 designer (PR #102) in its regression run.

The test "projects sender state emissions from the in-flight selection" in apps/desktop/tests/core/multi-window.spec.ts fails every time on this machine (expected "Fast target thread", got nothing). It fails the same way on the PR's base commit 2f5136e1 from jk, so PR #102 did not cause it. It passed in an earlier run by the designer, so it may depend on the machine or on load.

It covers thread selection across windows (in-flight selection), not settings. It may relate to TASK-204.4 (instant thread selection), which changed how selection is shown before main answers.

To do: run it on jk repeatedly, find whether the product or the test is wrong, and fix the cause; name the commit that introduced it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test passes on jk in repeated runs, including under machine load
- [ ] #2 The cause (product regression or stale test) is named in the task notes with the commit that introduced it
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:17Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
