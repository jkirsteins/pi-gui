---
id: TASK-567
title: A finished pull request that conflicts with its base gets a merge card
status: Done
assignee: []
created_date: '2026-12-31T13:45:51Z'
updated_date: '2027-01-01T05:28:21Z'
labels:
  - lifecycle
  - merge-queue
dependencies: []
references:
  - plugins/lifecycle/src/merge-ready.ts
  - plugins/lifecycle/extensions/lifecycle.ts
  - openspec/specs/task-stages/spec.md
  - openspec/specs/merge-queue/spec.md
  - https://github.com/jkirsteins/pi-gui/pull/334
  - https://github.com/jkirsteins/pi-gui/pull/322
  - https://github.com/jkirsteins/pi-gui/pull/327
  - https://github.com/jkirsteins/pi-gui/pull/333
  - openspec/specs/epic-workflow/spec.md
priority: high
type: bug
ordinal: 806000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: a finished task in the Merge stage can get stuck before the merge, and nobody is told. Each step waits for another:
1. The merge card shows only when every required check passed (isMergeReady in plugins/lifecycle/src/merge-ready.ts, used by settleMonitor in plugins/lifecycle/extensions/lifecycle.ts).
2. GitHub starts no pull request checks while the pull request conflicts with its base. So on a head pushed in that state the required checks stay pending for ever (mergeReady false, ciPending true).
3. The lifecycle rules let the base be merged in only when the merge queue asks for it.
4. The task enters the merge queue only through the merge card.

User's words, about TASK-305.18: "I think you're stuck. Task-305.18 is waiting for an approval that you're not asking for". Later: "Why was this stuck?"

Seen on 2026-12-31, all open, not a draft, CONFLICTING, no checks reported:
- PR #322 (TASK-473.7), about 10 hours
- PR #333 (TASK-305.18, head 68e5085ad), about 22 hours. It held up TASK-305.19 and TASK-305.20.
- PR #334 (TASK-431.2, head 70a2d71f0)
- PR #327 (TASK-470.7). It held up TASK-470.9 and TASK-470.16. Its lead told the user that it waited for the merge card, which did not exist.
Calling set_stage monitor again shows no card.

Not affected:
- A conflict that appears after the checks passed on the head: isMergeReady accepts it.
- A lead that decides merges itself (Merge on Lead decides): settleMonitor joins the queue when the pull request is open, without waiting for the checks.

Epic subtask leads: a subtask lead never decides its own merge. That is by design. Its merge card goes to the workflow thread, where the Merge setting of that thread says who answers (openspec/specs/epic-workflow/spec.md). So Lead decides works for subtasks as soon as the card shows. It needs no separate fix.

Workaround: the user types "merge and archive" (or "merge") in the task's own thread, and the lead calls join_merge_queue. Do not use the other workaround that was tried, the babysitter merging the base in before the queue asks: it breaks the lifecycle rules.

Proposal, not binding: also offer the card when the pull request is open, not a draft, CONFLICTING, and no required check failed. The queue already has a conflicting head updated and merges only after the required checks pass.

Out of scope: the silence watch does not notice this state, because the PR Babysitter's wake-ups every 10 minutes count as activity. The looping card after "Not yet" is TASK-568.

Related tasks: TASK-568, TASK-547, TASK-85.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The merge card shows for an open, non-draft pull request that conflicts with its base and whose required checks did not run on its head, also for the lead of an epic subtask
- [x] #2 The card says that the pull request conflicts with its base and that the required checks have not passed on this commit
- [x] #3 No merge card shows for a conflicting pull request with a failed required check
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Closed as duplicates: TASK-569. Its context is merged into this description.

OpenSpec change: merge-card-on-conflict. User decision 2027-01-01: show the merge card for the conflicting pull request and let the merge queue solve the conflict. Considered and not chosen: the babysitter merges the base in before the card shows. It asks the user later, often does the conflict work and CI twice, and reverses the 2026-12-27 decision that only the merge queue updates a branch with its base. The gap in the silence watch is TASK-573.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #345. The merge card now also shows for an open, non-draft pull request that conflicts with its base and has a pending required check and no failed one, also for epic subtask leads. The card says that the pull request conflicts and that its required checks have not passed on this commit. The merge queue is unchanged: it solves the conflict after the approval and merges only after the required checks pass. Known limits: places that show only the card's heading do not mention the conflict, and an open card keeps its sentence when the conflict goes away.
<!-- SECTION:FINAL_SUMMARY:END -->
