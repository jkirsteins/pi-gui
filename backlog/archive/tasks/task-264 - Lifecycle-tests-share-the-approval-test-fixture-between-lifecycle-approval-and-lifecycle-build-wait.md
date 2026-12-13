---
id: TASK-264
title: >-
  Lifecycle tests: share the approval test fixture between lifecycle-approval
  and lifecycle-build-wait
status: To Do
assignee: []
created_date: '2026-12-09T10:28:20Z'
updated_date: '2026-12-13T17:34:44Z'
labels:
  - lifecycle
  - testing
dependencies:
  - TASK-219
priority: low
type: chore
ordinal: 273000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #59 (TASK-219, epic workflow). plugins/lifecycle/test/lifecycle-build-wait.test.ts repeats the git worktree setup, mock OpenSpec and fake extension host that lifecycle-approval.test.ts already has. Put the related tests together or share the fixture, so the build-hold test only adds its own assertions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The build-wait and approval tests use one shared fixture for worktree setup, mock OpenSpec and the fake extension host
- [ ] #2 The lifecycle test suite still passes
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09: probably obsolete. lifecycle-build-wait.test.ts was deleted from PR #59 when the user cut order-only edges (now TASK-266). If TASK-266 brings the build hold back, apply this note there.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:34:44Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
