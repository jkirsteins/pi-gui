---
id: TASK-281.12
title: >-
  Instant thread selection test: let the foreground proof run show a visible
  window
status: To Do
assignee: []
created_date: '2026-12-11T17:59:37Z'
updated_date: '2026-12-13T17:38:13Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - apps/desktop/tests/core/instant-thread-selection.spec.ts
  - apps/desktop/tests/helpers/electron-app.ts
  - TASK-204.4
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 366000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #95 (TASK-204.4, change instant-thread-selection).

apps/desktop/tests/core/instant-thread-selection.spec.ts:42 and :61: both launch helpers pass `testMode: "background"`, which overrides `PI_APP_TEST_MODE=foreground` in `tests/helpers/electron-app.ts:473`. So the change's task 5.4 foreground command (screenshot of the "Loading history..." state) cannot prove a visible native window; a screenshot from that launch is background Electron proof only.

Fix: let the helpers respect PI_APP_TEST_MODE (drop the forced testMode, or only force background when the env var is unset), and confirm a foreground run shows a real window.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:38:13Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
