---
id: TASK-495
title: >-
  Check settings actions that now run their runtime reload outside the action
  queue
status: To Do
assignee: []
created_date: '2026-12-26T09:52:18Z'
labels:
  - desktop
dependencies: []
priority: medium
type: task
ordinal: 684000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-473.20 (PR #263) moved the slow part of withRuntimeUpdate outside the app-wide action queue. Besides skill and extension toggles, this also moves default model/thinking, scoped models and provider settings operations. The design named only skill and extension toggles; the reviewer found no defect but did not test those callers. Check each caller for ordering or overlap problems and add a check where needed.
Related tasks: TASK-473.20
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each withRuntimeUpdate caller is checked for ordering under concurrent actions, and any defect found is fixed with a test
<!-- AC:END -->
