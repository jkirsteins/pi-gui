---
id: TASK-523
title: >-
  A workflow lead's answer to a subtask card always leaves its decision entry,
  also when the runtime stops
status: To Do
assignee: []
created_date: '2026-12-28T09:44:37Z'
labels:
  - desktop
  - epic-workflow
dependencies: []
priority: low
type: bug
ordinal: 733000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by reading the code during review fix round 1 of PR #290 (OpenSpec change workflow-plan-changes-follow-design-switch). Not seen in use.

When the workflow lead answers a card with answer_subtask_question, main delivers the answer and then the runtime posts the "Decided by the workflow lead" entry in the workflow thread (apps/desktop/electron/workflows/workflow-runtime.ts, createAnswerSubtaskQuestionTool). If the runtime stops between the two, the answer stands but the workflow thread has no entry.

PR #290 fixes the same gap for update_epic_plan: main stores the entry in the same write as the plan and posts it with the driver function appendThreadNoteOnce until the session file has it. Reuse that here.

Not in scope: who may answer a card, and the note in the subtask lead's own thread.
Depends on PR #290 being merged.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the runtime stops after an answer was delivered and before the entry was posted, the workflow thread shows the entry later, exactly once
<!-- AC:END -->
