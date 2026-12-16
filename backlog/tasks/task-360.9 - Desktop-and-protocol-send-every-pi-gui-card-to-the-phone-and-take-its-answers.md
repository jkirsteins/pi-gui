---
id: TASK-360.9
title: 'Desktop and protocol: send every pi-gui card to the phone and take its answers'
status: In Progress
assignee: []
created_date: '2026-12-13T00:07:36Z'
updated_date: '2026-12-16T13:35:41Z'
labels:
  - remote
  - ios
  - desktop
dependencies:
  - TASK-360.8
  - TASK-360.19
  - TASK-417
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 429000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
pi-gui tasks stop on cards: ask_user questions, quick answers, design and plan approvals, amendment cards and merge cards. If the phone cannot answer them, work stalls exactly as it does today. This must exist before dogfooding starts, because every later subtask in this epic waits on such cards.

Needs: the iOS walking skeleton and the desktop remote API.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every open card of a thread (question, quick answer, design or plan approval, amendment, merge) and its question records reach the phone as the window draws them, with heading, context, options and the full text of every section, paged when a section is over the message limit
- [ ] #2 An answer from the phone (option, option with text, text alone, dismiss or cancel) takes the window's own code path and has exactly the effect of the same action in a desktop window; an invalid answer changes nothing
- [ ] #3 When two answers to one card race, the first wins and the later one changes nothing; the loser is told who answered and what; answering a card that is already closed gives a clear message and changes nothing
- [ ] #4 The needs-you mark the phone receives follows the card: on while it is open, off once it is answered
- [ ] #5 Desktop validation tests (unit, with a real card over 64 KB) and an end-to-end run with a Rust test phone through a local relay cover every criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: phone-cards

User decision (from TASK-417): the phone follows the inline question model. Question content shows in the phone transcript (open while waiting, folded to its outcome after, with the subtask label in workflow threads), and the phone card holds only the answer controls. Builds on TASK-417's question records, so it merges after TASK-417.

Split decided by the user on 2026-12-16: this task keeps the desktop and protocol half of the `phone-cards` design (scenarios 1 to 7, about 2100 lines), including the first-answer-wins race fix and the end-to-end run with a Rust test phone. The phone core, demo and iOS half (scenarios 8 to 12) moved to TASK-360.26, which waits on this task. TASK-360.10 waits on TASK-360.26.

Acceptance criteria narrowed to the desktop and protocol half after the split; the phone core and iOS criteria moved to TASK-360.26.
<!-- SECTION:NOTES:END -->
