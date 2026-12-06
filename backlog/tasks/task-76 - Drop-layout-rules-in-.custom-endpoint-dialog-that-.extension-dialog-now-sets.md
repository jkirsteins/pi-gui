---
id: TASK-76
title: Drop layout rules in .custom-endpoint-dialog that .extension-dialog now sets
status: To Do
assignee: []
created_date: '2026-12-06T12:14:03Z'
labels: []
dependencies: []
references:
  - apps/desktop/src/styles/main.css
  - https://github.com/jkirsteins/pi-gui/pull/9
priority: low
type: chore
ordinal: 75000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #9 (long-dialogs-keep-actions-visible). Since that PR, .extension-dialog sets max-height, display: flex and flex-direction: column, so the same declarations in .custom-endpoint-dialog (apps/desktop/src/styles/main.css, around line 2980) are redundant. Harmless today; the custom-endpoints specs pass.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 .custom-endpoint-dialog no longer repeats max-height, display and flex-direction from .extension-dialog
- [ ] #2 The custom-endpoints e2e specs, including the sticky-actions long-list test, still pass
<!-- AC:END -->
