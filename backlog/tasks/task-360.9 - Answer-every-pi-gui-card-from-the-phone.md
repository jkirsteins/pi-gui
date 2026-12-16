---
id: TASK-360.9
title: Answer every pi-gui card from the phone
status: In Progress
assignee: []
created_date: '2026-12-13T00:07:36Z'
updated_date: '2026-12-16T13:15:50Z'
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
- [ ] #1 Every open card of a thread (question, quick answer, design or plan approval, amendment, merge) shows on the phone with its heading, context and options
- [ ] #2 Choosing an option, or typing a reply instead, answers the card on the desktop exactly as the same action in a desktop window would
- [ ] #3 A card answered on the desktop disappears from the phone, and answering a card that is already closed shows a clear message and changes nothing
- [ ] #4 Threads with an open card carry the needs-you mark in the phone's thread list
- [ ] #5 Desktop validation tests and phone UI tests (demo host and end-to-end) cover every criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: phone-cards

User decision (from TASK-417): the phone follows the inline question model. Question content shows in the phone transcript (open while waiting, folded to its outcome after, with the subtask label in workflow threads), and the phone card holds only the answer controls. Builds on TASK-417's question records, so it merges after TASK-417.
<!-- SECTION:NOTES:END -->
