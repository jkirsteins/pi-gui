---
id: TASK-485
title: >-
  Epic progress text and board use decision settings to say who a subtask waits
  for
status: To Do
assignee: []
created_date: '2026-12-26T03:26:40Z'
labels:
  - lead-decisions
dependencies: []
priority: low
type: bug
ordinal: 667000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #256 (OpenSpec change lead-autonomous-decisions, task 'Lead autonomous decisions'). apps/desktop/contracts/workflow-progress.ts:19: `workflowCounts` is called without decision settings, so with non-default pins the epic progress text and board can say a subtask waits for the user when it waits for the workflow lead, or the reverse. The real card routing and notifications already use the settings.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Epic progress text and board say whether a subtask waits for the user or the workflow lead, by the workflow thread's decision settings
<!-- AC:END -->
