---
id: TASK-281.30
title: >-
  Pinned reorder test: prove an unrelated state push does not snap the
  optimistic order back
status: To Do
assignee: []
created_date: '2026-12-12T21:25:51Z'
updated_date: '2026-12-13T17:39:01Z'
labels:
  - desktop
  - testing
dependencies: []
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 408000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #112 (TASK-204.9, responsive-ui-closer). apps/desktop/tests/core/sidebar-ordering.spec.ts:258: the held pinned reorder scenario does a ping round trip, but ping causes no state push. Use an action that does not change the order but does emit state, so the test protects against the optimistic order snapping back on an unrelated push.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The held pinned reorder test triggers a real state push from an unrelated action while the reorder is pending, and asserts the new order stays visible
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:01Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
