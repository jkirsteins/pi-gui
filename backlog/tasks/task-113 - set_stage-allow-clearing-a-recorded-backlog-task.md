---
id: TASK-113
title: 'set_stage: allow clearing a recorded backlog task'
status: To Do
assignee: []
created_date: '2026-12-06T17:44:55Z'
labels:
  - lifecycle
dependencies: []
priority: low
type: enhancement
ordinal: 113000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #17 (change backlog-task-subtitle). Once a lead records backlog_task through set_stage, it can be replaced with another ID but never removed (plugins/lifecycle/extensions/lifecycle.ts around line 528). If a task turns out not to belong to a backlog task, the ID stays in state.json and in the thread titles. Add a way to clear it, for example backlog_task: "none", and rename the lead without the ID.
<!-- SECTION:DESCRIPTION:END -->
