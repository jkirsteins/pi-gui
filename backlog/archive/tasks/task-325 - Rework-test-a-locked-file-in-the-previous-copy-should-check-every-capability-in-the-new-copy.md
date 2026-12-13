---
id: TASK-325
title: >-
  Rework test "a locked file in the previous copy" should check every capability
  in the new copy
status: To Do
assignee: []
created_date: '2026-12-11T12:24:09Z'
updated_date: '2026-12-13T17:36:42Z'
labels:
  - lifecycle
  - approval-card
  - tests
dependencies:
  - TASK-297
references:
  - plugins/lifecycle/test/lifecycle-rework.test.ts
priority: low
type: bug
ordinal: 347000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Open BLOCKING review finding from TASK-297 (PR #74, change `rework-approval-delta`). The user accepted the PR with it open and asked for it to be filed.

The scenario "A locked file in the earlier copy does not block approval" (spec design-gate) is checked by `plugins/lifecycle/test/lifecycle-rework.test.ts` test "a locked file in the previous copy does not block the next approval". Around line 307 it reads only the Greeting capability from the new approved copy. The reviewer dropped the Farewell capability from the replacement copy and the named check still passed.

Fix: assert that the new copy under `.pi/task/approved/<change>/specs/` contains both spec files with the new texts, including the one whose earlier folder was locked.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The named check fails when any capability is missing from the new approved copy
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:36:42Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
