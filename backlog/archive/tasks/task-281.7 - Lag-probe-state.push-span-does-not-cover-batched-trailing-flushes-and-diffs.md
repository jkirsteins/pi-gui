---
id: TASK-281.7
title: 'Lag probe: state.push span does not cover batched trailing flushes and diffs'
status: To Do
assignee: []
created_date: '2026-12-10T11:58:43Z'
updated_date: '2026-12-13T17:37:53Z'
labels:
  - desktop
  - performance
  - lag-probe
dependencies:
  - TASK-275
parent_task_id: TASK-281
priority: low
type: task
ordinal: 319000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found in review of PR #78 (TASK-275, delta state pushes). After TASK-275, main's state push path has two parts. `apps/desktop/electron/windows/window-owner.ts` (around line 108) adds a span for sends. `apps/desktop/electron/windows/state-push-scheduler.ts` (around line 97) flushes the trailing push and computes the delta outside any span. So the main `state.push` time in lag reports no longer covers the full cost of a push. The before/after numbers in PR #78 (58 ms vs 11 ms) measure different work and must not be read as main's full push cost. The renderer `ipc:pi-gui:state-changed` numbers are not affected.

Fix: tag the trailing flush and diff work in the scheduler with the lag probe, so `state.push` (or a clearly named sibling section) covers projection, diff and send for every push, immediate or batched.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A core or unit test that runs a batched trailing push with the lag probe on records the diff and send time in a named section
- [ ] #2 The lag report shows main's state-push cost including trailing flushes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:53Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
