---
id: TASK-581
title: >-
  Merge queue row says checks are running when a conflict stops GitHub from
  running any
status: To Do
assignee: []
created_date: '2027-01-01T09:22:45Z'
labels:
  - merge-queue
dependencies: []
references:
  - apps/desktop/contracts/merge-queue.ts
  - openspec/specs/merge-queue/spec.md
  - https://github.com/jkirsteins/pi-gui/pull/334
priority: low
type: bug
ordinal: 833000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: a waiting task in the merge queue shows "Checks running - 0 of 5 done" although GitHub runs no checks for it. Its pull request conflicts with the base, and GitHub starts no pull request checks in that state. The text suggests work that is not happening.

Seen on 2027-01-01 on the phone: "Fewer repeat check runs", PR #334 (TASK-431.2), head 70a2d71f0, mergeable CONFLICTING, statusCheckRollup empty. The required checks count as not done, so the row shows 0 of 5.

Only the text is wrong. The queue still updates the task when it becomes the head, and checks start then.

Where: stepTextOf and mergeStatusText in apps/desktop/contracts/merge-queue.ts.

Proposal: say that the task waits for its turn to be updated with its base. Found by an agent while answering a question about the merge queue, not requested by the user.

Related tasks: TASK-567
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A waiting task whose pull request conflicts with its base and has no check runs does not show that checks are running, on desktop and phone
<!-- AC:END -->
