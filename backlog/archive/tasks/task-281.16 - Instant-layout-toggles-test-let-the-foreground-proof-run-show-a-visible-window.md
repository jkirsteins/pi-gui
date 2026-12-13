---
id: TASK-281.16
title: >-
  Instant layout toggles test: let the foreground proof run show a visible
  window
status: To Do
assignee: []
created_date: '2026-12-11T22:47:39Z'
updated_date: '2026-12-13T17:38:26Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - apps/desktop/tests/core/instant-layout-toggles.spec.ts
  - apps/desktop/tests/helpers/electron-app.ts
  - TASK-204.5
  - TASK-281.12
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 376000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #101 (TASK-204.5, change instant-sidebar-toggles).

apps/desktop/tests/core/instant-layout-toggles.spec.ts:38, :299 and :335 hard-code `testMode: "background"`, which overrides `PI_APP_TEST_MODE=foreground` (see tests/helpers/electron-app.ts). The reviewer ran the "failed toggles go back" case with the env set to foreground: it passed, but Electron reported `isVisible() === false`. So the change's task 5.4 screenshots are fixture-backed background Electron proof, not visible-window proof.

Fix: let the launches respect PI_APP_TEST_MODE (drop the forced testMode, or force background only when the env var is unset), and confirm a foreground run shows a real window. Same problem as TASK-281.12 in instant-thread-selection.spec.ts; both could be fixed together.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:38:26Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
