---
id: TASK-423.10
title: >-
  Compare implementer cost and gate failure rate after the low-effort default,
  and go back to medium if low is not cheaper
status: To Do
assignee: []
created_date: '2026-12-30T12:42:35Z'
labels:
  - cost-optimization
  - lifecycle
dependencies:
  - TASK-423.5
parent_task_id: TASK-423
priority: low
type: spike
ordinal: 781000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-423.5 changes the implementer's default effort from medium to low and raises it to high after a failed scenario check. The saving is not proven for our tasks: the "about 40% lower cost" is Anthropic's number. The user confirmed this follow-up on 2026-12-30: compare after about 30 merged tasks on the new default, and go back to medium if low is not cheaper.

The baseline numbers and the method are in the notes of TASK-423.5. Use the same method: lead threads titled [Merged], implementer threads of the same worktree, the same price weights, per-task sums. Group by the implementer's starting effort. Task sizes differ between periods, so compare medians and quartiles too, not only the mean. Also count tasks raised to high and review fix rounds, because a lower effort can move cost to the reviewer and designer.

Related tasks: TASK-423, TASK-423.5
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The after numbers for at least 30 merged tasks are recorded next to the baseline, with a decision to keep low or go back to medium
<!-- AC:END -->
