---
id: TASK-244.3
title: >-
  Move the workflow board out of the transcript into a Workflow tab in the right
  side panel
status: Done
assignee: []
created_date: '2026-12-12T11:03:01Z'
updated_date: '2026-12-15T10:27:55Z'
labels:
  - desktop
  - ux
  - lifecycle
  - orchestration
dependencies: []
references:
  - apps/desktop/src/features/workflows/workflow-board.tsx
  - apps/desktop/src/styles/workflows.css
  - apps/desktop/src/features/workbench/workbench.tsx
  - apps/desktop/contracts/workbench.ts
  - >-
    backlog/tasks/task-219 -
    Epic-workflow-run-a-backlog-parent-tasks-dependency-graph-as-parallel-task-leads-shown-as-its-own-kind-of-thread.md
  - >-
    backlog/tasks/task-244.2 -
    Task-tabs-in-the-right-side-panel-Preview-Flow-PR-checklist-....md
  - >-
    backlog/tasks/task-265 -
    Epic-workflow-board-reuse-one-dialog-reply-action-for-single-and-batch-design-approvals.md
  - >-
    backlog/tasks/task-352 -
    Sidebar-epic-workflow-rows-show-overall-progress-as-a-subtitle.md
parent_task_id: TASK-244
priority: high
type: enhancement
ordinal: 381000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in an epic workflow thread, the workflow board (subtask list with status: Done / Running / Ready - queued, plus approval buttons) sits above the transcript and takes about half the window height. The transcript and composer get squeezed. The user wants the board in a sidebar instead, and chose the right side panel (workbench) over the left thread sidebar or a collapsible board.

What exists today:
- Board: apps/desktop/src/features/workflows/workflow-board.tsx (WorkflowPane, imported in apps/desktop/src/app/App.tsx). CSS apps/desktop/src/styles/workflows.css caps `.workflow-board` at `max-height: 45%` with its own scroll.
- Right side panel = the workbench: apps/desktop/src/features/workbench/ (workbench.tsx, workbench-state.ts, use-workbench.ts). Tools are typed ToolRef entries in apps/desktop/contracts/workbench.ts (BUILTIN_TOOL_KINDS = files, changes, terminal; plus extension tools), with a per-task saved layout, tab shortcuts and a topbar toggle.

Direction (to be settled in design):
- A "Workflow" workbench tab shows the full board for workflow threads, including the design-approval buttons.
- The transcript of a workflow thread no longer renders the board above it.
- Because the board is hidden when the panel is closed, something must still tell the user when the board needs them (for example a badge on the tab or the panel toggle when an approval is pending). Decide in design.
- Open: open the panel on the Workflow tab by default for workflow threads? Show the tab only in workflow threads?

Related: TASK-219 (built the epic workflow and its board), TASK-244.2 (task tabs in the same side panel; this is the first concrete such tab), TASK-265 (board approval-action cleanup), TASK-228 (one human entry point per piece of work), TASK-204.5 (instant side panel toggles).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a workflow thread, the transcript shows no workflow board above it, so the transcript uses the full height of the main pane
- [ ] #2 The right side panel has a Workflow tab in workflow threads that shows every subtask with its status and the design-approval actions the board offers today
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-352 (High) adds a progress subtitle to the workflow thread's sidebar row. With the board moving into a side-panel tab here, that subtitle is the at-a-glance view; use the same subtask counts for both.

2026-12-15: Picked up as OpenSpec change workflow-board-side-panel, together with TASK-352 (sidebar progress subtitle). Decisions: the right panel does not open on the Workflow tab by default; the Workflow tab shows only in workflow threads; no extra needs-you indicator (AC #3 dropped), because design approvals already reach the user as a card on the workflow lead thread, and the TASK-352 sidebar subtitle is the progress signal.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #149: https://github.com/jkirsteins/pi-gui/pull/149
<!-- SECTION:FINAL_SUMMARY:END -->
