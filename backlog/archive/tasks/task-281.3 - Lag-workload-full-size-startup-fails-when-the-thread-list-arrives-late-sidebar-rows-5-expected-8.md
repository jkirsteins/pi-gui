---
id: TASK-281.3
title: >-
  Lag workload: full-size startup fails when the thread list arrives late
  (sidebar rows 5, expected 8)
status: To Do
assignee: []
created_date: '2026-12-10T10:04:37Z'
updated_date: '2026-12-13T17:44:12Z'
labels:
  - desktop
  - performance
  - tests
dependencies: []
references:
  - apps/desktop/tests/perf/lag-workload.spec.ts
  - TASK-276
  - TASK-251
parent_task_id: TASK-281
priority: medium
type: bug
ordinal: 310000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-276 spike. On jk (77532f58), `perf:lag-workload --size full` failed in the startup phase twice in a row with "sidebar rows Expected >= 8, Received 5" (lag-workload.spec.ts:193). The thread list arrives later after TASK-147, so showAllThreads returns before the "show more" toggle exists. The spike worked around it by polling and clicking until 8 rows appear, up to 30 s.

Also seen: in a fresh git worktree after `pnpm install --frozen-lockfile`, Electron's binary was incomplete (no path.txt, framework missing), and the workload could not launch until node_modules/electron/dist was copied from another checkout.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 showAllThreads waits until the expected number of sidebar rows is shown, clicking the show-more toggle once it appears
- [ ] #2 Three consecutive full-size workload runs on jk pass the startup phase
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12, from TASK-278's measurements (user decision): when fixing the full-size workload, also stop counting main stalls after the workload's last phase. Harness teardown (window close, 100 to 170 ms of native Chromium work before the app's quit code runs) is otherwise counted as app lag and dominates the untagged share.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:44:12Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
