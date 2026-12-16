---
id: TASK-423.7
title: >-
  Apply the role table's lead model and effort when pi-gui creates a task or
  subtask lead thread
status: Done
assignee: []
created_date: '2026-12-16T12:31:51Z'
updated_date: '2026-12-16T13:46:52Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
parent_task_id: TASK-423
priority: medium
type: enhancement
ordinal: 525000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-423 (read it for the measurements and sources). Found by TASK-423.1.

Designers, implementers, reviewers, babysitters and the gate check take their model and effort from the lifecycle role table (plugins/lifecycle/roles.json) when their thread starts. Task leads do not, and neither do subtask leads started by an epic workflow. A lead runs on whatever model and effort its thread was created with: the new-thread composer choice, or pi-gui's "Default reasoning effort for new threads" setting. The workflow code that starts subtask leads sets no model or effort. So the table's "lead" entry has never had any effect. TASK-423.1 changes it from high to medium, but that saves nothing until this task applies it. Lead threads are about 30% of Claude plan spend.

Wanted: when pi-gui creates a lifecycle lead thread (a task lead in a task worktree, or a subtask lead started by an epic workflow), the thread runs on the table's lead model and effort.

Decision for design: when the user explicitly picked a model or effort in the new-thread composer, does the user's choice or the table win? Also decide whether the "Default reasoning effort for new threads" setting counts as an explicit choice.

TASK-423.2 (a lead that runs an epic workflow works at high effort) waits on this task, because it needs the same mechanism.

Related tasks: TASK-423.1, TASK-423.2, TASK-181 (per-role model and effort override in Settings).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A new task lead thread with no explicit model or effort choice runs on the role table's lead model and effort
- [ ] #2 A subtask lead started by an epic workflow runs on the role table's lead model and effort
- [ ] #3 The rule for an explicit composer choice versus the table is written in the spec and tested
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: lead-model-from-role-table
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #170: https://github.com/jkirsteins/pi-gui/pull/170
<!-- SECTION:FINAL_SUMMARY:END -->
