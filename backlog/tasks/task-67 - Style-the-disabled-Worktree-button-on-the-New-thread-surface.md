---
id: TASK-67
title: Style the disabled Worktree button on the New thread surface
status: To Do
assignee: []
created_date: '2026-12-06T11:08:41Z'
labels: []
dependencies: []
priority: low
type: enhancement
ordinal: 66000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #2 (change default-new-thread-to-worktree). For folders that are not git repositories, the New thread Worktree button is disabled, but it has no :disabled style and no tooltip. It looks the same as an enabled inactive button (pointer cursor, opacity 1), so the user cannot tell why clicking does nothing. Files: apps/desktop/src/features/threads/new-thread-view.tsx, the new-thread__environment styles.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The disabled Worktree button looks disabled (not-allowed cursor and reduced opacity or equivalent)
- [ ] #2 Hovering the disabled Worktree button explains that the folder is not a git repository
<!-- AC:END -->
