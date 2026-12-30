---
id: TASK-556
title: After a restart, the answer message of a card says who really decided
status: To Do
assignee: []
created_date: '2026-12-30T09:16:41Z'
labels:
  - lifecycle
  - orchestration
dependencies: []
priority: low
ordinal: 774000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: when the app restarts with a subtask lead's card open, the card is shown again and its answer reaches the lead as a message. That message always starts with "The user answered a card", also when the workflow lead decided the answer. The lead then reads a wrong statement about who decided.

Where: `restoredAnswerText`, called from `restoredAnswerMessage` in `packages/pi-sdk-driver/src/session-supervisor.ts`. The structured record is correct: `restoredAnswer.byAgent` is set when an agent decided (added by pull request #323, change `subtask-merge-question-channel`). Only the sentence does not use it.

Impact: wording only. The lifecycle plugin reads the structured mark for merge approvals, Done and the merge notice. It affects every kind of choice card, only after a restart.

Found by the review of pull request #323 on 2026-12-30. It needs #323 to be merged first.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A restored card answered by the workflow lead gives the lead a message that does not say the user answered; an answer of the user still says so
<!-- AC:END -->
