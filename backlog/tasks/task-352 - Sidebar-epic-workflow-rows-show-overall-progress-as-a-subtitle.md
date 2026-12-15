---
id: TASK-352
title: 'Sidebar: epic workflow rows show overall progress as a subtitle'
status: Done
assignee: []
created_date: '2026-12-12T11:43:56Z'
updated_date: '2026-12-15T10:27:46Z'
labels:
  - desktop
  - ux
  - sidebar
  - orchestration
dependencies: []
references:
  - openspec/specs/epic-workflow/spec.md
  - openspec/specs/sidebar-thread-hierarchy/spec.md
  - openspec/specs/sidebar-backlog-task/spec.md
  - >-
    backlog/tasks/task-244.3 -
    Move-the-workflow-board-out-of-the-transcript-into-a-Workflow-tab-in-the-right-side-panel.md
priority: high
type: enhancement
ordinal: 396000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: an epic workflow thread (the "Workflow" badge row, for example "Implement TASK-281 as Epic") looks like any other thread row in the left sidebar. To see how the epic is going, the user must open it and read the workflow board. A progress subtitle on the row gives that at a glance. Task rows already show a subtitle (the backlog task ID), so a subtitle is an established pattern there.

Example of what the subtitle could say: "4 of 12 merged - 3 running - 1 needs you". The exact content and wording are for the design: keep it short and pick the few facts that matter most, such as counts by state and whether anything waits on the user.

Open for the design: the user also mentioned workspace (project folder) rows. Decide whether project rows get a similar summary (for example running threads and threads that need attention), or whether only workflow rows get it now.

Related: TASK-219 (epic workflow and its board), TASK-244.3 (workflow board moves to a right side panel tab), sidebar-thread-hierarchy and sidebar-backlog-task specs (existing row layout and subtitle), TASK-204.11 (progress text on rows).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An epic workflow thread's sidebar row shows a one-line subtitle summarizing the epic's progress, with at least the merged and total subtask counts
- [x] #2 The subtitle shows when a subtask waits on the user
- [x] #3 The subtitle updates when a subtask changes state, without opening the thread
- [x] #4 The subtitle fits the row width: it shortens rather than wrapping, and the full text is available on hover and to screen readers
- [x] #5 Whether project folder rows also get a summary is decided in the design and recorded in this task
- [x] #6 An end-to-end test on the Electron app checks the subtitle for a workflow with merged, running and waiting subtasks, and that it updates after a state change
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-15: Built in the same OpenSpec change as TASK-244.3 (workflow-board-side-panel). Decision for AC #5: only epic workflow rows get the progress subtitle; project folder rows get no summary in this change (user decision).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built together with TASK-244.3 in OpenSpec change workflow-board-side-panel (PR #149, merged as f3d6a84d into jk). Epic workflow thread rows in the left sidebar show a one-line progress subtitle, for example "2 of 4 merged - 1 needs you - 1 running". Its order is merged, needs you, failed, running, so "needs you" stays visible longest when the line is cut. It updates live without opening the thread, ends in an ellipsis instead of wrapping, and has the full text as a tooltip and an accessible description. The board summary and the subtitle share one workflowCounts() (src/features/workflows/workflow-progress.ts), and an e2e test checks that they agree before and after a state change. AC #5 decision: project folder rows get no summary (user decision). Checks: unit workflow-progress.spec.ts "progress counts and subtitle text" and e2e epic-workflow.spec.ts "the sidebar row shows workflow progress and updates live".
<!-- SECTION:FINAL_SUMMARY:END -->
