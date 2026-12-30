---
id: TASK-473.16
title: >-
  Archiving a thread removes it from the thread list at once; cleanup runs in
  the background (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-26T03:12:06Z'
updated_date: '2026-12-29T15:18:40Z'
labels:
  - desktop
  - ux
  - sidebar
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 665000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user archived a thread that had removed 12 worktrees. Instead of leaving the sidebar at once, the row showed as active again while the archive ran. This breaks TASK-473 principles P1 (acknowledge within 100 ms) and P2 (optimistic, reconcile later). Reported in the "Archive Thread UX Bug" thread. Related tasks: TASK-110 (archive lands on the wrong thread), TASK-128 (archiving a thread family stops running threads), TASK-444 (worktree cleanup tests should click the sidebar Archive action).
Scope: on Archive, the renderer hides the row at once, before main answers. Stopping the run and removing the worktree run in the background. If the archive fails, the row comes back with a visible error and Retry. Not in scope: changing what archiving does.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main slowed by 2 s, an archived thread, also one with an open card or a running turn, leaves the sidebar within 150 ms and does not come back while the archive finishes
- [ ] #2 While an archive runs, the thread is off the list on the other surface too, and stays off the phone's list after a reconnect
- [ ] #3 A failed archive brings the row back on both surfaces, with a visible error where the user clicked
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done.

2026-12-29 understanding confirmed in the task thread: the instant hide, the slow step outside the window queue and the error on failure already shipped. What is left is that main does not mark the thread as leaving during an archive, so other surfaces and a reconnected phone still list it. The Retry button is dropped, because the returned row still has Archive; it comes back when archives fail in real use or the user asks for it.

2026-12-29 design approved, OpenSpec change archived-thread-stays-gone. Trial result: the clicked window already hides the row at once; a second window and the phone keep it until the archive ends. Code from before 2026-12-24 also kept the row in the clicked window and showed it as running for a moment. The user's exact case is not proven.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #308: https://github.com/jkirsteins/pi-gui/pull/308
<!-- SECTION:FINAL_SUMMARY:END -->
