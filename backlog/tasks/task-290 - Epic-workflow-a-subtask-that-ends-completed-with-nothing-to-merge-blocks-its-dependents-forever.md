---
id: TASK-290
title: >-
  Epic workflow: a subtask that ends "completed" with nothing to merge blocks
  its dependents forever
status: Done
assignee: []
created_date: '2026-12-10T05:07:32Z'
updated_date: '2026-12-10T09:32:49Z'
labels:
  - orchestration
  - desktop
dependencies: []
references:
  - apps/desktop/electron/workflows/workflow-scheduler.ts
  - openspec/specs/epic-workflow/spec.md
priority: high
type: bug
ordinal: 299000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-10 running TASK-281 as an epic workflow.

What happened: every TASK-281 subtask waited on TASK-274 (lint fix). Its lead found the fix had already landed on jk (commit b4f7d1e5), marked TASK-274 Done in Backlog.md and ended with set_stage done, outcome "completed". The workflow's result function treats any done-with-outcome as Failed, so TASK-274 shows Failed and its 28 dependents never start. workflows.json at ~/Library/Application Support/pi/workflows.json keeps TASK-274 as status "failed".

Why it is wrong: the lifecycle defines "completed" as "the goal was reached with nothing to merge". For dependents that is the same as merged: the base already has what they need. Only "closed" (dropped, or proof of concept failed) should block dependents.

There is also no way out from the UI: the workflow thread cannot propose a second plan ("This thread already runs a workflow"), and a subtask cannot be retried or marked merged.

Fix direction: count outcome "completed" as merged in the result function (or as merged when the subtask is Done in Backlog.md), and update the epic-workflow spec scenario "A subtask's result comes from its lead's task state". Consider a board action to retry a failed subtask or mark it done.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A subtask whose lead ends at done with outcome completed counts as merged, and its dependents start
- [x] #2 A subtask whose lead ends at done with outcome closed still counts as failed and its dependents do not start
- [x] #3 The epic-workflow spec scenario for subtask results states both cases
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #69 (merge commit 92ea4079), OpenSpec change workflow-lead-handles-unmerged-subtasks (archived). A lead ending "completed" counts as merged, also for records saved "failed" before, so TASK-281 resumes past TASK-274. "closed" and failed starts stay failed and wake the workflow thread once; it asks the user and can use update_epic_plan (satisfied, drop, edges; refuses out-of-date cards). The board shows "Blocked: TASK-X ended without a merge". Workflow messages always go onto the thread's queue, so leads start in parallel. The lifecycle saves the ending reason. Follow-ups: TASK-299, TASK-298.
<!-- SECTION:FINAL_SUMMARY:END -->
