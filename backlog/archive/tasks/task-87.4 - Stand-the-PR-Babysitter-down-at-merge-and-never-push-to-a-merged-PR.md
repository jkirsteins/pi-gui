---
id: TASK-87.4
title: Stand the PR Babysitter down at merge, and never push to a merged PR
status: Done
assignee: []
created_date: '2026-12-06T14:43:49Z'
updated_date: '2026-12-06T21:28:59Z'
labels:
  - lifecycle
  - plugin
dependencies:
  - TASK-87.1
  - TASK-87.3
references:
  - plugins/lifecycle/prompts/babysitter.md
  - plugins/lifecycle/prompts/lead.md
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/src/stages.ts
  - plugins/lifecycle/src/state.ts
parent_task_id: TASK-87
priority: high
type: bug
ordinal: 90000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: stopping the babysitter currently depends on an agent reading a message and calling the right tools. In the TASK-87 incident each link failed. The babysitter checked PR state only at the start of its loop (prompts/babysitter.md step 1), then spent about 2 minutes merging jk and running Electron tests. Meanwhile the lead merged PR #11 (14:38:28) without checking whether the babysitter was mid-run (prompts/lead.md, Monitor). The babysitter then pushed df66e111 to the merged head branch at 14:38:42 and created a fresh 10-minute wake-up after the merge. That push only held a merge of jk, so it was harmless this time. A real fix pushed this way would be stranded on a merged branch with nobody told.

The Done gate (plugins/lifecycle/src/gates.ts, set_stage done) checks the merge but nothing about the task's workers or schedules. The plugin records which threads belong to a task (role custom entries, .pi/task/state.json); scheduled tasks record originSessionId and their target session. Whether the plugin can reach the scheduled-task store, or the app must do this on a lifecycle event, is a design question to settle with a spike.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When a task enters Done, every active scheduled task whose originSessionId or target session belongs to one of the task's threads is completed by code, with no agent tool call
- [x] #2 When a task enters Done, a running babysitter of that task is stopped (using the stop capability from TASK-87.3)
- [x] #3 prompts/babysitter.md tells the babysitter to re-check the PR state immediately before every push, and to push nothing and stop if the PR is merged or closed; a test in plugins/lifecycle/test asserts this rule is present
- [x] #4 prompts/lead.md tells the lead, before merging, to stop the babysitter or confirm it is idle; a test in plugins/lifecycle/test asserts this
- [x] #5 prompts/babysitter.md names how to target its own thread when creating its wake-up (its session id), so it does not guess current
- [x] #6 An end-to-end check: with a babysitter mid-run, the lead merges and moves to Done, and afterwards the PR head branch has no commit after mergedAt and no schedule of the task is active
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up 2026-12-06 as part of OpenSpec change stop-babysitter-after-merge (with all of TASK-87).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Entering done emits pi-gui:task-done; the app stops the lead's running descendants and completes their active schedules. Lifecycle push guard refuses git push when the branch's PR is merged or closed. Babysitter re-checks the PR before every push and uses session_id current; the lead stops the babysitter before merging. Tests: task-done-stand-down.spec.ts, push-guard.test.ts, lifecycle-push-guard.test.ts, task-done.test.ts, prompts.test.ts. Follow-up TASK-157. Merged in PR #28 (merge commit 478ffd47, 2026-12-06), OpenSpec change stop-babysitter-after-merge (archived 2026-12-06). Each acceptance criterion is covered by a scenario check in openspec/specs (scheduled-tasks, thread-archive, child-thread-control, push-guard, task-stages, role-instructions). All 24 passed in the PR gate and again on the final head. Review notes filed as TASK-155, TASK-156, TASK-157.
<!-- SECTION:FINAL_SUMMARY:END -->
