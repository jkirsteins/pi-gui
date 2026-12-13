---
id: TASK-166
title: >-
  Lifecycle input hook: tidy firstUserText placement and treat unreadable first
  message as plain
status: To Do
assignee: []
created_date: '2026-12-06T22:04:23Z'
updated_date: '2026-12-13T17:30:58Z'
labels:
  - lifecycle
  - review-note
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/test/lifecycle-role-recovery.test.ts
priority: low
type: chore
ordinal: 164000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #35 (change worker-role-and-archive-at-done). Two small points in plugins/lifecycle/extensions/lifecycle.ts:
1. lifecycle.ts:699-700: the new firstUserText helper sits between standaloneLifecycle and that function's existing doc comment, so the comment no longer sits on the function it describes. Move the helper.
2. lifecycle.ts:712-714: when the first saved user message's content is neither a string nor an array, the helper falls back to event.text, so a later brief could assign a worker role. The design says a thread whose first message has no header leads; returning "" in that case would match it. Theoretical only: pi always saves string or array content.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 standaloneLifecycle's doc comment sits directly above standaloneLifecycle
- [ ] #2 A first saved user message with unreadable content makes the thread the lead, and a test covers it
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:58Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
