---
id: TASK-171
title: 'A child thread is never promoted to lead: recover its worker role or block it'
status: Done
assignee: []
created_date: '2026-12-06T22:14:19Z'
updated_date: '2026-12-06T22:55:40Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/src/assign.ts
  - plugins/lifecycle/src/workers.ts
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/state.ts
priority: high
type: bug
ordinal: 169000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a task must have exactly one lead, the thread the user started. A child thread that becomes a second lead gets lead instructions, can call set_stage and shows in the sidebar as a duplicate of the task ("[Build] TASK-142: Merge card" under the real lead).

Seen on 2026-12-06, TASK-142 (worktree can-we-move-these-e3e470). Times UTC:
- 19:36 lead 01a24cdb started with the lifecycle loaded.
- 19:48 the lifecycle package entry was removed from ~/.pi/agent/settings.json (TASK-146); the old installed app then loaded no lifecycle in new sessions.
- 19:56 the lead created the implementer (session 01a24ced) with a valid "Role: implementer | Effort: medium | Task: Merge card" brief. No plugin ran: no lifecycle-role entry, default model, title = brief first line.
- Later the app was rebuilt with the bundled lifecycle and the child session reopened with no saved role.
- 22:00 the lead sent a plain follow-up via send_message_to_thread. nextAssignment (assign.ts:56) saw no saved role and a non-brief message and made the thread the lead: saved role lead, renamed "[Build] TASK-142: Merge card".

Root cause: the plugin treats "no saved role" as "this is the thread the user started". It never checks whether the thread is a child (its first user message was a brief, or the parent recorded it in .pi/task/workers.json) or whether the task already has a lead. A second path to the same result: createDecision (workers.ts:63) lets a create_child_thread prompt with no Role header through, and that child becomes a lead on its first message.

Related: TASK-90 (one worker per role; blocks Role: lead briefs), TASK-146 (lifecycle not loading), TASK-164.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A thread whose first user message is a valid brief gets that brief's role even if the brief was received while the lifecycle was not running
- [x] #2 A thread with no saved role never becomes lead from a plain message when it is a child of the task
- [x] #3 create_child_thread without a Role header is refused in an active task
- [x] #4 A thread already saved as lead but whose first user message is a brief is corrected
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: Picked up as OpenSpec change single-lead-per-task (worktree is-any-backlog-tas-d8a280, draft PR #39). User decisions: also record the lead's session id and block any other lead; no takeover path, the lead is fixed for the task's life. Commit 1420973d on jk already reads the role from the first saved message for threads with no saved role; this change adds correction of saved leads, the lead record (.pi/task/lead.json) and refusing unbriefed create_child_thread in a task.

2026-12-06: Design simplified at the user's request: task rows (no parent) are leads, child threads never are. pi-gui passes extension flag pi-gui-parent-session to child sessions (on create and reopen, from orchestrationChildren); the lifecycle never makes a flagged thread a lead (brief role or blocked, also when saved as lead). The lead record (lead.json) was dropped.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #39 (merge commit b94f3d85), OpenSpec change single-lead-per-task. pi-gui passes the extension flag pi-gui-parent-session (parent session id) to child sessions on create and reopen, from orchestrationChildren, while the pi-gui-lifecycle built-in is enabled. The lifecycle never makes a flagged thread a lead: it takes the role from the brief in its first message, or is blocked (also when saved as lead, and when the brief names the lead role). create_child_thread without a Role header is refused in a task worktree. Review notes filed as TASK-182.
<!-- SECTION:FINAL_SUMMARY:END -->
