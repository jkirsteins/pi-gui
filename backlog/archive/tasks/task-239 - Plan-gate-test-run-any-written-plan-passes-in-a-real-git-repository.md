---
id: TASK-239
title: 'Plan gate test: run "any written plan passes" in a real git repository'
status: To Do
assignee: []
created_date: '2026-12-07T22:53:11Z'
updated_date: '2026-12-13T17:34:31Z'
labels:
  - lifecycle
  - plugin
  - tests
dependencies: []
priority: low
type: chore
ordinal: 246000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: scenario 14 of the plan-tasks change (PR #54) says a written plan passes the plan gate even when the worktree has an untracked OpenSpec draft. The test in plugins/lifecycle/test/gates.test.ts ("any written plan passes the plan gate") creates the draft in a plain temp folder, not a git repository, so "untracked" has no meaning there. The PR #54 reviewer showed that a gate wrongly blocking untracked drafts still passes the test, and fails once the fixture runs `git init`. The user chose to ship PR #54 without this fix.

Fix: add `git init` to the test's fixture setup. No production change.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test fixture is a git repository, so the draft is really untracked
- [ ] #2 A gate that blocks untracked OpenSpec drafts makes the test fail
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:34:31Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
