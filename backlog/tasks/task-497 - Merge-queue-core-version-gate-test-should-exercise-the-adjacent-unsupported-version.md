---
id: TASK-497
title: >-
  Merge queue core version gate test should exercise the adjacent unsupported
  version
status: To Do
assignee: []
created_date: '2026-12-26T14:23:06Z'
labels:
  - merge-queue
  - remote
  - tests
dependencies: []
priority: low
type: chore
ordinal: 688000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #261 (TASK-143, local merge queue): crates/pi-remote-core/tests/merge_queue.rs:273 exercises protocol version 12 rather than the adjacent unsupported version 13. The merge queue needs version 14, so the boundary below it (13) is not tested by that fixture. Change the fixture to use version 13 for the refusal case.

Related tasks: TASK-143
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The merge queue gate test refuses an online version 13 desktop and accepts version 14
<!-- AC:END -->
