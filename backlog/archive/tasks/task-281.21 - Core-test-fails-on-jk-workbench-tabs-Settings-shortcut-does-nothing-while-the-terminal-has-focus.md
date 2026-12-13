---
id: TASK-281.21
title: >-
  Core test fails on jk: workbench-tabs, Settings shortcut does nothing while
  the terminal has focus
status: To Do
assignee: []
created_date: '2026-12-12T11:54:21Z'
updated_date: '2026-12-13T17:43:09Z'
labels:
  - desktop
  - testing
  - ux
dependencies: []
references:
  - apps/desktop/tests/core/workbench-tabs.spec.ts
  - TASK-204.7
  - https://github.com/jkirsteins/pi-gui/pull/102
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 397000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-12 by the TASK-204.7 designer (PR #102) while widening its regression check to every core e2e spec that opens Settings, Skills or Extensions.

Two tests in apps/desktop/tests/core/workbench-tabs.spec.ts fail every time: the only test in that file that opens Settings, and one other test. They fail the same way on the PR head (887f82a4) and on its base commit from jk (2f5136e1), so PR #102 did not cause them. The file was left out of TASK-204.7's regression check for that reason.

Designer's diagnosis: the Settings keyboard shortcut does nothing while the integrated terminal has focus. That may be a real product bug (a shortcut that stops working), not only a stale test.

Risk: CI runs the core suite, so this can keep pull requests red until fixed.

To do: confirm the diagnosis, decide whether app shortcuts like Settings should work while the terminal has focus, fix the product or the test, and name the commit that introduced the failure.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Both workbench-tabs tests pass on jk in repeated runs
- [ ] #2 The cause (product regression or stale test) is named in the task notes with the commit that introduced it
- [ ] #3 The intended behaviour of the Settings shortcut while the terminal has focus is stated and covered by a test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:09Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
