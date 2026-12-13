---
id: TASK-281.20
title: >-
  Core test fails on jk: "a family runtime crash leaves shared MCP servers and
  other families' calls working"
status: To Do
assignee: []
created_date: '2026-12-12T10:58:49Z'
updated_date: '2026-12-13T17:43:01Z'
labels:
  - desktop
  - runtime
  - testing
dependencies: []
references:
  - apps/desktop/tests/core/runtime-process.spec.ts
  - TASK-204.7
  - TASK-327
  - https://github.com/jkirsteins/pi-gui/pull/102
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 380000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-12 during review fixes of PR #102 (TASK-204.7), whose widened regression run covered about 40 core e2e files.

The test "a family runtime crash leaves shared MCP servers and other families' calls working" in apps/desktop/tests/core/runtime-process.spec.ts fails every time, and fails the same way on the PR's base commit 2f5136e1 from jk. TASK-204.7 did not cause it.

It covers what happens when one thread family's runtime process crashes: shared MCP servers and other families' tool calls must keep working. Either that behaviour regressed on jk or the test no longer matches the app.

Related: TASK-327, another runtime-process.spec.ts crash test that fails on jk ("queued messages go back to the composer after a crash and are not sent"). Both may share a cause; consider fixing them together.

Risk: CI runs the core suite, so this can keep pull requests red until fixed.

To do: run the test on jk, find whether the product or the test is wrong (bisect from the last commit where it passed), fix the cause.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test passes on jk in repeated runs
- [ ] #2 The cause (product regression or stale test) is named in the task notes with the commit that introduced it
- [ ] #3 After one family's runtime crashes, shared MCP servers and other families' calls keep working
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:01Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
