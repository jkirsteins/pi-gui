---
id: TASK-281.33
title: >-
  Epic workflow test: check zero visible design cards before checking retained
  approval progress
status: To Do
assignee: []
created_date: '2026-12-12T22:03:56Z'
updated_date: '2026-12-13T17:39:22Z'
labels:
  - desktop
  - testing
dependencies: []
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 411000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #112 (TASK-204.9, responsive-ui-closer). apps/desktop/tests/core/epic-workflow.spec.ts:564: the held-success approval test checks main's dialog list, but not that the renderer has applied that change. Assert zero visible design cards before looking for the status that should still show. Then the test proves the feedback path after the renderer loses the cards, instead of relying on push timing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The held-success approval test asserts zero rendered design cards before it asserts the Approving status is still visible
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:22Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
