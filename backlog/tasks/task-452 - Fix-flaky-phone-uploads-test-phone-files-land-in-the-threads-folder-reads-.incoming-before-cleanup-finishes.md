---
id: TASK-452
title: >-
  Fix flaky phone-uploads test: 'phone files land in the thread's folder' reads
  .incoming before cleanup finishes
status: To Do
assignee: []
created_date: '2026-12-22T06:13:14Z'
labels:
  - phone
  - tests
dependencies: []
priority: low
type: bug
ordinal: 599000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The existing test `phone files land in the thread's folder...` in apps/desktop/tests/unit/phone-uploads.spec.ts fails about 1 run in 12. It reads the `.incoming` upload folder right after `start()` returns, but the file removal there is fire-and-forget and may not have finished. The test should wait for the observable cleanup (bounded poll, as other tests in that file do) instead of reading at once. Per apps/desktop/tests/AGENTS.md, tests must not race product calls against wall-clock timing.

Found by the implementer during review fix round 2 of PR #214 (change phone-new-thread-attachments-models: phone New thread attachments, model and thinking). Not caused by that change.

Related tasks: TASK-360.34 (phone composer attachments, where the test came from).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test waits for the .incoming cleanup instead of reading right after start(), and passes in 50 repeated runs
<!-- AC:END -->
