---
id: TASK-567
title: A finished pull request that conflicts with its base gets a merge card
status: To Do
assignee: []
created_date: '2026-12-31T13:45:51Z'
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
priority: high
type: bug
ordinal: 806000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: a task in the monitor stage can get stuck before the merge, and nobody is told. The merge card shows only when every required check passed (isMergeReady in plugins/lifecycle/src/merge-ready.ts, used by settleMonitor in plugins/lifecycle/extensions/lifecycle.ts). GitHub starts no pull request checks while the pull request conflicts with its base, so on a head pushed in that state the required checks stay pending. The lead may not merge the base in before the merge queue asks for it, and the task enters the queue through the merge card. So the card never shows.

Seen on 2026-12-31 with TASK-431.2, PR #334, head 70a2d71f0: open, not a draft, mergeable CONFLICTING, no checks reported, state.json with mergeReady false and ciPending true. Calling set_stage monitor again showed no card.

A conflict that appears after the checks passed on the head is not affected: isMergeReady accepts it. A lead whose own Merge setting is Lead decides is not affected either: settleMonitor joins the queue when the pull request is open, without waiting for the checks.

Workaround: the user types "merge" in the task's thread, and the lead calls join_merge_queue.

Proposal, not binding: also offer the card when the pull request is open, not a draft, CONFLICTING, and no required check failed. The queue already has a conflicting head updated and merges only after the required checks pass. The card should say that CI has not run on this commit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The merge card shows for an open, non-draft pull request that conflicts with its base and whose required checks never started on its head
- [ ] #2 The card says that the required checks have not run on this commit
- [ ] #3 No merge card shows for a conflicting pull request with a failed required check
<!-- AC:END -->
