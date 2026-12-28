---
id: TASK-487.4
title: >-
  Phone transcript shows the 'Edited N files' card after a turn, and a file
  opens its turn diff
status: To Do
assignee: []
created_date: '2026-12-28T20:33:23Z'
labels: []
dependencies:
  - TASK-487.3
parent_task_id: TASK-487
priority: high
type: feature
ordinal: 743000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The desktop shows an 'Edited N files' card with +/- counts after each agent turn that changed files. The phone does not. Needs the phone transcript diff slice. Decisions are in the parent TASK-487 (word-level highlights, at most 2 unchanged lines around a change, longer stretches as expandable 'N unmodified lines' rows, no raw @@ headers, phone matches desktop).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a turn that changed files, the phone shows the card with the file count, the files and their +/- counts
- [ ] #2 Tapping a file shows that file's diff for the turn, rendered like the desktop
<!-- AC:END -->
