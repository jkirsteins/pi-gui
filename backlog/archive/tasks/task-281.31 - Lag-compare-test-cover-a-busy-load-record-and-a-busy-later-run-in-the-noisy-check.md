---
id: TASK-281.31
title: >-
  Lag compare test: cover a busy load record and a busy later run in the noisy
  check
status: To Do
assignee: []
created_date: '2026-12-12T22:03:13Z'
updated_date: '2026-12-13T17:39:08Z'
labels:
  - desktop
  - performance
dependencies:
  - TASK-248
parent_task_id: TASK-281
priority: low
type: task
ordinal: 409000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #115 (TASK-248, change lag-report-compare), NOTE finding. The noisy scenario in apps/desktop/tests/unit/lag-compare.spec.ts proves all four side labels using busy workload metadata (workload.json loadSample.busy). It does not test a busy `load` record in a recording, or a busy run after the first run of a side. The implementation uses the existing record-or-metadata predicate from lag-report.ts and checks all runs, so it is correct today. The test does not protect that.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The lag-compare unit test marks a side noisy when only a load record in its recording is busy
- [ ] #2 The lag-compare unit test marks a side noisy when only a run after the first is busy
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:08Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
