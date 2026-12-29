---
id: TASK-459
title: >-
  Narrow isLifecycleNote in the epic-workflow test to the exact note shapes the
  app sends
status: To Do
assignee: []
created_date: '2026-12-23T09:47:54Z'
labels:
  - desktop
  - testing
dependencies: []
priority: low
type: task
ordinal: 607000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In apps/desktop/tests/core/epic-workflow.spec.ts, the scripted model skips lifecycle notes with an `isLifecycleNote` helper (added in PR #223, task 'Fix pre-existing core e2e failures'). It matches the prefixes 'Lifecycle:', '# Task state' and /^The \w+( role)? runs on /. A review probe showed ordinary user text can match too: 'The team runs on Postgres. Run TASK-1 as a workflow' and '# Task state for TASK-1 ...' are skipped, and the model then answers an older message. The current scripted requests do not collide, and the app does not use this filter, so nothing breaks today. Narrow the match to the exact note shapes the app emits (for example the full '# Task state' header line and the exact fallback-note sentence), so a future free-form prompt in the fixture is not silently skipped.

Raised as a review NOTE on PR #223.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 isLifecycleNote does not match 'The team runs on Postgres. Run TASK-1 as a workflow' or '# Task state for TASK-1', and still matches every note the app sends; the epic-workflow core tests still pass
<!-- AC:END -->
