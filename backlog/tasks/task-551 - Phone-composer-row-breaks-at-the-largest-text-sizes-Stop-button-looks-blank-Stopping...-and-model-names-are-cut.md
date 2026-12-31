---
id: TASK-551
title: >-
  Phone composer row breaks at the largest text sizes: Stop button looks blank,
  "Stopping..." and model names are cut
status: To Do
assignee: []
created_date: '2026-12-29T19:50:22Z'
labels:
  - ios
  - accessibility
  - ui
dependencies: []
priority: medium
type: bug
ordinal: 767000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.22 implementer (PR #311, epic TASK-473) in screenshots of the phone's message box. At the largest accessibility text size: (1) the Stop button looks blank because its white icon grows with the text size while the button stays 32 points wide, so the icon covers the whole button (white on white), for both enabled and disabled; (2) the new "Stopping..." text is cut to "...", though the spinner shows and VoiceOver reads the full text; the same row also cuts the model and thinking names. The icon and button sizes are older code. Screenshots: /Users/janis.kirsteins/Library/Application Support/pi/scratch/pi-gui/task-473-22-stop-s-4e34fc/ (stopping-large.png, stopping-accessibility-extra-extra-extra-large.png; scratch, may be deleted with that worktree).
Scope: lay out the composer's control row so that at every Dynamic Type size the Stop and Send buttons stay visible and tappable and the status text is readable (for example wrap to a second line, or cap the icon size to the button). Related tasks: TASK-473.22.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At the largest accessibility text size the Stop and Send buttons are visible and tappable, enabled and disabled
- [ ] #2 "Stopping..." and the model and thinking names are readable, not cut to "..."
- [ ] #3 A UI or layout test covers the largest text size
<!-- AC:END -->
