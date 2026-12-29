---
id: TASK-281.43
title: >-
  Re-measure typing and hover lag after TASK-281.40 and TASK-281.41, with the
  automated real-data workload
status: To Do
assignee: []
created_date: '2026-12-15T17:41:49Z'
updated_date: '2026-12-29T21:42:54Z'
labels:
  - desktop
  - performance
dependencies:
  - TASK-281.40
  - TASK-281.41
  - TASK-281.42
references:
  - TASK-281.39
  - TASK-281.40
  - TASK-281.41
  - TASK-281.42
parent_task_id: TASK-281
priority: high
type: spike
ordinal: 488000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-281.41 was split on 2026-12-15. It adds lag probe tags for IPC encoding and decoding by channel. Its two measurement criteria moved here, because they can only be checked after TASK-281.40 lands. The user decided that measurements run without them, so this task uses the automated real-data workload from TASK-281.42, not a manual recording.

Needs:
- TASK-281.40: IPC replies no longer carry the full app state.
- TASK-281.41: IPC encoding and decoding in main are tagged by channel.
- TASK-281.42: the lag workload runs on a copy of the user's real data, with typing and hover, and no user action.

Scope: run that workload on jk after all three merge. Report:
- slow keydowns and hovers (counts and medians),
- renderer and main stalls with their tags,
- the untagged share of main time while the user is active.
For every remaining main or renderer source that blocks over 200 ms, fix it if it is small, or file a TASK-281 subtask with its numbers.

The epic target (TASK-281 acceptance criterion #2): median slow keydown in the composer under 100 ms, no main stall over 500 ms.

Related tasks: TASK-281.39 (the first measurement, 83 min of real use: slow keydown median 1.5 s, slow hover median 460 ms).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The automated real-data workload on jk, after TASK-281.40 and TASK-281.41, is reported in this task's notes: slow keydown and slow hover counts and medians, stalls with their tags, and the untagged share of main time during active use
- [ ] #2 Untagged main time during active use is under 20%
- [ ] #3 Every remaining source that blocks main or the renderer over 200 ms is fixed or has its own TASK-281 subtask with its numbers
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-29: the user closed epic TASK-281 now, on the Dec 15 numbers: on a copy of their data, jk had 0 slow composer keydowns out of 150 and 2 slow hovers out of 72 (before commit 64d05be5 the median slow keydown was 2.6 s). This work is no longer wanted. It never started.
<!-- SECTION:NOTES:END -->
