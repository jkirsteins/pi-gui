---
id: TASK-530
title: >-
  Transcript: color-coded, collapsible boxes for thread communication,
  decisions, questions and system notes
status: In Progress
assignee: []
created_date: '2026-12-28T20:40:34Z'
updated_date: '2026-12-28T20:40:49Z'
labels: []
dependencies: []
priority: medium
type: enhancement
ordinal: 745000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: in a thread's transcript, the parts where "something happened" (a message from or to another thread, a question asked and answered, a decision, a system note) are hard to spot and look different from each other. Some show as their full text with a grey label, so they look like the agent's reply. Others are uncolored rows. Outgoing messages and lead actions show as plain tool rows, and an answer to a subtask shows twice: a tool row plus the answer text.

User's words: "Consider having a collapsible box - different color (thus standout) indicating inner-thread communication, or indicating decisions etc. (color coded) - and by default collapsible, but i can see that e.g. something happened".

Decisions from discuss:
- All incoming elements get the box: thread messages, closed question records, lead decisions ("Decided by the lead", currently always open), workflow answers, and system notes (lifecycle notes, thread stopped, pause, runtime interrupted).
- Outgoing ones too: send_message_to_thread, create_child_thread / start_thread, answer_subtask_question, set_stage, amend_contract, update_epic_plan show as a box instead of a tool row. The answer to a subtask shows once.
- Collapsed by default, with a label and one-line preview; color per kind.

Related tasks: TASK-417 (merged: question content inline in the transcript), TASK-376 (epic workflow messages show who sent them), TASK-360.33 (iOS transcript looks like the desktop app).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each inline event (thread message in or out, question record, decision, workflow answer, system note) shows as a box colored by its kind, collapsed to a label and a one-line preview, and expands to its full content
- [ ] #2 Outgoing thread messages, worker starts and lead actions show as these boxes instead of plain tool rows; an answer to a subtask shows once
- [ ] #3 An open question and a failed outgoing call stay visible without a click
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: color-coded-transcript-events
<!-- SECTION:NOTES:END -->
