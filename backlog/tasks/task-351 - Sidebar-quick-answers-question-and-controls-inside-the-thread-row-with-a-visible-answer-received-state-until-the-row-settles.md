---
id: TASK-351
title: >-
  Sidebar quick answers: question and controls inside the thread row, with a
  visible "answer received" state until the row settles
status: Done
assignee: []
created_date: '2026-12-12T11:43:56Z'
updated_date: '2026-12-15T14:42:50Z'
labels:
  - desktop
  - ux
  - sidebar
dependencies: []
references:
  - openspec/specs/sidebar-quick-answers/spec.md
  - apps/desktop/src/features/threads/sidebar.tsx
  - apps/desktop/src/features/threads/thread-groups.ts
  - >-
    backlog/tasks/task-204.11 -
    Show-progress-text-visibly-next-to-the-action-spinner-not-only-as-accessible-name-and-tooltip.md
priority: high
type: enhancement
ordinal: 395000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the experimental sidebar quick answers (spec openspec/specs/sidebar-quick-answers/spec.md; for example Merge / Not yet, or Archive task / Keep open) are meant to let the user answer without opening the thread. Two problems make them confusing:
1. The quick-answer controls render apart from the thread row they belong to, so it is not clear which thread a question is about. The user wants the thread row and its question in one unit.
2. After a click, the question disappears at once, but the thread row (for example a thread that is being archived) stays and vanishes only later. In between nothing shows that the answer was taken. It looks as if the click did nothing, or as if two unrelated things happened. The user wants an activity indicator and one coherent sequence that shows the answer is being acted on, so the user understands the question and the row work together.

Direction (to settle in a short UX pass; keep it simple):
- One row unit: the thread title, then the question in short form, then its two options, all inside the same row with the row's hover, selection and focus.
- After an answer, the row shows the chosen answer and an in-progress state (for example "Archiving..." or "Merging..." with a spinner) until the outcome lands. Then it settles: the row leaves the list (archive), changes its badge (merge), or returns to normal (Keep open / Not yet).
- If the action fails, the row says so and offers the question again, instead of silently reverting.

Fits with: TASK-204.11 (progress text next to the action spinner on thread rows; reuse it), the shared action helper from the TASK-204 responsive UI work (pending state for main-process actions), TASK-342 (card behavior in the thread; the sidebar stays one click for these two-option cards unless the UX pass decides otherwise).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A thread's quick answer renders inside that thread's sidebar row, as one unit with the row's hover, selection and focus, not as a separate block
- [ ] #2 Clicking an option shows the chosen answer and an in-progress indicator in the same row until the outcome is applied
- [ ] #3 When the outcome lands, the row settles in one step: an archived thread leaves the list, a merged thread shows its new state, and a declined question returns the row to normal
- [ ] #4 The question never disappears while the row shows no progress and no result
- [ ] #5 A failed action shows the failure in the row and offers the question again
- [ ] #6 The pending row has an accessible name that says what is happening
- [ ] #7 The sidebar-quick-answers spec is updated, and end-to-end tests on the Electron app cover archive, keep open, merge, and a failed action, including the in-progress state
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: sidebar-quick-answers-in-row. Decided 2026-12-14: after Merge, the row shows 'Merging...' until the lead's turn after the merge-approved message ends; then it settles (Merged badge) or returns to normal if the lead did not merge.

2026-12-15: PR #147 passed review, but jk had changed the cards underneath (archive card removed, merge card now Merge and archive / Merge, keep open / Not yet, new answerQuestionCard IPC). The user chose to redesign the change against current jk; the task went back to design.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #147: https://github.com/jkirsteins/pi-gui/pull/147
<!-- SECTION:FINAL_SUMMARY:END -->
