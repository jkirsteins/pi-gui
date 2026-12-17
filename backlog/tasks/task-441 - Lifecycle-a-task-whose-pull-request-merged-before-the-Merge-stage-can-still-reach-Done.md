---
id: TASK-441
title: >-
  Lifecycle: a task whose pull request merged before the Merge stage can still
  reach Done
status: In Progress
assignee: []
created_date: '2026-12-17T14:08:43Z'
updated_date: '2026-12-17T14:09:45Z'
labels:
  - lifecycle
dependencies: []
priority: medium
type: bug
ordinal: 572000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found on 2026-12-17 in TASK-360.31 (epic TASK-360). The user told the lead to merge PR #176 while the task was in the review stage, because the final iOS gate kept failing on an overloaded Mac. The user then confirmed a checks waiver. The task can never reach Done, because every path is refused:
- `set_stage monitor`: "Script gate into monitor: FAILED. The pull request for this branch is not open (state: MERGED)." The monitor gate needs an open, ready pull request.
- `set_stage done`, no outcome: "Cannot go from review to done: the next stage is monitor."
- `set_stage done` with `outcome: completed`: "Close gate: FAILED. The pull request is merged. Use set_stage with done without an outcome instead."

So a pull request merged before the monitor stage is a dead end. A checks waiver does not help, because it only skips tests. In an epic workflow the stuck lead keeps showing as running and holds one of the concurrent slots, and the workflow cannot count a running subtask as done.

Likely fix: allow `set_stage done` with no outcome from review or pr when the task's pull request is already merged into the base branch (merged label, purple badge, backlog task set to Done), possibly after the user's confirm on the Done card. Alternatively, let the monitor gate accept an already merged pull request.

Related tasks: TASK-360.31
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A task in the review or pr stage whose pull request is already merged into its base branch can move to done with no outcome, and ends as [Merged]
- [ ] #2 The other transitions keep their current gates: a task whose pull request is open still goes through monitor
- [ ] #3 A test reproduces TASK-360.31's case, a pull request merged during review, and shows the task reaching Done
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: done-after-early-merge
<!-- SECTION:NOTES:END -->
