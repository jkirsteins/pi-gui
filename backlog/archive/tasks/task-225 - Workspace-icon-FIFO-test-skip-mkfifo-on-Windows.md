---
id: TASK-225
title: 'Workspace icon FIFO test: skip mkfifo on Windows'
status: To Do
assignee: []
created_date: '2026-12-07T13:57:49Z'
updated_date: '2026-12-13T17:33:47Z'
labels:
  - desktop
  - tests
  - windows
dependencies: []
references:
  - apps/desktop/tests/unit/workspace-icon-scan.spec.ts
priority: low
type: chore
ordinal: 233000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #45. The unit test "a FIFO named like an icon or index.html does not block the scan" in apps/desktop/tests/unit/workspace-icon-scan.spec.ts calls the POSIX mkfifo command unconditionally, so it fails on Windows. Skip it on win32 or create the special file in a platform-appropriate way.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The FIFO test is skipped or adapted on Windows and still runs on macOS and Linux
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:47Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
