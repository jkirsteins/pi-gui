---
id: TASK-437.2
title: Designer and reviewer are archived when a task enters Merge
status: To Do
assignee: []
created_date: '2026-12-17T10:21:45Z'
labels: []
dependencies: []
parent_task_id: TASK-437
type: enhancement
ordinal: 562000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When a lifecycle task enters Merge (stage monitor), the app archives the task's designer and reviewer threads. Implementer and PR Babysitter stay visible until Done. If the task later goes back to design, the lead starts a fresh designer (an archived worker frees its role). Part of epic TASK-437.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Entering Merge archives the designer and the reviewer
- [ ] #2 The implementer and PR Babysitter stay visible after entering Merge
- [ ] #3 After going back to design, the lead can start a new designer
<!-- AC:END -->
