---
id: TASK-426
title: >-
  Question card: cap the heading's height so a giant unbroken heading cannot
  push Confirm and Cancel off screen
status: To Do
assignee: []
created_date: '2026-12-16T15:36:20Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 531000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review finding from TASK-417 (PR #169, change inline-question-content, second review pass at 98acddae). The user chose to file it here instead of fixing it in that PR (MVP scope; the main flow works).

Review fix RF1.2 made `.question-card__title` wrap anywhere (`min-width: 0; overflow-wrap: anywhere`, `apps/desktop/src/styles/main.css` around line 3191) so a long unbroken word no longer pushes "Show in transcript" off the right edge. The card's height has no limit, though. With an unbroken 1680-character heading in a 1000x600 window, Confirm starts at y=641 and Cancel at y=681, below the window, and wheel scrolling over the card cannot reach them. Without the wrap, Confirm sits at y=393.

Repro from the reviewer: `pnpm exec playwright test -c /tmp/inline-review.Tlrxz8/title-extreme/playwright.config.ts --reporter=line` with PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background and inherited PI runtime variables unset (scratch files may be gone).

Suggested fix: cap the title's height on the card (for example a few lines with a clamp or a scrollable title), while the full heading stays in the question's record in the transcript.

Related tasks: TASK-417.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With an unbroken 1680-character question heading in a 1000x600 window, Confirm, Cancel and Show in transcript are all inside the window and clickable
- [ ] #2 The full heading still shows in the question's record in the transcript
<!-- AC:END -->
