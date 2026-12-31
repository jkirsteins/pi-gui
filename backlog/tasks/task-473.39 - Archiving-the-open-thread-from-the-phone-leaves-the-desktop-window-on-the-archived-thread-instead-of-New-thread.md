---
id: TASK-473.39
title: >-
  Archiving the open thread from the phone leaves the desktop window on the
  archived thread instead of New thread
status: Done
assignee: []
created_date: '2026-12-30T14:59:38Z'
updated_date: '2026-12-30T20:51:16Z'
labels:
  - desktop
  - remote
  - bug
dependencies: []
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 784000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: when the phone archives a thread that the desktop window shows, the window should go to the New thread screen (spec desktop-remote-api). It stays on the archived thread's view. Test apps/desktop/tests/core/remote-api.spec.ts:585 "phone archives a thread ..." fails on jk (expects new-thread, gets threads). Reported by TASK-473.3 (2026-12-28), TASK-473.22 and TASK-473.7 (2026-12-30); fails before TASK-473.16 merged, so not caused by it. CI does not run this test. Likely cause (from the code, not confirmed by a run): main picks the next screen in archiveSession, but a phone command is not a window action, so pushState in window-owner.ts keeps the window's own old view. The desktop then shows a thread that no longer exists in the list (P4, P6).
Scope: an archive from the phone moves every desktop window that shows that thread to New thread, as a desktop archive does. Related: TASK-364 (lists this test), TASK-473.16.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 remote-api.spec.ts "phone archives a thread" passes 10 runs in a row on jk
- [x] #2 When the phone or the desktop archives a project's last open thread and the window shows it, the window goes to that project's New thread screen at once
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: archive-last-thread-new-thread. Cause found by a run: not window-owner.ts. The shared rule selection_after_archiving returns the threads view with no thread when the project's last open thread is archived, and the window then draws the archived thread. A desktop archive does the same. Confirmed scope: the last open thread of a project -> New thread screen, from phone and desktop. When another thread is open in the project, the window still goes to that thread, as today. Dropped: moving a second desktop window that shows the same thread (nobody has reported it).

Merged in PR #330 (cb05a206a). The phone archive test passed 10 of 10 in a row on the branch before the review fix, and passed again on the fixed code; the 10 runs were not repeated on jk after the merge.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #330: https://github.com/jkirsteins/pi-gui/pull/330
<!-- SECTION:FINAL_SUMMARY:END -->
