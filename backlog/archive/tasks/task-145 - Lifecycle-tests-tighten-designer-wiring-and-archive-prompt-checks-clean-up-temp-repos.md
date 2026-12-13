---
id: TASK-145
title: >-
  Lifecycle tests: tighten designer wiring and archive prompt checks, clean up
  temp repos
status: To Do
assignee: []
created_date: '2026-12-06T19:57:29Z'
updated_date: '2026-12-13T17:30:04Z'
labels:
  - lifecycle
  - tests
dependencies: []
priority: low
type: chore
ordinal: 145000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #26 (change designer-role-readonly-lead).

1. plugins/lifecycle/test/role-guard.test.ts "a designer thread may edit the spec and is refused elsewhere in the worktree" cannot tell a designer thread from an unassigned one. The plain stage refusal also contains "openspec/", and in design every role is refused `src/`. The reviewer confirmed it: passing `undefined` as the role for designers in extensions/lifecycle.ts leaves the test passing. To tighten it, assert the reason mentions the designer, or that a `backlog/` edit is blocked for the designer thread.
2. plugins/lifecycle/test/prompts.test.ts archive test (around line 86) does not check "as the last commit", which the scenario's THEN names.
3. role-guard.test.ts creates two temp git repos per test and never removes them. Clean them up after each test.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The designer harness test fails when the designer role is not passed to the guard in the tool_call handler
- [ ] #2 The archive prompt test fails if 'last commit' is removed from lead.md
- [ ] #3 role-guard.test.ts leaves no temp directories behind
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:04Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
