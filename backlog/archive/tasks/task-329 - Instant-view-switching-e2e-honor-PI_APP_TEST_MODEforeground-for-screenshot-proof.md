---
id: TASK-329
title: >-
  Instant view switching e2e: honor PI_APP_TEST_MODE=foreground for screenshot
  proof
status: To Do
assignee: []
created_date: '2026-12-11T16:13:09Z'
updated_date: '2026-12-13T17:36:48Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - apps/desktop/tests/core/instant-view-switching.spec.ts
  - apps/desktop/tests/helpers/backlog-fixtures.ts
priority: low
type: chore
ordinal: 359000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #89 (TASK-204.3, change instant-view-switching):

apps/desktop/tests/core/instant-view-switching.spec.ts:98 - Task 5.3 and the PR description report a visible foreground run, but this spec and `launchBacklogFixture` (tests/helpers/backlog-fixtures.ts) explicitly launch in background mode. Running the two screenshot cases with `PI_APP_TEST_MODE=foreground` and launch diagnostics showed both passed with `mode: 'background', visible: false`. The screenshots are valid fixture-backed Electron screenshots, not visible-window proof.

Follow-up: make the spec and `launchBacklogFixture` honor PI_APP_TEST_MODE so a foreground run shows a visible window, or stop claiming visible-window proof.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:36:48Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
