---
id: TASK-435.2
title: >-
  Task progress rolls up to the lead row, the epic workflow panel and the
  sidebar
status: Done
assignee: []
created_date: '2026-12-17T10:00:42Z'
updated_date: '2026-12-30T08:13:35Z'
labels:
  - lifecycle
  - progress
dependencies:
  - TASK-435.1
parent_task_id: TASK-435
priority: medium
type: feature
ordinal: 557000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Second slice of TASK-435. The facts-based progress from TASK-435.1 is only useful if the user sees it where they look: the lead thread row in the sidebar, the epic workflow panel (which today shows a running subtask only as Running) and subtask rows. Claude Code, Devin and Amp roll worker status into the parent row instead of listing workers separately. The epic subtitle roll-up from TASK-352 stays.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A lead's sidebar row shows its task's progress line
- [ ] #2 The epic workflow panel shows the progress line for each running subtask instead of only Running
- [ ] #3 A task whose loop signal is on is visibly marked in the sidebar and the epic panel
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: task-progress-rollup
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #182: https://github.com/jkirsteins/pi-gui/pull/182
<!-- SECTION:FINAL_SUMMARY:END -->
