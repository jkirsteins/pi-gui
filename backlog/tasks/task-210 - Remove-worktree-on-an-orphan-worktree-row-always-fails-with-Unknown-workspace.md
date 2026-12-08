---
id: TASK-210
title: >-
  Remove worktree on an orphan worktree row always fails with "Unknown
  workspace"
status: Done
assignee: []
created_date: '2026-12-07T12:18:59Z'
updated_date: '2026-12-07T13:57:10Z'
labels:
  - desktop
  - worktrees
dependencies: []
references:
  - apps/desktop/electron/workspace/app-store-worktree.ts
  - apps/desktop/src/features/threads/thread-groups.ts
priority: medium
type: bug
ordinal: 216000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while implementing TASK-204.2 (change responsive-action-foundation, PR #47).

A worktree workspace gets its own folder row in the sidebar only when its project is no longer in the app (listFolders in apps/desktop/src/features/threads/thread-groups.ts: non-primary rows are orphans only). The "Remove worktree" menu item exists only on that row. But removeWorktree in apps/desktop/electron/workspace/app-store-worktree.ts calls store.workspaceRefFromState on the removed root project and fails with "Unknown workspace: <path>". So an orphan worktree's "Remove worktree" can never succeed.

Repro: add a git project, create a permanent worktree, remove the project, then use "Remove worktree" on the orphan worktree row.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Remove worktree on an orphan worktree row (its project already removed) removes the worktree and its row, covered by a core e2e test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
User decided on 2026-12-07 to fix this in TASK-204.2 (change responsive-action-foundation, PR #47), because the approved "Remove worktree" progress check there needs removal to succeed.

Fix is part of OpenSpec change responsive-action-foundation (PR #47): new capability worktree-removal, scenario "Removing a worktree from an orphan worktree row removes it from disk and the app" in apps/desktop/tests/core/worktrees.spec.ts. The same change also stops selection from falling back to the removed project after the worktree is removed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed in PR #47 (TASK-204.2, merge commit 90dd450a). Main finds the project checkout for an orphan worktree and removes it from disk and the app; selection falls back to a remaining folder. Covered for the normal and --separate-git-dir layouts in apps/desktop/tests/core/worktrees.spec.ts.
<!-- SECTION:FINAL_SUMMARY:END -->
