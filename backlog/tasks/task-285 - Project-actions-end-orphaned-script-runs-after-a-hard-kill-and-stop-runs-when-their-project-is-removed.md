---
id: TASK-285
title: >-
  Project actions: end orphaned script runs after a hard kill, and stop runs
  when their project is removed
status: To Do
assignee: []
created_date: '2026-12-09T20:58:46Z'
labels:
  - desktop
  - actions
  - runtime
dependencies:
  - TASK-283
references:
  - TASK-283
  - openspec/changes/project-actions/design.md
priority: low
type: enhancement
ordinal: 294000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Known limits of TASK-283 (project actions), found by its designer on 2026-12-09:

1. If pi-gui is hard-killed (not quit), script runs it started keep running as orphaned process groups. On the next start their records show "Stopped (app quit)" but the processes are not ended. Fix idea: save each run's process group id and, on start, end groups that still exist and still match the saved command.
2. Removing a project from the sidebar hides its runs but does not stop them, and the quit prompt still counts them. Fix idea: stop a project's active runs when it is removed (asking first), or keep them visible somewhere.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a hard kill and restart of pi-gui, process groups of runs that were active are ended
- [ ] #2 Removing a project with active runs either stops them or keeps them visible and stoppable
<!-- AC:END -->
