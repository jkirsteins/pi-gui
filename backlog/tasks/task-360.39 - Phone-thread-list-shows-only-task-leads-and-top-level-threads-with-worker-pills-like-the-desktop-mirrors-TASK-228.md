---
id: TASK-360.39
title: >-
  Phone thread list shows only task leads and top-level threads, with worker
  pills like the desktop (mirrors TASK-228)
status: Done
assignee: []
created_date: '2026-12-17T15:57:24Z'
updated_date: '2026-12-18T03:11:26Z'
labels:
  - ios
  - remote
  - desktop
dependencies:
  - TASK-360.31
  - TASK-228
parent_task_id: TASK-360
priority: high
type: enhancement
ordinal: 573000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user noticed on 2026-12-17 that the iOS thread list is flat: it shows every thread, including child threads (designers, implementers, reviewers, babysitters, helpers and epic subtask leads). The desktop sidebar shows only top-level threads, with children nested under their parent and each parent collapsed by default (`apps/desktop/src/features/threads/sidebar.tsx`, `use-thread-sidebar-model.ts`, via `parentKey`).

Cause: the protocol's `ThreadSummary` (`crates/pi-remote-protocol/src/envelope.rs`) has no parent id, so the phone cannot tell a child from a top-level thread. TASK-360.31 styled the list like the sidebar but did not nest it, and no later task covered this.

What it needs:
- **Protocol:** an optional parent thread id in `ThreadSummary`. Regenerate the TypeScript and Swift types.
- **Desktop:** the phone projection (`apps/desktop/electron/remote/phone-projection.ts`) fills it from the same data the desktop sidebar uses for nesting.
- **Core and iOS:** the thread list shows top-level threads only, grouped by project as now. A parent with children can expand to show them, collapsed by default like the desktop. Children keep their status, stage and needs-you mark. A collapsed parent shows that a child needs the user or is running.

Rules: focused tests only (cargo and desktop unit tests), with no simulator UI or end-to-end runs (user decision, 2026-12-17). The iOS guardrails of TASK-360.20 and the shared theme of TASK-360.31 apply. TASK-360.32 and TASK-360.33 run at the same time but touch the composer and transcript, not the thread list, so collisions should be small. Merge `jk` in when they land.

TASK-360.11 (new threads from the phone) waits on this task.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.5, TASK-360.31, TASK-360.11, TASK-360.28
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The thread summary sent to the phone names each task member's lead and gives each lead its pill list, filled from TASK-228's desktop task-thread data; older phones that ignore the new fields still work
- [ ] #2 The phone's thread list shows only task leads and other top-level threads per project; a lead shows when one of its workers is running
- [ ] #3 Opening a lead or a worker shows the same pill row as the desktop (order, labels, no pill for archived threads, running and needs-you marks), and tapping a pill opens that thread
- [ ] #4 A worker or helper thread on the phone is read-only: its composer is replaced by the desktop's notice and a Chat with Lead button that opens the lead
- [ ] #5 Focused cargo and desktop unit tests cover every criterion above; no simulator UI or end-to-end runs
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-17: wait for TASK-228 (desktop role pills: only task leads in the sidebar, a pill row per role above the composer, workers read-only with a Chat with Lead button) to merge, then mirror it on the phone, using the role and parent data TASK-228 adds to the desktop. Do not add role data of our own. The lead holds this task until TASK-228 is merged into jk.

OpenSpec change: phone-thread-list-worker-pills. Waits for TASK-228 (desktop worker pills) to merge into jk; the phone mirrors it (user decision 2026-12-17).

2026-12-17: scope replaced by user decision. The phone mirrors TASK-228 (worker pills) instead of collapsible nesting. Build waits for TASK-228 to merge into jk.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged PR #190 (merge commit ce59debe). The phone mirrors TASK-228. The list shows only leads, workflows and top-level threads. A task lead has worker pills, and workers are read-only with Chat with Lead. A workflow thread has its subtask leads as pills. Rolled-up running shows a grey spinner. The pill row scrolls on one line with fades and edge needs-you dots. New optional ThreadSummary fields (task_lead, task_threads, workflow_thread, workflow_threads, rolled_up_running) are filled from the desktop's task-thread and workflow data. Follow-up: TASK-360.44.
<!-- SECTION:FINAL_SUMMARY:END -->
