---
id: TASK-473.19
title: >-
  Thread list and project actions show their result at once: restore, mark read,
  fork, remove project or worktree, script runs, scheduled tasks, rename
  (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-26T03:54:01Z'
updated_date: '2026-12-30T01:25:22Z'
labels:
  - desktop
  - ios
  - ux
  - sidebar
dependencies:
  - TASK-473.17
  - TASK-473.16
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 672000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why (2026-12-26 follow-up audit, helper thread 750ae547): these rows stay unchanged until main answers:
- Restore and Mark as read (use-thread-actions.ts:132-137, :155-162).
- Remove project and Remove worktree (use-workspace-menu.tsx:157-162, :189-198); Remove worktree runs git worktree remove in the queue (app-store-worktree.ts:30-70).
- Archive and restore of a script run (sidebar.tsx:365-370); pause and delete of a scheduled task.
- Fork thread: the modal stays on "Forking..." and no row appears until the worktree, sync, fork and reload finish (use-tree-fork-modals.tsx:216-226, app-store-worktree.ts:421-520). Fix: reuse the background thread-start record from beginThreadStart (app-store-worktree.ts:234).
- Phone project rename waits for the desktop (pi-remote-core header.rs:158-168), while the desktop rename is optimistic.
Scope: the same optimistic mechanism as the archive fix (TASK-473.16), in the shared client core, for each action on both surfaces.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 For each listed action the surface offers, with its answer held, the row or name changes within 150 ms (desktop: mark read, remove project or worktree, script run archive or restore, scheduled task pause, resume or delete; phone: rename project, remove project, remove worktree)
- [x] #2 With the worktree step slowed 2 s, the fork dialog closes and a starting row shows within 150 ms
- [x] #3 A failure restores the row or name with a visible error; a failed fork shows its error in the starting thread
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: instant-list-and-project-actions

2026-12-29 understanding confirmed. Restore, thread rename and desktop project rename already show at once and need no work. The phone gets instant rename project, remove project and remove worktree only; it has none of the other actions and gets no new buttons. A failed fork shows its error in the starting thread instead of the dialog.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #310 (merge commit 37f072f28). Desktop: mark read, remove project or worktree, script run archive and restore, and scheduled task pause, resume and delete show their result at the click; a failure brings the old row back with its error. Fork closes its dialog at once and shows its setup in a starting thread; a failed fork leaves no worktree. Phone: project rename and both removals show at once. The rules are in the shared Rust core. Not tried on a real iPhone. Known gap: quitting the app or removing the project during a fork's setup can leave its worktree, as with New thread.
<!-- SECTION:FINAL_SUMMARY:END -->
