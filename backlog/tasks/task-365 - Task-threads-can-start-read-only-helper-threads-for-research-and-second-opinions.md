---
id: TASK-365
title: >-
  Task threads can start read-only helper threads for research and second
  opinions
status: Done
assignee: []
created_date: '2026-12-13T18:33:20Z'
updated_date: '2026-12-13T18:56:24Z'
labels:
  - lifecycle
dependencies: []
priority: medium
type: enhancement
ordinal: 440000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a task worktree the lifecycle plugin refuses every create_child_thread call whose prompt has no worker header (Role: implementer|reviewer|babysitter|designer | Effort | Task), and each role is limited to one thread. So no thread in a task (lead, designer, implementer) can start an ad-hoc thread for research or an independent second opinion. Seen in practice: a lead in discuss wanted an independent reviewer of its scope, was refused, and shelled out to the codex CLI through bash instead. That bypassed the role model table and the app's thread UI.

The block (plugins/lifecycle/src/workers.ts createDecision) came in with TASK-171. Commit 90ca8216 also added the real fix: in assignRole, a thread with the pi-gui-parent-session flag can never become the lead. So the create block is no longer needed to stop a second lead. If we only removed the block, an unbriefed child would get the "blocked" state ("Do no task work, report to your parent and stop"), and with no role editAllowed would let it edit anything from build onward.

Decisions (user chose option A, a read-only helper):
- Drop the create_child_thread block for unbriefed prompts in a task. Bad headers and the one-thread-per-role limit for briefed workers stay.
- A child started without a header in a task becomes a helper, not blocked: a short helper prompt (do what the parent asked, report back, change nothing in the task).
- Helpers are read-only in the worktree. edit/write inside it are refused, scratch files outside it are fine, and there is no set_stage. They are not recorded in workers.json, and any number can exist.
- The "a child is never the lead" check stays.
- Helpers keep the model the app gives new threads (no roles.json entry).
- Helpers cannot start their own children.
- always.md gains a line: use a helper thread for second opinions or research; do not run other agent CLIs (codex, claude) through bash.

OpenSpec change: task-helper-threads.

Related tasks: TASK-171 (added the block and the child-is-never-lead rule), TASK-90 (one worker thread per role), TASK-4 (role briefs and model table), TASK-228 (one human entry point per piece of work).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a task worktree, create_child_thread with a prompt that has no role header is allowed from any thread in the task and is not recorded as a worker
- [ ] #2 Such a child gets a helper role with a helper prompt instead of the blocked state, and never becomes the lead
- [ ] #3 A helper cannot edit or write files inside the task worktree, cannot call set_stage and cannot start child threads; it may write files outside the worktree
- [ ] #4 Briefed workers keep today's rules: bad headers are refused and only one thread per role is allowed
- [ ] #5 always.md tells agents to use a helper thread for second opinions and research instead of running other agent CLIs through bash
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: task-helper-threads
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #123: https://github.com/jkirsteins/pi-gui/pull/123
<!-- SECTION:FINAL_SUMMARY:END -->
