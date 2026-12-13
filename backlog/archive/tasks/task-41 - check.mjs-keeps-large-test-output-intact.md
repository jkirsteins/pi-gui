---
id: TASK-41
title: check.mjs keeps large test output intact
status: To Do
assignee: []
created_date: '2026-12-05T18:26:19Z'
updated_date: '2026-12-13T17:16:16Z'
labels:
  - lifecycle
  - review-note
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/1
priority: low
type: bug
ordinal: 41000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #1: the existing scenario runner `plugins/lifecycle/bin/check.mjs` uses spawnSync's default 1 MiB output limit and calls process.exit right after writing to stdout/stderr. On macOS, with output going to a pipe, that cuts the output at 64 KiB, and a test file printing more than 1 MiB is reported as failing. PR #1 fixed the same two problems in the new check-specs.mjs but left check.mjs unchanged because it was out of scope.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A passing named test whose file prints more than 1 MiB still passes through check.mjs
- [ ] #2 The whole output of a failing named test reaches the caller when stdout and stderr are pipes
- [ ] #3 Covered by named tests in plugins/lifecycle/test/check.test.ts
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:16:16Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-42, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
