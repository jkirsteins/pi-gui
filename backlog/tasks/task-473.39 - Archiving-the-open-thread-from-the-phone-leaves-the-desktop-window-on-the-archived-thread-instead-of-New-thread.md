---
id: TASK-473.39
title: >-
  Archiving the open thread from the phone leaves the desktop window on the
  archived thread instead of New thread
status: To Do
assignee: []
created_date: '2026-12-30T14:59:38Z'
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
- [ ] #1 remote-api.spec.ts "phone archives a thread" passes 10 runs in a row on jk
- [ ] #2 A window showing a thread that the phone archives moves to New thread at once
<!-- AC:END -->
