---
id: TASK-557
title: A removal from the merge queue during a stage change is not undone
status: To Do
assignee: []
created_date: '2026-12-30T10:23:00Z'
labels:
  - lifecycle
dependencies: []
priority: medium
type: bug
ordinal: 776000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: `set_stage` reads the task state, runs gates or waits for a card, and then writes the state it built from the first read. When the user removes the task from the merge queue during that time, a move to any stage other than Done writes the old `mergeApproval` back and drops the new `mergeDeclined`. The task then looks approved again although the user took the approval back.

Where: the end of `set_stage` in `plugins/lifecycle/extensions/lifecycle.ts`. The check "The task changed while this call was running" compares `mergeApproval` only when the target is `done`. Pull request #323 keeps the latest `mergeLeaves` in the same place, but not these two fields.

Evidence: read from the code by the implementer and the lead of pull request #323. Not reproduced in a run. The fault is older than #323 and affects every task lead. It needs a removal at the same moment as a move out of the Merge stage, for example back to Review.

Found on 2026-12-30 during the review of pull request #323 (change `subtask-merge-question-channel`).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the user removes a task from the merge queue while set_stage runs, the saved task state holds no merge approval afterwards
<!-- AC:END -->
