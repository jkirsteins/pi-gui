---
id: TASK-66
title: Keep folder git status fresh for the New thread environment default
status: To Do
assignee: []
created_date: '2026-12-06T11:08:41Z'
updated_date: '2026-12-13T17:40:46Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 65000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #2 (change default-new-thread-to-worktree). WorkspaceRecord.isGitRepository is derived from persisted worktree catalog rows. (1) A folder whose .git was removed keeps its stale primary row, so it still defaults to Worktree and the start fails with a git error. (2) An app-created worktree that is opened without its owner folder reads as non-git. (3) A folder that becomes a git repo after it is added stays non-git until the next worktree refresh. Consider dropping catalog rows when a refresh fails with "not a git repository", and deriving git status for app worktrees independently of ownership. Code: apps/desktop/electron/application/app-store-utils.ts buildWorkspaceRecords, apps/desktop/electron/workspace/app-store-worktree.ts syncAndListWorktrees.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A folder whose .git directory was removed is reported as not a git repository after the next refresh
- [ ] #2 An app-created worktree opened on its own is reported as a git repository
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:40:46Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
