---
id: TASK-327
title: >-
  Core test fails on jk: "queued messages go back to the composer after a crash
  and are not sent"
status: To Do
assignee: []
created_date: '2026-12-11T14:30:56Z'
updated_date: '2026-12-13T17:42:44Z'
labels:
  - desktop
  - runtime
  - testing
dependencies: []
references:
  - apps/desktop/tests/core/runtime-process.spec.ts
  - TASK-204.1
  - TASK-271
priority: high
type: bug
ordinal: 356000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-11 by the designer of TASK-204.1 (epic TASK-281) while running the core e2e specs that use the image paste helpers.

The test `apps/desktop/tests/core/runtime-process.spec.ts:1374`, "queued messages go back to the composer after a crash and are not sent", failed 2 of 2 runs on unchanged jk at commit 044a94b0. It is not caused by TASK-204.1 and is unrelated to paste or performance.

It covers messages queued in a thread when its runtime process crashes: they should return to the composer and not be sent. Either that behaviour regressed on jk, or the test no longer matches the app.

Not the same as TASK-271 (a message from another agent to a crashed thread does not reopen it).

Risk: CI runs the core suite, so this can turn every pull request red until fixed.

To do: run the test on jk, find whether the product or the test is wrong (bisect from the last commit where it passed), fix the cause.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test passes on jk in repeated runs
- [ ] #2 The cause (product regression or stale test) is named in the task notes with the commit that introduced it
- [ ] #3 Queued messages still return to the composer and are not sent after a runtime crash
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:42:44Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
