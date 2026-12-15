---
id: TASK-397
title: 'Phone access IPC tests: check the registered handlers and window isolation'
status: To Do
assignee: []
created_date: '2026-12-15T16:14:43Z'
labels:
  - remote
  - desktop
  - tests
dependencies: []
priority: low
type: task
ordinal: 480000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #152 (TASK-360.6, change desktop-phone-pairing): the IPC scenario 'phone access calls accept only valid values' (apps/desktop/tests/unit/ipc-request-validation.spec.ts) checks the validator functions directly, not the registered IPC handlers, and not that the pairing payload goes only to the calling window. The code is right at review time; a test should pin it.

Related tasks: TASK-360.6
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test fails if a phone IPC handler skips its validator
- [ ] #2 A test fails if the pairing payload reaches a window other than the caller or the state push
<!-- AC:END -->
