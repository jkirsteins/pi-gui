---
id: TASK-138
title: >-
  Child completion notice test: pin the 10 s bound from the end of the child's
  run
status: To Do
assignee: []
created_date: '2026-12-06T19:30:30Z'
labels:
  - tests
  - desktop
dependencies: []
priority: low
type: chore
ordinal: 138000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #21. The scenario "An idle parent is told and starts a run" says the notice appears within 10 seconds of the child's run ending. The test (apps/desktop/tests/core/child-completion-notice.spec.ts ~line 192) polls up to 15 s counted from releasing the child's reply, so it does not pin the 10 s bound.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The idle-parent test fails if the notice arrives more than 10 s after the child's run ends
<!-- AC:END -->
