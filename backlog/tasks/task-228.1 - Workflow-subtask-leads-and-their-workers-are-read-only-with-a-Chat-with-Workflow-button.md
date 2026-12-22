---
id: TASK-228.1
title: >-
  Workflow subtask leads and their workers are read-only, with a Chat with
  Workflow button
status: Done
assignee: []
created_date: '2026-12-17T16:01:54Z'
updated_date: '2026-12-21T21:43:21Z'
labels:
  - lifecycle
  - desktop
  - ux
  - epic-workflow
dependencies: []
parent_task_id: TASK-228
priority: medium
type: enhancement
ordinal: 574000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-228's first slice makes a plain task's workers read-only (a notice and a Chat with Lead button replace the composer). In an epic workflow, the workflow thread is the only entry point, but the user can still type into a subtask lead or its workers and bypass the workflow thread.

What: when a lead started by an epic workflow, or one of its workers or helpers, is shown, the composer cannot send. It shows a notice that the workflow thread coordinates this subtask and a Chat with Workflow button that opens the workflow thread. The pill row from the first slice stays as it is. Builds on the read-only composer from the first slice of TASK-228 and on workflowLeadOf in apps/desktop/contracts/workflow-cards.ts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When a lead started by an epic workflow is shown, the composer cannot send and shows a read-only notice with a Chat with Workflow button that opens the workflow thread
- [x] #2 When a worker or helper of such a lead is shown, the same notice and Chat with Workflow button show
- [x] #3 Workflow threads and task leads outside a workflow keep an enabled composer
- [x] #4 The UI offers no way to unlock a read-only thread
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-21: Picked up as OpenSpec change workflow-subtasks-read-only (Spec task).

2026-12-21: Merged in PR #203 (merge commit 6619f9ec) into jk. OpenSpec change workflow-subtasks-read-only archived. Review NOTE filed as TASK-448.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #203: https://github.com/jkirsteins/pi-gui/pull/203
<!-- SECTION:FINAL_SUMMARY:END -->
