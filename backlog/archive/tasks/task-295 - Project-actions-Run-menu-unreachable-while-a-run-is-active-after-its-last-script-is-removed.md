---
id: TASK-295
title: >-
  Project actions: Run menu unreachable while a run is active after its last
  script is removed
status: To Do
assignee: []
created_date: '2026-12-10T07:40:22Z'
updated_date: '2026-12-13T17:41:28Z'
labels:
  - project-actions
dependencies: []
priority: low
type: bug
ordinal: 303000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #72 (run-button-always-visible). The Run button is disabled when the project has no scripts. If the user removes the project's last script while a run of it is still active, the next window-focus check disables the button, so the menu's Running section and its Stop/Show entries become unreachable. Stop stays available on the run row's hover action. Possible fix: keep the button enabled while the project has an active run. Code: `RunMenuButton` in apps/desktop/src/features/project-runs/run-menu.tsx; spec: openspec/specs/project-runs/spec.md.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With an active run in a project whose scripts were all removed, the Run button stays enabled and its menu shows the run under Running with Stop
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:41:28Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
