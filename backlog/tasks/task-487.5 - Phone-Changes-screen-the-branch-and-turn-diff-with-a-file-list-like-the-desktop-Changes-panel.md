---
id: TASK-487.5
title: >-
  Phone Changes screen: the branch and turn diff with a file list, like the
  desktop Changes panel
status: To Do
assignee: []
created_date: '2026-12-28T20:33:38Z'
labels: []
dependencies:
  - TASK-487.4
parent_task_id: TASK-487
priority: high
type: feature
ordinal: 744000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The desktop Changes panel shows the whole diff for a thread's branch or turn with a file tree. The phone has nothing like it. Needs the phone diff rendering and the turn card slice. Decisions are in the parent TASK-487 (word-level highlights, at most 2 unchanged lines around a change, longer stretches as expandable 'N unmodified lines' rows, no raw @@ headers, phone matches desktop).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The phone opens a Changes screen for a thread that lists the changed files with +/- counts
- [ ] #2 Tapping a file shows its diff, rendered like the desktop
- [ ] #3 The screen can switch between the scopes the desktop Changes panel offers
<!-- AC:END -->
