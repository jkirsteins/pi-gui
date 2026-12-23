---
id: TASK-360.45
title: >-
  iOS: drag to dismiss the keyboard, and the card above the composer always
  shows its answer options
status: Done
assignee: []
created_date: '2026-12-18T03:20:03Z'
updated_date: '2026-12-18T12:09:40Z'
labels:
  - ios
  - remote
  - ui
dependencies: []
parent_task_id: TASK-360
priority: high
type: bug
ordinal: 585000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user reported two problems in the iOS companion app (PadPi) on 2026-12-18, while dogfooding:
1. **The keyboard cannot be dragged away.** With the keyboard open, scrolling the transcript up should push the keyboard down and close it, the iOS interactive keyboard dismissal (for example `.scrollDismissesKeyboard(.interactively)` on the transcript scroll view). Today the keyboard stays up.
2. **The card's answer options can be hidden.** The card above the composer (`apps/ios/Pi/Views/CardBar.swift`, built in TASK-360.32, with option styling from TASK-360.33) is sometimes so short that the proposed replies sit in a scroll area off screen, so the user cannot see or reach them. The answer options must always be visible and reachable. For example, the card grows to fit its options up to a sensible share of the screen, then scrolls with a visible hint, and it works with the keyboard open.

Constraints:
- Client logic stays in the Rust core; this is SwiftUI layout work.
- iOS guardrails apply (TASK-360.20).
- Tests: at most one focused UI test per scenario on the reused per-worktree simulator (`node apps/ios/scripts/ios.mjs test --only <Target/Class/test>`). Never the full UI or end-to-end suites.
- TASK-360.34 (attachments from the phone's composer) may be running and touches the composer area. Merge `jk` in carefully.

Related tasks: TASK-360.32, TASK-360.33, TASK-360.34
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the keyboard open, dragging the transcript down pushes the keyboard down and closes it, as in standard iOS chat apps
- [ ] #2 The card above the composer always shows its answer options fully, or scrolls with a visible hint, with and without the keyboard open, on the smallest and largest supported iPhone
- [ ] #3 One focused UI test on the reused simulator covers each criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: ios-keyboard-dismiss-and-card-options. User decided (2026-12-18): the card moves into the transcript as its last item (scrolls with it, full height, no inner scroll area) instead of being pinned above the composer.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #195: https://github.com/jkirsteins/pi-gui/pull/195
<!-- SECTION:FINAL_SUMMARY:END -->
