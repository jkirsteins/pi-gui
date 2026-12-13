---
id: TASK-222
title: Ship the full MIT notice for vendored lobehub logo paths in packaged builds
status: To Do
assignee: []
created_date: '2026-12-07T13:40:23Z'
updated_date: '2026-12-13T17:17:52Z'
labels:
  - desktop
  - licensing
dependencies: []
priority: low
type: chore
ordinal: 229000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #51 (change sidebar-model-mark-logos). apps/desktop/src/features/threads/model-mark-logos.ts vendors the Claude and OpenAI SVG paths from @lobehub/icons-static-svg 1.107.0 (MIT). The source has a one-line copyright credit, but the MIT permission notice is not included and the credit is stripped from the built renderer assets. Ship the full upstream MIT notice with packaged builds (for example a third-party notices file in the app bundle).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A packaged pi-gui build contains the full lobe-icons MIT copyright and permission notice
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:17:52Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-102, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
