---
id: TASK-281.32
title: 'Window owner: drop a closed window''s renderer id entry'
status: To Do
assignee: []
created_date: '2026-12-12T22:03:56Z'
updated_date: '2026-12-13T17:39:15Z'
labels:
  - desktop
  - main
dependencies: []
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 410000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #112 (TASK-204.9, responsive-ui-closer). apps/desktop/electron/windows/window-owner.ts:104: `rendererIds` entries are reset on navigation and on a renderer crash, but `remove()` does not delete the entry when a window closes normally. A long-lived main process keeps one entry per closed window. Clean it up together with `views` and `schedulers`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Closing a window removes its rendererIds entry, proven by a unit test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:15Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
