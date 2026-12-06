---
id: TASK-87.3
title: Let a lead stop a running child thread
status: Done
assignee: []
created_date: '2026-12-06T14:43:36Z'
updated_date: '2026-12-06T21:28:58Z'
labels:
  - orchestration
  - lifecycle
dependencies: []
references:
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
  - packages/pi-sdk-driver/src/session-supervisor.ts
parent_task_id: TASK-87
priority: high
type: feature
ordinal: 89000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in the TASK-87 incident the lead knew the PR was merged at 14:38:28 but had no way to stop the babysitter. archive_child_threads skipped it as busy. send_message_to_thread queues the message as a follow-up (deliverAs "followUp" in apps/desktop/electron/orchestration/app-store-orchestration.ts), so "PR merged, stop" waited 53 s for the running turn to end. In that window the babysitter pushed to the merged branch. There is no tool to stop or interrupt a child.

Constraint to reconcile in design: the archive_child_threads tool guidance says "Never stop tasks or discard queued messages to make them eligible." A stop tool must be an explicit, separate action with its own reason, not a workaround for archiving. Options to weigh: a stop_child_thread tool (abort the run and drop queued messages), and/or a steer option on send_message_to_thread so an urgent message reaches the child at its next tool boundary instead of after the turn.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A parent thread can stop a running direct child with one tool call: the child's run ends, its queued messages are dropped and it becomes idle
- [x] #2 After that call, archive_child_threads archives the child in the same parent turn
- [x] #3 Stopping a thread that is not a direct child of the caller is refused with a clear error
- [x] #4 The child's transcript shows that its parent stopped it
- [x] #5 A parent can send a message that reaches a running child before the child's current turn ends
- [x] #6 An Electron or core test covers stopping a child mid-tool-call and then archiving it
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up 2026-12-06 as part of OpenSpec change stop-babysitter-after-merge (with all of TASK-87).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
New stop_child_thread tool (direct children only, reason shown as a note in the child's transcript, child archivable in the same turn); send_message_to_thread urgent: true steers a running recipient. Tests: apps/desktop/tests/core/stop-child-thread.spec.ts. Follow-up TASK-156 (idle-child loophole, failed note). Merged in PR #28 (merge commit 478ffd47, 2026-12-06), OpenSpec change stop-babysitter-after-merge (archived 2026-12-06). Each acceptance criterion is covered by a scenario check in openspec/specs (scheduled-tasks, thread-archive, child-thread-control, push-guard, task-stages, role-instructions). All 24 passed in the PR gate and again on the final head. Review notes filed as TASK-155, TASK-156, TASK-157.
<!-- SECTION:FINAL_SUMMARY:END -->
