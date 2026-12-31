---
id: TASK-437.1
title: Helper threads are archived once their report reaches the parent
status: Done
assignee: []
created_date: '2026-12-17T10:18:58Z'
updated_date: '2026-12-27T05:18:44Z'
labels: []
dependencies: []
parent_task_id: TASK-437
type: enhancement
ordinal: 561000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In a lifecycle task, the app archives a helper thread (a child started without a Role: brief) as soon as its final report has reached the thread that started it. The same holds when the helper failed or was stopped: the failure or stop notice reaches the parent first, then the helper is archived. The lead's instructions say a lead that wants more from a finished helper starts a new helper instead of messaging the old one. Child threads outside lifecycle tasks are not affected. Part of epic TASK-437.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A helper that reports back is archived after its report is in the parent's transcript
- [ ] #2 A helper that fails or is stopped is archived after its notice reaches the parent
- [ ] #3 A child thread outside a lifecycle task is not archived automatically
- [ ] #4 The lead instructions say to start a new helper for follow-up work
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered by TASK-437.4 (PR #272, change auto-archive-finished-sub-threads). A helper is archived once its final report, failure or stop notice reaches its parent, and not while a newer report is still on its way. Per user decision this applies in any thread, not only lifecycle tasks, so AC #3 was replaced. The create_child_thread guideline tells threads to start a new helper for follow-up work.
<!-- SECTION:FINAL_SUMMARY:END -->
