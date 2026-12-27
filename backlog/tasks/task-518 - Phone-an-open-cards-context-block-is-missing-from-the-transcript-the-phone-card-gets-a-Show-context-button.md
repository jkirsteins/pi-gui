---
id: TASK-518
title: >-
  Phone: an open card's context block is missing from the transcript; the phone
  card gets a Show context button
status: Done
assignee: []
created_date: '2026-12-27T13:48:08Z'
updated_date: '2026-12-27T17:35:19Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 724000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
What: on the phone, an open question card (for example a subtask lead's "Does this capture what you want?" card relayed to an epic workflow thread) showed only its heading and options. The context block ("Waiting for your answer" record with the understanding summary) that should sit in the transcript above the card was not drawn, so the user could not answer from the phone.

Why: by design (TASK-417, TASK-360.9, TASK-360.26) the phone card holds only the answer controls and the question's context lives in the transcript as a question record. When the record is missing, the card is unanswerable on the phone.

Evidence (2026-12-27): workflow thread "UI Responsiveness UX Audit" (session 261a6507-2bf4-4dfb-9b12-46fda8129776). The desktop wrote the pi-gui.question record for TASK-473.10's understanding card (requestId edb06d02-139c-4a1a-acb4-28ac21796360) as the last session entry, after the lead's PR #260 message. The phone showed the PR #260 message directly above the card and no record. Root cause not found yet; suspects: the phone projection loads the transcript before the mirrored record is appended and is not refreshed, or the record of a relayed subtask card is dropped (phone-view.ts openQuestionIds / phone-projection.ts keepTranscript).

Decisions (user, discuss):
- Fix the missing block so every open card's context record shows on the phone, including cards relayed from subtask leads and sub-threads.
- Add a "Show context" button on the phone card that scrolls to the record, like the desktop's "Show in transcript".
- Keep the small-card design: no context field inside the phone card.

Out of scope: desktop card behaviour, how cards are answered, context inside the card.

Related tasks: TASK-417 (inline question content), TASK-360.9 (cards to the phone), TASK-360.26 (phone shows and answers cards), TASK-473 (feels-local epic).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An open card's context record is drawn on the phone above the card, also for a card relayed from a subtask lead in an epic workflow thread
- [ ] #2 The phone card has a Show context button that scrolls the transcript to that record
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: phone-card-context
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #285: https://github.com/jkirsteins/pi-gui/pull/285
<!-- SECTION:FINAL_SUMMARY:END -->
