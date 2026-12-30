---
id: TASK-103
title: 'Design approval card: Confirm button can be off screen'
status: Done
assignee: []
created_date: '2026-12-06T15:43:29Z'
updated_date: '2026-12-15T17:34:26Z'
labels:
  - lifecycle
  - desktop
dependencies: []
parent_task_id: TASK-305
priority: high
type: bug
ordinal: 103000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: on 2026-12-06 (task "Drop verifier role", lead thread 01a24bf9-a970-7308-bbd1-de3bd4d5efe6) the user could not click Confirm on the design approval card shown by set_stage build, because the button was below the visible area. The card lists every scenario with its check. With 14 scenarios it grows taller than the window. The user had to decline twice and then type "approve the plan", which the gate does not accept, so a third card was needed.

Related: change long-dialogs-keep-actions-visible (PR #9, merged 2026-12-06) made choice cards and text prompts keep their buttons on screen. Check whether that fix covers the design approval card (rendered by plugins/lifecycle/src/ask.ts content) and whether this app build includes it, before changing anything.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With a design approval card that lists 20 scenarios in a 1000x600 window, the Confirm and Cancel buttons are fully inside the window without scrolling the page
- [ ] #2 The scenario list scrolls inside the card when it does not fit
- [ ] #3 A named Electron test covers this and fails without the fix
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: approval-card-confirm-on-screen. Spike at e807c5a9 reproduced the bug: at 1000x600 the Confirm checkbox of a confirm card with tabs (folded Specs outline, Changes, long Proposal/Design) is squeezed into a 2px options row and covered. Two-panes layout passes. Existing long-dialogs test misses it because it checks bounding boxes only, not a hit test. Candidate fix: .question-card[data-question-card="confirm"] > .question-card__options { flex-shrink: 0; }
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #155 merged. A confirm card's options row no longer shrinks (`flex-shrink: 0`), so Confirm, Send, Cancel and the message box stay visible and clickable on the design approval card at 1000x600. The long-dialogs Electron test now checks that controls are not covered and fit inside the window in both directions, scrolls with the mouse wheel, and checks that the answer was Confirm. It failed without the fix.
<!-- SECTION:FINAL_SUMMARY:END -->
