---
id: TASK-469
title: >-
  start-thread e2e misreport check: also observe the caller's tool result in the
  origin-header test
status: To Do
assignee: []
created_date: '2026-12-23T23:19:08Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 622000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #235 (OpenSpec change fix-start-thread-delivery-race, start_thread delivery race fix).

The repeated Electron check for scenario "Four whole-file runs of the real app report every start_thread start as started" greps the Playwright runner output for "its prompt was not delivered". The origin-header test at apps/desktop/tests/core/start-thread-tool.spec.ts:230 checks the child prompt and UI but does not assert or print the caller's start_thread tool result, so a delivery misreport confined to that test would not show up in the grep. Found by inspection, not reproduced.

Fix: make that test assert the caller's tool result reports the thread as started (or otherwise surface it), so the whole-file check covers every start_thread call in the file.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The origin-header start_thread test fails when the caller's tool result reports the prompt as not delivered
<!-- AC:END -->
