---
id: TASK-417
title: >-
  Question content inline in the transcript; the card above the composer only
  answers
status: Done
assignee: []
created_date: '2026-12-16T09:41:56Z'
updated_date: '2026-12-16T16:36:59Z'
labels: []
dependencies: []
priority: high
type: enhancement
ordinal: 508000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
What: move everything a question card shows into the chat transcript, and shrink the card above the composer to the answer controls only.

Why: a tall card above the composer covers the transcript and works badly on small screens. In the transcript, the user can scroll up to earlier messages for context while answering.

Decisions from discuss (user's answers):
- Everything moves inline, including approval tabs (Proposal / Specs / Changes, folded and two-pane outlines, word-level change diffs).
- While a question is open, its content (heading, markdown context, diagrams, tabs) is drawn in the transcript where it was asked. The card holds only the heading, the options, the text field, Send and Dismiss/Cancel, plus a way to jump to the content.
- Once answered, the item collapses to its one-line record with the outcome, as today. Expanding shows the context and, new, the tabs as they were when asked. Tabs are stored with the record and survive a restart.
- Epic workflow threads: a subtask lead's question is drawn and recorded in the workflow thread's transcript as if the workflow thread had asked it, clearly labelled with the subtask that asks. The answer goes back to that subtask lead, whose own transcript keeps its record.

Out of scope: how questions are asked and answered (toggle, Send, typed reply, Stop, archive, restart recovery), text and editor prompts (stay modal), sidebar quick answers, the phone app.

OpenSpec change: inline-question-content.

Related tasks: TASK-342 (card options toggle and Send), TASK-103 (approval Confirm button off screen), TASK-305.14 (evidence on confirmation cards), TASK-348 (transcript jump-to-latest), TASK-351 (sidebar quick answers), TASK-388 (same-label options tick together).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An open question's context and an approval's tabs are drawn in the transcript where asked; the card above the composer holds only the answer controls
- [x] #2 An answered question collapses to its record; expanding it shows the context and the tabs, also after a relaunch
- [x] #3 In an epic workflow thread, a subtask's question is drawn and recorded in the workflow transcript labelled with the subtask, and the answer reaches that subtask lead
- [x] #4 Existing question behaviour (toggle, Send, typed reply, Stop, archive, restart recovery) is unchanged
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: inline-question-content
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #169 (change inline-question-content, archived). An open question's content (context, diagrams, approval tabs) is drawn in the transcript as its record; the card in the message box only answers, with a "Show in transcript" button. Records now save tabs, so they survive a restart. Epic workflow threads get their own labelled record of each subtask lead question via appendQuestionRecord; answers reach the lead. Follow-ups: TASK-425 (stable open-question ID set), TASK-426 (cap the card heading's height). Phone side: TASK-360.9.
<!-- SECTION:FINAL_SUMMARY:END -->
