---
id: TASK-445
title: >-
  same-project thread list test should exclude fixture threads by session ID,
  not title
status: To Do
assignee: []
created_date: '2026-12-18T11:34:52Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 590000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #198 (TASK-29). apps/desktop/tests/core/same-project-thread-messages.spec.ts:329 filters every thread titled 'New thread' out of an exact list assertion, to ignore the owner session that the createWorktreeThread helper leaves in each worktree. Excluding the fixture owner's session ID instead keeps the assertion strict for unrelated threads that legitimately have the default title.

Related tasks: TASK-29
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test excludes only the fixture owner sessions by ID and still passes
<!-- AC:END -->
