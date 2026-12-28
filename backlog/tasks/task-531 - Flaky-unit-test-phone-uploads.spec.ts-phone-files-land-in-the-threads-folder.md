---
id: TASK-531
title: >-
  Flaky unit test: phone-uploads.spec.ts 'phone files land in the thread's
  folder'
status: To Do
assignee: []
created_date: '2026-12-28T21:05:26Z'
labels:
  - test
  - flaky
  - phone
dependencies: []
priority: medium
ordinal: 747000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: `apps/desktop/tests/unit/phone-uploads.spec.ts` line 162 ("phone files land in the thread's folder...") fails about once in 10 to 30 runs. It checks that a temporary folder is empty right after an upload call, apparently before cleanup has finished. Flaky tests slow CI for every change.

Found by the implementer of TASK-526 (Freeform threads, PR #293). Not related to that change.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test passes in 100 repeated runs (--repeat-each=100)
<!-- AC:END -->
