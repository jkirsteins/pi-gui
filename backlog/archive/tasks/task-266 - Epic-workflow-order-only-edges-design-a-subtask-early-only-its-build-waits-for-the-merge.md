---
id: TASK-266
title: >-
  Epic workflow: order-only edges (design a subtask early, only its build waits
  for the merge)
status: To Do
assignee: []
created_date: '2026-12-09T10:36:59Z'
updated_date: '2026-12-13T17:25:43Z'
labels:
  - lifecycle
  - orchestration
dependencies:
  - TASK-219
references:
  - openspec/changes/epic-workflow/tasks.md
  - plugins/lifecycle/extensions/lifecycle.ts
  - apps/desktop/electron/workflows/app-store-workflows.ts
  - apps/desktop/contracts/workflows.ts
priority: low
type: feature
ordinal: 275000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: split out of TASK-219 (epic workflow) on 2026-12-09, in review fix round 1 of PR #59 (OpenSpec change `epic-workflow`). The user cut the order-only edge kind from the first version to keep it small. In that version every edge means "wait for the merge before the design starts".

Idea: a second edge kind, "order-only", for subtasks whose specs are independent but which touch the same files. The dependent subtask may be designed and its design approved before the dependency is merged. Only its build waits. When the dependency merges, the app brings the dependent's worktree up to the base branch and tells its lead to enter build.

How PR #59 built it (removed again in the cut, see git history of PR #59 at a30762db):
- The runner wrote `.pi/task/build-waits.json` (`{ "waitsOn": [...] }`) in the lead's worktree at start, listing unmerged order-only dependencies.
- In the lifecycle, `set_stage` into build for a Spec task read it with `readBuildWaits(root)`. While it listed tasks, the user's approval was saved as `approvedSpec` and the stage stayed design. A later `set_stage` build skipped the design check and the card when `approvedSpec` still matched the spec fingerprint.
- The runner released the hold when every listed dependency was merged: emptied the file, fast-forwarded the worktree to `origin/<base>`, and messaged the lead once.

The reviewer found 5 blocking problems in that design. Fixes to apply when this comes back (the "keep path" planned in fix round 1):
1. The held-approval write skipped the stopped-run and changed-state guards in `set_stage`. Fix: set `approvedSpec` and remember the held IDs, but write the held state only after the `signal?.aborted` check and the `latest` comparison. Test: a card callback that changes the task to another stage and change; the old state must not be written back.
2. The skip reused a fingerprint for another change with identical delta specs. Fix: skip the check and the card only when `current.approvedSpec === fingerprint && next.change === current.change`. Test: approve one change, then enter build with a copy that has another design.md; the card must show again.
3. Deadlock: with concurrency 1, an order-only dependent (lower ordinal) takes the only slot, and its dependency never starts. Fix: in `blockingDependencies`, a dependency of any kind also blocks while it is still `waiting` (not started). A held lead then waits only on running or merged tasks. Test row: concurrency 1, A (ordinal 1) waits order-only on B (ordinal 2), both waiting -> starts B. This changes the rule "order-only dependencies do not delay the start" to "an order-only dependency delays the start only until it has started".
4. The release was saved before it happened. Fix: fetch and `merge --ff-only`, then empty the file, then deliver the message, then save the empty list. A crash repeats the release (the lead may get the message twice), and the lead cannot enter build before its worktree is updated. Test: delivery throws once; the saved list still names the dependency; a second pass releases.
5. The release test compared HEAD with a local tracking ref. Fix: compare with the commit pushed from an independent clone, and assert the message recipient is the held lead.
Fetch with the explicit refspec `+refs/heads/<base>:refs/remotes/origin/<base>` (already fixed for lead starts in TASK-219).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The epic plan card offers two edge kinds, and an order-only dependent is started and designed before its dependency merges, but cannot enter build until it has merged
- [ ] #2 When the dependency merges, the dependent's worktree is fast-forwarded to the base branch and its lead gets one message to enter build, with no second design card when the approved spec for the same change is unchanged
- [ ] #3 An order-only graph with any concurrency of at least 1 always completes: no started lead waits on a subtask that has not started
- [ ] #4 A held approval is never written over task state that changed during the card, and an approval is never reused for a different OpenSpec change
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:43Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority.

---
<!-- COMMENTS:END -->
