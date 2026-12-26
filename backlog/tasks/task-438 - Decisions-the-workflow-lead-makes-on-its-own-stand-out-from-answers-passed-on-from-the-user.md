---
id: TASK-438
title: >-
  Decisions the workflow lead makes on its own stand out from answers passed on
  from the user
status: Done
assignee: []
created_date: '2026-12-17T10:29:24Z'
updated_date: '2026-12-26T08:12:53Z'
labels:
  - workflow
dependencies: []
priority: medium
type: enhancement
ordinal: 564000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In an epic workflow, the workflow lead answers subtask leads' questions with answer_subtask_question. It either passes on the user's answer or decides itself. Today the workflow thread shows each answer as a plain custom message, and a self-made decision differs from a passed-on user answer only by one text line ('Decided by: the workflow agent'). The subtask lead's thread gets only 'The workflow thread answered ... with ...' and does not say who decided. The epic workflow panel shows nothing about decisions. The user watches only the workflow thread, so autonomous decisions should be easy to spot, audit and overrule. Raised by the TASK-435.1 lead during the TASK-435 epic and kept out of that slice (different goal and subsystem).

Related tasks: TASK-435, TASK-435.2 (epic panel roll-up).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In the workflow thread, an answer the workflow lead decided itself looks visibly different from one passed on from the user
- [x] #2 The subtask lead's thread says whether the user or the workflow lead decided the answer
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Covered by OpenSpec change lead-autonomous-decisions (PR #256, merged). A workflow lead's self-made answer now shows as a distinct "Decided by the workflow lead" decision entry with What, Why, Cost and Impact; a passed-on user answer shows as a separate workflow-answer message. The subtask lead's thread gets a note saying whether the user or the workflow lead decided.
<!-- SECTION:FINAL_SUMMARY:END -->
