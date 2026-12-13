---
id: TASK-332
title: Epic handoff from inside an existing epic subtask is recorded as failed
status: To Do
assignee: []
created_date: '2026-12-11T16:23:29Z'
updated_date: '2026-12-13T17:37:08Z'
labels:
  - lifecycle
  - epic-workflow
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/93
  - apps/desktop/electron/workflows/workflow-scheduler.ts
priority: low
type: bug
ordinal: 362000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #93 (TASK-172, change designer-defaults-to-mvp-scope), a NOTE finding.

PR #93 lets a lead split an oversized change into an epic: it files a backlog parent with subtasks, runs it with propose_epic_plan, and ends its own task with outcome "completed". If that lead is itself a subtask of a running epic workflow, its original workflow records it as failed: `apps/desktop/electron/workflows/workflow-scheduler.ts:19` classifies a subtask that ended as `completed` (no merge) as `failed`. Subtasks waiting on it then do not start. The reviewer confirmed this with a scratch probe (/tmp/pi-pr93-review.kVHkc7/epic-handoff.mjs).

Nested epics are not specified anywhere today.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A subtask lead that hands its work off to a new epic does not leave its original workflow's dependent subtasks blocked
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:08Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
