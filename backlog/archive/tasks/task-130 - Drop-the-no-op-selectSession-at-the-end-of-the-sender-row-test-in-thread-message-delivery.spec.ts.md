---
id: TASK-130
title: >-
  Drop the no-op selectSession at the end of the sender-row test in
  thread-message-delivery.spec.ts
status: To Do
assignee: []
created_date: '2026-12-06T18:58:16Z'
updated_date: '2026-12-13T17:29:02Z'
labels:
  - tests
dependencies: []
priority: low
type: chore
ordinal: 130000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #22. apps/desktop/tests/core/thread-message-delivery.spec.ts:251: the trailing `await selectSession(window, "Sibling thread")` in the test "sender row stops running while the recipient still runs" asserts nothing and can be dropped.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The trailing selectSession call is removed and the test still passes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:02Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
