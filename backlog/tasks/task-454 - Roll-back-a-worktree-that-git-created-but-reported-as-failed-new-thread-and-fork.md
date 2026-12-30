---
id: TASK-454
title: >-
  Roll back a worktree that git created but reported as failed (new thread and
  fork)
status: Done
assignee: []
created_date: '2026-12-22T07:23:03Z'
updated_date: '2026-12-30T01:25:29Z'
labels:
  - desktop
  - worktree
dependencies: []
priority: medium
type: bug
ordinal: 601000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #213 (TASK-281.24, change instant-new-thread-start); pre-existing on jk, so it was not fixed there.

`git worktree add` can create the checkout folder and the branch and still exit non-zero, for example when the project's `post-checkout` hook exits 1. Reproduced: `git -C "$tmp/repo" worktree add -b pi/test "$tmp/wt" HEAD` exits 1, yet `git worktree list --porcelain`, `git show-ref --verify refs/heads/pi/test` and `test -d "$tmp/wt"` show both exist.

In `apps/desktop/electron/workspace/app-store-worktree.ts`, `createThreadSession` (new thread start) and `forkThread` (fork into a worktree) install the rollback only after `worktreeManager.createWorktree` resolves (jk lines 126-127 and 348-349). So a failed-but-partial `git worktree add` leaves the folder and branch behind, and the start reports a failed worktree step. A catalog failure right after git succeeded has the same gap.

Fix direction: install the rollback before calling createWorktree (or have createWorktree clean up what it made on failure), for both callers.

Related tasks: TASK-281.24.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A new thread start whose git worktree add fails after creating the folder and branch leaves neither behind, checked by a test with a failing post-checkout hook
- [x] #2 A fork into a worktree in the same situation leaves neither behind, checked by a test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30: PR #310 (TASK-473.19, not merged yet) fixes this for a new thread and a fork: createWorktree now removes the folder and branch it made when git or the catalog step fails. The test with a failing post-checkout hook is in worktree-manager.spec, on the code both callers share. Do not start this task; close it when PR #310 is merged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed by PR #310 (TASK-473.19, merge commit 37f072f28). createWorktree claims the folder and the branch first, and removes them when git or the catalog step fails. New thread and fork share this code. Checked with real git and a failing post-checkout hook in worktree-manager.spec, on the shared code and not once per caller.
<!-- SECTION:FINAL_SUMMARY:END -->
