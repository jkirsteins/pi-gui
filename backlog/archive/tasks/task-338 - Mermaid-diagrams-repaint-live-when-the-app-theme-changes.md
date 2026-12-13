---
id: TASK-338
title: Mermaid diagrams repaint live when the app theme changes
status: To Do
assignee: []
created_date: '2026-12-11T20:04:46Z'
updated_date: '2026-12-13T17:37:28Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/64
priority: low
type: enhancement
ordinal: 370000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #64 (render-mermaid-diagrams), which renders ```mermaid blocks in the transcript and follows the light/dark theme. Its theme test switches the theme through Settings, and opening Settings unmounts the timeline, so the test only proves that a freshly mounted diagram uses the new theme. Nothing proves that a diagram already on screen repaints when the theme changes while it is visible (for example through a system light/dark switch). The reviewer also noted that a cancelled render still enters Mermaid's shared render queue, and that mermaid.initialize runs outside that queue, so overlapping theme switches could in theory race. No failing case was reproduced.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A mermaid diagram that is visible in the transcript repaints in the new theme when the app theme changes without leaving the thread
- [ ] #2 Fast repeated theme switches leave every visible diagram in the final theme, with no stale render shown
- [ ] #3 An automated Electron test covers the live theme change on a mounted diagram and fails when the diagram keeps the old theme
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:28Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
