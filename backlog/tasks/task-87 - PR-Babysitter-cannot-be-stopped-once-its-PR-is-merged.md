---
id: TASK-87
title: PR Babysitter cannot be stopped once its PR is merged
status: Done
assignee: []
created_date: '2026-12-06T14:43:11Z'
updated_date: '2026-12-06T21:29:01Z'
labels:
  - lifecycle
  - scheduled-tasks
  - orchestration
dependencies: []
references:
  - apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts
  - apps/desktop/electron/scheduled-tasks/scheduled-task-runtime.ts
  - apps/desktop/electron/workspace/app-store-workspace.ts
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
  - packages/pi-sdk-driver/src/session-supervisor.ts
  - plugins/lifecycle/prompts/babysitter.md
  - plugins/lifecycle/prompts/lead.md
priority: high
type: bug
ordinal: 86000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Reported by the user on 2026-12-06 with a screenshot: after the lead of task "Parent activity rollup" merged PR #11 and moved to Done, the "PR Babysitter: Parent activity rollup" thread kept spinning, could not be archived, and its 10-minute wake-up could not be cancelled by the lead, by the babysitter itself, or by any agent tool. Only the user can remove it, from the Scheduled view.

Incident timeline (UTC, 2026-12-06). Evidence: lead session ~/.pi/agent/sessions/--Users-janis.kirsteins-Library-Application Support-pi-worktrees-pi-gui-why-isn-t-the-pare-6f36ff--/2026-12-06T12-16-50-336Z_01a24b49-14a0-7308-bbd1-de0607321df2.jsonl, babysitter session in the same folder 2026-12-06T14-36-48-361Z_01a24bc9-3969-7308-bbd1-de235f0806d7.jsonl, ~/Library/Application Support/pi/scheduled-tasks.json and catalogs.json.
- 14:36:48 lead enters Monitor and starts the babysitter (child thread 3869a3d4, session 01a24bc9).
- 14:36:59 babysitter loop: PR OPEN, CLEAN, jk 11 commits ahead (backlog-only commits). Its first create_scheduled_task used session_id "current" and failed with "Unknown session: <workspace>:current".
- 14:36:59-14:38:39 babysitter merges origin/jk and runs the Electron tests (about 1.5 minutes).
- 14:38:15 user tells the lead "merge". 14:38:28 PR #11 merged (e30ba605). The lead did not tell or check the babysitter first.
- 14:38:42 babysitter pushes df66e111 to the already merged head branch without re-checking the PR state, then creates scheduled task 24d068c0 (every 10 min).
- 14:38:51 lead archive_child_threads skips the babysitter: "Child thread is running or has queued messages".
- 14:38:54 and 14:39:32 lead sends "PR merged, stop" with send_message_to_thread. Both are queued as follow-ups and wait for the running turn; the first is delivered at 14:39:47 (53 s later).
- 14:39:33 the user archives the lead thread from the sidebar; the archive cascades to the still running babysitter (archivedAt 14:39:33.439).
- 14:39:35 and 14:39:38 lead update_scheduled_task completed/paused on 24d068c0: "Cannot bind a scheduled task to a missing or archived thread."
- 14:39:47-14:39:59 the archived babysitter keeps running two more turns for the queued messages. Its update_scheduled_task calls fail the same way; retrying with session_id fails with "target.workspaceId must not be empty"; list_threads workspace "*" returns "No visible threads". It ends by asking the user to delete the schedule.
- 24d068c0 is still active with nextRunAt 14:48:42. When it fires, claimDueScheduledTasks fails with "Scheduled task target thread is missing or archived." and pauses it with an error, as already happened to "Babysit PR #2" (5d5bfc86) at 13:08:48.

Root causes (one subtask each):
1. updateScheduledTask re-validates the existing target even when only the status changes, so a schedule bound to an archived thread can never be paused or completed by an agent.
2. Archiving a thread only writes archivedAt. It does not stop the run, drop queued messages, or stop scheduled tasks bound to the thread.
3. A lead has no way to stop a running child: send_message_to_thread is follow-up only and archive_child_threads refuses busy children.
4. Nothing in the lifecycle stands the babysitter down at merge or Done. The babysitter checks PR state only at the start of a loop, so a long loop can push to a merged branch, and the lead merges without checking whether the babysitter is mid-run.

Observation, not in scope: the lead's custom babysitter brief replaced prompts/babysitter.md's loop and told it to merge jk whenever the PR "falls behind", even though GitHub reported CLEAN. The long test run that followed is what widened the race window.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After a lead merges a task's PR and the task reaches Done, no scheduled task created by or targeting any of that task's threads is still active, without any user action
- [x] #2 After the merge, the babysitter is idle and archive_child_threads archives it in the same lead turn that merged
- [x] #3 No commit is pushed to a PR head branch by the babysitter after that PR's mergedAt
- [x] #4 All subtasks of this task are Done
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up 2026-12-06 together with all four subtasks. OpenSpec change: stop-babysitter-after-merge (worktree pi/what-s-the-highest-cf575a). User decision: add a code push guard (refuse git push from a task thread when the branch's PR is merged or closed) on top of the prompt rules.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All four root causes fixed (87.1 to 87.4). Merged in PR #28 (merge commit 478ffd47, 2026-12-06), OpenSpec change stop-babysitter-after-merge (archived 2026-12-06). Each acceptance criterion is covered by a scenario check in openspec/specs (scheduled-tasks, thread-archive, child-thread-control, push-guard, task-stages, role-instructions). All 24 passed in the PR gate and again on the final head. Review notes filed as TASK-155, TASK-156, TASK-157. Note: PR #28 itself was merged under the old app build, so the lead waited for the babysitter to report idle before merging.
<!-- SECTION:FINAL_SUMMARY:END -->
