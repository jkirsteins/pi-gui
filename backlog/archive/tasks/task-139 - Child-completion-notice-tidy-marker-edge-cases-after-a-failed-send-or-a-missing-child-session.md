---
id: TASK-139
title: >-
  Child completion notice: tidy marker edge cases after a failed send or a
  missing child session
status: To Do
assignee: []
created_date: '2026-12-06T19:30:30Z'
updated_date: '2026-12-13T17:29:36Z'
labels:
  - orchestration
  - lifecycle
dependencies: []
priority: low
type: bug
ordinal: 139000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #21 (child-completion-notice), apps/desktop/electron/orchestration/app-store-orchestration.ts.
1. Lines ~883/893: when a parent's send_message_to_thread to its child fails, the earlier noticeDue marker is restored unconditionally. If the child's run had already started (driver SEND_FAILED after the run began), the parent gets both the tool error and a `failed` notice, and a restored older marker can later produce a notice for an older request.
2. Lines ~1168-1176: at startup a child with a marker whose session is no longer in state passes the not-running filter; ensureSessionReady throws inside sendChildNotice, which logs and keeps the marker, so the same warning repeats on every start and the marker is never settled.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A failed send to a child whose run already started produces either the tool error or a notice, not both, and never a notice for an older request
- [ ] #2 A marker on a child whose session no longer exists is dropped once at startup and does not warn again on the next start
- [ ] #3 Each criterion has a named test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:36Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
