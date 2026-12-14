---
id: TASK-369
title: 'Lean startup test: isolate the hydration path in the thread-selection scenario'
status: To Do
assignee: []
created_date: '2026-12-14T11:07:12Z'
labels:
  - tests
  - startup
dependencies: []
priority: low
type: chore
ordinal: 449000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #131 (OpenSpec change lean-startup-loading).

The scenario 'selecting a thread in another workspace loads its runtime' (apps/desktop/tests/core/lean-startup.spec.ts) still passed when the reviewer disabled the direct runtime load in session hydration. An instrumented rerun showed refreshStateNow loaded workspace D instead. The observable behaviour is still checked, but the test does not isolate the hydration path, as tasks.md claims it does.

Goal: make the test fail when hydration alone does not load the thread's workspace runtime, e.g. by holding or counting refreshes, or reword tasks.md if the refresh path is the intended one.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The thread-selection scenario fails when the hydration path no longer loads the selected thread's workspace runtime
<!-- AC:END -->
