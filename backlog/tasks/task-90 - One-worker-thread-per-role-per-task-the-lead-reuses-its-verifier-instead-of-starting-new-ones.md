---
id: TASK-90
title: >-
  One worker thread per role per task: the lead reuses its verifier instead of
  starting new ones
status: Done
assignee: []
created_date: '2026-12-06T15:06:34Z'
updated_date: '2026-12-06T22:04:50Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/prompts/lead.md
  - plugins/lifecycle/prompts/verifier.md
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/assign.ts
  - plugins/lifecycle/src/roles.ts
  - plugins/lifecycle/src/state.ts
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
priority: high
type: bug
ordinal: 93000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a task should have at most one thread per worker role (one implementer, one verifier, one reviewer, one PR Babysitter). Duplicates clutter the sidebar with identical titles ("Verifier: Sidebar hierarchy" three times), make it unclear which thread holds the latest verdict, throw away the context an earlier worker built up (environment workarounds, mutation-check setup), and can run in parallel in the same worktree.

Seen on 2026-12-06, task "Sidebar hierarchy" (lead session 01a24ad5-f2c7-7308-bbd1-ddcac80dedf5, worktree pi/can-we-group-these-474d5a, PR #10). The lead created 1 implementer, 3 verifiers and 1 reviewer:
- 12:13 verifier 2debc915 for scenarios 1-8, after the first implementer report.
- 12:52 verifier 4cb1cf2a for scenarios 9-15 (task group 6, added to the change mid-build), after the second implementer report. A list_threads call 30 seconds earlier showed 2debc915 as a complete child.
- 14:49 verifier 0a193404 for scenario 16 (added after the design gate re-check), after the third implementer report. list_threads 10 seconds earlier showed both earlier verifiers as complete children. The lead's reasoning: "It's a small change, but the rule calls for one per scenario, so I'll start the verifier".
The single implementer (78250405) was reused for every round via send_message_to_thread, so the lead can reuse a worker; it only failed to do so for the verifier.

Root causes, in order of weight:
1. The lead prompt makes verifier creation a per-report trigger with no reuse rule. plugins/lifecycle/prompts/lead.md, Build: "When the implementer reports, start a verifier the same way (Role: verifier | ...) for the same scenarios." Every implementer report therefore reads as "start a new verifier". The other roles have explicit reuse wording: implementer failures go back with send_message_to_thread, and Review says "start exactly one reviewer" and "ask the same reviewer thread for a second pass". The verifier has neither, and "for the same scenarios" invites the reading that a verifier is scoped to one batch of scenarios.
2. Scope grew in increments during build (group 6, then scenario 16). Each increment produced a new implementer report and therefore a new verifier batch. Any task whose change is amended mid-build will hit this.
3. Nothing enforces the rule in code. create_child_thread (apps/desktop/electron/orchestration/app-store-orchestration.ts) knows nothing about roles. The lifecycle extension (plugins/lifecycle/extensions/lifecycle.ts) assigns a role only inside the child, in its own input hook, after the thread already exists; it has no tool_call check in the parent for create_child_thread (it intercepts only edit and write). The task state (.pi/task/state.json, plugins/lifecycle/src/state.ts) does not record which worker threads exist, and the "Task state" section injected into the lead's system prompt does not list them, so the lead depends on remembering thread ids across long sessions and compactions.
4. The sidebar title (sessionName in plugins/lifecycle/src/roles.ts, "<Role>: <task>") carries nothing to tell duplicates apart, so the user cannot tell which verifier is current. This is a symptom, not a cause; with one thread per role it stops mattering.

Ruled out: list_threads is not hiding children. The persisted orchestrationChildren in ~/Library/Application Support/pi/ui-state.json hold all five children with the right parent, and every list_threads result in the lead's transcript listed all existing children.

Related, not in scope: verifiers and the implementer ran at the same time in one worktree (the implementer reported "the verifier was undoing parts of the fix in this worktree"). One verifier per task reduces this but does not by itself serialise verifier and implementer.

Fix direction (decide in design): (a) rewrite lead.md so the first verifier is created once and every later batch goes to the same thread with send_message_to_thread, mirroring the reviewer wording; (b) enforce it in the lifecycle extension: on a tool_call for create_child_thread whose prompt parses as a brief (parseBrief) for a worker role that already has a thread in this task, block the call with a message naming the existing thread id and telling the lead to use send_message_to_thread; record each created worker (role -> childThreadId) from the create_child_thread result in .pi/task/state.json; (c) list the existing workers in the injected "Task state" section. The prompt change alone is not enough: the lead already saw the existing verifier and still created a new one.

Open question for design: how a lead replaces a worker that is genuinely unusable (archived by the user, or blocked by a bad brief). The extension cannot see archive state today; one option is to treat a recorded worker as gone when send_message_to_thread to it fails, another is an explicit replace flag that the lead must justify to the user.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A task has at most one thread per worker role (implementer, verifier, reviewer, babysitter) for its whole life, including when scenarios are added to the change during build
- [ ] #2 When the lead calls create_child_thread with a brief for a role that already has a thread in this task, the call is blocked and the result names the existing thread id and tells the lead to use send_message_to_thread instead
- [ ] #3 A brief for a role with no thread yet in this task still creates the thread as today, with the role's model, effort and sidebar title
- [ ] #4 Each created worker's role and child thread id are recorded in the task state (.pi/task/state.json) and survive an app restart and a context compaction of the lead
- [ ] #5 The Task state section injected into the lead's system prompt lists the existing worker threads by role and thread id
- [ ] #6 lead.md says to create the verifier once and send every later batch of scenarios to the same verifier with send_message_to_thread, in the same way it already does for the implementer and reviewer
- [ ] #7 A worker that receives a second brief by send_message_to_thread keeps its role, model and title and reports back to the lead as it did the first time
- [ ] #8 There is a defined, tested way to replace a worker that can no longer be used (archived or blocked), and it does not silently allow a second live worker of the same role
- [ ] #9 Tests in plugins/lifecycle/test cover: first brief per role allowed, second brief for the same role blocked with the existing thread id, different roles independent, record restored from state.json, and the replacement path
- [ ] #10 Replaying the 2026-12-06 Sidebar hierarchy sequence (three implementer reports, scope added twice mid-build) in a test produces exactly one verifier thread
- [ ] #11 The one-per-role rule holds across parents: a PR Babysitter cannot start a second implementer when the task already has one; babysitter.md routes behaviour fixes to the existing implementer
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Second path to duplicates, found during the analysis: plugins/lifecycle/prompts/babysitter.md says "A fix that changes behaviour goes to an implementer: start one with create_child_thread whose first line is Role: implementer | ...". That creates a second implementer for the same task, parented to the babysitter instead of the lead, so a per-parent check would not catch it. The per-role record must be per task (keyed by the task worktree, .pi/task/state.json), not per parent thread, and the babysitter should instead ask the lead to send the fix to the existing implementer, or send it there itself.

2026-12-06: Picked up as OpenSpec change one-worker-per-role (worktree implement-task-90-8df20a). Re-scoped to implementer, reviewer and babysitter, since the verifier role was removed in PR #12. Replacement path chosen by the user: automatic. A recorded worker whose send_message_to_thread fails with 'Unknown thread' (archived) is released. The record lives in .pi/task/workers.json.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-06T16:32:48Z

---

2026-12-06: PR #12 (change drop-verifier-role, merge df003b10) removed the verifier role entirely, so the verifier part of this task is obsolete. What remains is only the general rule of one thread per role per task (implementer, reviewer, babysitter). Re-scope or close accordingly.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #36 (merge commit 630c94a7), OpenSpec change one-worker-per-role. The lifecycle plugin records each task's worker threads in .pi/task/workers.json. It blocks a second create_child_thread for a role the task already has (from any thread of the task), and refuses bad briefs and lead briefs before the child exists. A recorded worker is released when send_message_to_thread to it returns "Unknown thread" (archived). The Task state section lists the workers. lead.md says to start each worker once and reuse it; babysitter.md sends behaviour fixes to the lead. The verifier part was obsolete after PR #12. Review notes were filed as TASK-162, TASK-163 and TASK-164.
<!-- SECTION:FINAL_SUMMARY:END -->
