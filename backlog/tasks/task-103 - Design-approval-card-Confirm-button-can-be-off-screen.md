---
id: TASK-103
title: 'Design approval card: Confirm button can be off screen'
status: To Do
assignee: []
created_date: '2026-12-06T15:43:29Z'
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
