---
id: TASK-342
title: >-
  Cards above the composer: options toggle on click, send carries the chosen
  option plus typed context, or text alone
status: Done
assignee: []
created_date: '2026-12-12T11:07:20Z'
updated_date: '2026-12-15T07:30:33Z'
labels:
  - desktop
  - ux
  - lifecycle
dependencies: []
references:
  - apps/desktop/src/features/extensions/question-card.tsx
  - apps/desktop/src/features/conversation/composer-panel.tsx
  - >-
    backlog/tasks/task-61 -
    Question-cards-above-the-composer-waiting-mark-and-the-ask_user-tool.md
  - >-
    backlog/tasks/task-75 -
    Remove-dead-confirm-and-select-branches-from-ExtensionDialog.md
priority: high
type: enhancement
ordinal: 382000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: today a click on a card option sends it at once, and a typed reply answers instead of the options. So the user cannot pick an option and add context ("approve, but rename X"), and on yes/no cards (approve, merge, archive) they cannot easily say "neither, here is what I want" with the card still in view. The user wants one unified behavior for every card, as seen in another agent app (screenshot shared in the thread that filed this, not stored): a question card "Does this capture what you want?" with one option per row, a radio-style mark on the selected row, and a text field "Add more context, if you want..." with a send button under the options.

Current behavior (for orientation only): apps/desktop/src/features/extensions/question-card.tsx sends `{ value: option }` on an option click and `{ confirmed: true }` on the main button of confirm cards. Cards in scope, all shown above the composer:
- ask_user question cards (2 to 4 options)
- design approval, plan approval and contract amendment cards from the lifecycle plugin
- merge card (Merge / Not yet) and archive card

Decided by the user:
- The behavior applies to every card, not only ask_user cards. Unified behavior was preferred over keeping approval and merge at one click.
- Even a card with options must accept extra context, and must let the user pick none of the options and answer with text alone.

Related: TASK-61 (built the question cards and ask_user, Done), TASK-75 (remove dead confirm/select branches from ExtensionDialog, same code), TASK-70 and TASK-142 (archive and merge cards, Done), TASK-297 and TASK-305.1 (re-approval and amendment cards), TASK-280 (open questions survive restart; a half-filled selection should not break that). The discuss-stage intent card in TASK-305.12 uses this card.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every card above the composer (ask_user questions, design and plan approval, contract amendment, merge, archive) shows its options one per row
- [ ] #2 Clicking an option selects it and clicking it again unselects it; at most one option is selected; a click never sends anything
- [ ] #3 Sending with an option selected and text typed delivers both the option and the text to the thread that asked
- [ ] #4 Sending text with no option selected delivers a plain text reply on every card kind, including approval, merge and archive cards, and the card's action (approve, merge, archive) does not run
- [ ] #5 On approval, merge and archive cards the selected action runs only when the user sends, and any typed text reaches the task lead together with it
- [ ] #6 Options can be selected and sent with the keyboard alone
- [ ] #7 End-to-end tests on the Electron app cover toggling an option on and off, option plus text, and text alone, for an ask_user card and for an approval card
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: cards-toggle-options-and-approved-done (Spec task, pi-gui lead thread, 2026-12-14).

Scope widened by the user in the same task: moving a lifecycle task to Done always needs the user's approval on a card; the lead's set_stage done is only a proposal. Flow approved by the user: at most one card per task end. Merge card options 'Merge and archive' / 'Merge, keep open' / 'Not yet' approve Done for that PR and record the archive choice, so no second card after a successful merge. Typed 'merge' or a PR merged outside pi-gui -> one Done card ('Done and archive' / 'Done, keep open'). Completed and closed endings -> one card with the same two options. Changing a finished task's ending -> one card. Epic subtasks: auto-merge under the epic plan's standing approval also counts as Done approval; completed or closed subtasks get a card with only 'Mark done'. The separate 'Task done. Archive this thread?' card is folded into these cards. Cards use a checkbox mark, at most one ticked.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #140: https://github.com/jkirsteins/pi-gui/pull/140
<!-- SECTION:FINAL_SUMMARY:END -->
