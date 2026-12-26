---
id: TASK-486
title: Workflow agent prompt is wrong when every decision type is Ask me
status: To Do
assignee: []
created_date: '2026-12-26T03:26:46Z'
labels:
  - lead-decisions
dependencies: []
priority: low
type: bug
ordinal: 668000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #256 (OpenSpec change lead-autonomous-decisions, task 'Lead autonomous decisions'). apps/desktop/electron/workflows/workflow-agent-prompt.ts:31: when all eleven types are Ask me, the prompt says the user decides every type except subtask questions, but subtask questions also go to the user then.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With every type on Ask me, the workflow agent prompt says the user decides every type
<!-- AC:END -->
