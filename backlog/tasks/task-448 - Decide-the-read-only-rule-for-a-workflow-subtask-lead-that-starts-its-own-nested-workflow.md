---
id: TASK-448
title: >-
  Decide the read-only rule for a workflow subtask lead that starts its own
  nested workflow
status: To Do
assignee: []
created_date: '2026-12-21T20:52:21Z'
labels:
  - epic-workflow
  - desktop
  - lifecycle
dependencies: []
priority: low
type: task
ordinal: 595000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #203 (TASK-228.1, OpenSpec change workflow-subtasks-read-only).

The read-only rule `readOnlyEntryOf` (apps/desktop/contracts/task-threads.ts) treats a workflow subtask lead as read-only and routes it to its workflow thread. The design assumes a workflow thread cannot also lead a workflow node. But `propose_epic_plan` and `addWorkflow` only refuse a caller that already owns a workflow; they do not refuse a workflow subtask lead. If a subtask lead starts a nested workflow, its composer is read-only and points to the outer workflow, so the user cannot type into the nested workflow's entry point.

Decide the policy: either refuse a nested workflow from a subtask lead, or make the nested workflow thread writable (its own entry point). Normal workflow threads are unaffected today.

Related tasks: TASK-228.1, TASK-228.2
<!-- SECTION:DESCRIPTION:END -->
