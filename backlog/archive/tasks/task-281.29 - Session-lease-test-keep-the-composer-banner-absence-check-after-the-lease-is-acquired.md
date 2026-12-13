---
id: TASK-281.29
title: >-
  Session lease test: keep the composer banner absence check after the lease is
  acquired
status: To Do
assignee: []
created_date: '2026-12-12T21:25:51Z'
updated_date: '2026-12-13T17:38:55Z'
labels:
  - desktop
  - testing
dependencies: []
parent_task_id: TASK-281
priority: low
type: chore
ordinal: 407000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #112 (TASK-204.9, responsive-ui-closer). apps/desktop/tests/core/session-lease.spec.ts:86: the lease recovery check now tests that `window-action-errors` is absent, instead of the composer banner (`composer-error-banner`). That is useful, but it loses the earlier check that the banner is clear once the lease is acquired. Design Decision 5 of responsive-ui-closer keeps banner `toHaveCount(0)` assertions, so assert both.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 session-lease.spec.ts asserts after lease recovery that both composer-error-banner and window-action-errors have count 0
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:38:55Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
