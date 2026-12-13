---
id: TASK-40
title: check-specs says why a check could not run or was killed
status: To Do
assignee: []
created_date: '2026-12-05T18:26:19Z'
updated_date: '2026-12-13T17:16:10Z'
labels:
  - lifecycle
  - review-note
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/1
priority: low
type: enhancement
ordinal: 40000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #1 (change add-check-specs-command): when a check's process cannot be started or is killed by a signal, `plugins/lifecycle/bin/check-specs.mjs` reports it as `exited 1` and prints nothing about the real cause, which makes such failures hard to diagnose.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A check killed by a signal is reported with the signal name instead of an exit code
- [ ] #2 A check whose process could not be started is reported with the start error
- [ ] #3 Covered by named tests in plugins/lifecycle/test/check-specs.test.ts
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:16:10Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-42, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
