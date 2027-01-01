---
id: TASK-569
title: >-
  Merge deadlock: a pull request that conflicts with its base never gets a merge
  card, so it never enters the merge queue
status: To Do
assignee: []
created_date: '2026-12-31T13:51:06Z'
updated_date: '2027-01-01T03:13:32Z'
labels:
  - lifecycle
  - merge-queue
  - bug
dependencies: []
priority: high
type: bug
ordinal: 808000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: seen in TASK-473.7 (PR #322, epic TASK-473) on 2026-12-31. The task was in the Merge stage with a clean review and all scenario checks passing, but the pull request conflicted with jk. Traced by its lead in merge-ready.ts and lifecycle.ts (not confirmed by a run):
1. The merge card shows only when every required GitHub check has passed.
2. While the pull request conflicts with its base, GitHub runs no checks, so pi-gui sees "not ready, checks pending".
3. The lifecycle rules say the base is merged in only when the merge queue asks for it.
4. A task enters the queue only through the merge card.
So each step waits for another, and the task is stuck with no sign to the user. Re-running set_stage to monitor does not change it. The "Lead decides" merge setting, which should queue a ready pull request without waiting for checks, did not apply to this epic subtask lead; possibly it does not apply to subtask leads (not confirmed). Workaround used: the babysitter merges the base into the branch before the queue asks, then the checks run and the card appears.
Scope: a pull request that conflicts with its base can still reach the merge card or the merge queue (for example treat a conflicting PR as queue-eligible and let the queue's update step resolve it, or show the card with "needs update with base"), and the user sees why a task is waiting. Also check whether the Lead decides merge setting reaches epic subtask leads. Related: TASK-547 (merge queue reruns CI on backlog-only commits).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A task in the Merge stage whose pull request conflicts with its base reaches the merge card or the merge queue without a manual base merge
- [ ] #2 A test shows the conflicting case end to end
- [ ] #3 The Lead decides merge setting is honoured for epic subtask leads, or the card explains why not
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2027-01-01T03:13:32Z

---

Duplicate of TASK-567. All context from this task is in TASK-567.

---
<!-- COMMENTS:END -->
