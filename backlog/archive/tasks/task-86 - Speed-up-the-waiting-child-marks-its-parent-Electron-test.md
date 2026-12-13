---
id: TASK-86
title: Speed up the "waiting child marks its parent" Electron test
status: To Do
assignee: []
created_date: '2026-12-06T14:36:24Z'
updated_date: '2026-12-13T17:27:46Z'
labels:
  - tests
  - review-note
dependencies: []
priority: low
type: chore
ordinal: 85000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #11 (OpenSpec change parent-thread-child-activity). In apps/desktop/tests/core/sidebar-child-activity.spec.ts around line 198, selectSession on the collapsed child always fails first. Its .catch() fallback only expands the parent after the full assertion timeout, so the test takes about 32s. Click "Expand children of Lead task" directly before selectSession instead. That gives the same proof without the wait or the retry-shaped code.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test "a waiting child marks its parent as waiting" expands the parent explicitly instead of relying on a caught timeout
- [ ] #2 pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity passes and that test finishes well under 32s
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:27:46Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
