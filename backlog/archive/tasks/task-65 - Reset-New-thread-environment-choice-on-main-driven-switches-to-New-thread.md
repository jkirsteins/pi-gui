---
id: TASK-65
title: Reset New thread environment choice on main-driven switches to New thread
status: To Do
assignee: []
created_date: '2026-12-06T11:08:41Z'
updated_date: '2026-12-13T17:40:55Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 64000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #2 (change default-new-thread-to-worktree). When main switches the view to New thread (for example after archive-family), resetSurface in apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx is skipped, so an unstarted Local choice from an earlier surface can carry over instead of the Worktree default.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a main-driven switch to New thread, a git folder shows Worktree selected even if Local was clicked on an earlier unstarted surface
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:40:55Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
