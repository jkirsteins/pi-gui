---
id: TASK-244.2
title: Task tabs in the right side panel (Preview, Flow, PR, checklist, ...)
status: To Do
assignee: []
created_date: '2026-12-08T13:32:11Z'
updated_date: '2026-12-12T11:19:17Z'
labels:
  - desktop
  - ux
  - lifecycle
dependencies: []
references:
  - >-
    backlog/tasks/task-244.3 -
    Move-the-workflow-board-out-of-the-transcript-into-a-Workflow-tab-in-the-right-side-panel.md
  - >-
    backlog/tasks/task-244.4 -
    Intent-tab-in-the-right-side-panel-every-thread-shows-what-it-is-trying-to-achieve.md
parent_task_id: TASK-244
priority: medium
type: feature
ordinal: 253000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-244. See the parent for the full idea, candidate content and mockup notes.

Add task-related tabs to the existing right side panel (the workbench, apps/desktop/src/features/workbench/), next to the current changes, files and terminal tools. Candidate tabs: Preview (embedded browser to test UI changes), Intent & Flow (lifecycle stages as a diagram with current stage and passed gates), Pull request (link, draft/ready, checks, reviews), Checklist (scenarios or plan steps expected vs done, review findings), Linked tickets, Screenshots and mockups, Agents (the task's worker threads).

Content is not decided. Before building, pick the first tabs and write measurable acceptance criteria here.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The first set of tabs is chosen and each has a measurable acceptance criterion written here
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: The first concrete side-panel task tab is filed as TASK-244.3 (High): move the epic workflow board out of the transcript into a Workflow tab. Whatever tab mechanism TASK-244.3 adds to the workbench should be reused here.

2026-12-12: The Intent half of the "Intent & Flow" tab is filed as TASK-244.4 (High). The Flow half (lifecycle stages as a diagram) stays here.
<!-- SECTION:NOTES:END -->
