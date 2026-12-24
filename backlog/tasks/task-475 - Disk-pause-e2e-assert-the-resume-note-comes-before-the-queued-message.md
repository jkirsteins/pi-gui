---
id: TASK-475
title: 'Disk-pause e2e: assert the resume note comes before the queued message'
status: To Do
assignee: []
created_date: '2026-12-24T16:32:53Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 653000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #241 (OpenSpec change disk-space-pause). apps/desktop/tests/core/disk-space.spec.ts (around line 240) checks that the disk resume note and the queued message each appear at most once, but not that the first resumed request carries the note before the queued message, as the design orders it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The e2e test fails if the queued message is sent before the disk resume note on the first resumed request
<!-- AC:END -->
