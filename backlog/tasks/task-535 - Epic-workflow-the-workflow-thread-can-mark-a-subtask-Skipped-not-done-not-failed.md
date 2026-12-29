---
id: TASK-535
title: >-
  Epic workflow: the workflow thread can mark a subtask Skipped (not done, not
  failed)
status: Done
assignee: []
created_date: '2026-12-29T04:34:32Z'
updated_date: '2026-12-29T07:50:10Z'
labels: []
dependencies: []
priority: medium
type: enhancement
ordinal: 751000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: the workflow thread (the orchestrator of an epic workflow) has no way to say that a subtask was left out of this run on purpose. The user's words: "we need a way for the workflow orchestrator to say a task was skipped, without it being marked as a failure or done. e.g. we might want to pick this task up later, but not in this run".

Today a subtask is waiting, running, merged ("Done") or failed. update_epic_plan can only count a failed subtask as done (satisfied), which hides that the work never happened, or remove a waiting subtask (drop), which takes it off the board. Example: TASK-423.4, a Haiku gate trial, was closed as deferred, and the only choices were "count it as done" or "leave it failed".

Decisions made with the user in discuss:
- Add a new Skipped state. The subtask stays on the board as "Skipped", with its own icon, and is counted in the board summary and the sidebar progress text. The user preferred this over letting drop remove failed subtasks.
- A skipped subtask counts as settled for dependencies, so the subtasks waiting on it may start. The user preferred this over keeping them blocked or skipping them as a cascade.
- The backlog task of a skipped subtask stays open (To Do) so that a later run can pick it up.

Related tasks: TASK-435.2 (task progress rolls up to the epic workflow panel and the sidebar), TASK-290 (completed subtasks unblock their dependents).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The workflow thread can mark a waiting or failed subtask as Skipped through update_epic_plan, after the user approves
- [ ] #2 A skipped subtask shows as Skipped on the board and in the summary counts, not as Done and not as Failed
- [ ] #3 Subtasks waiting on a skipped subtask can start
- [ ] #4 The skipped subtask's backlog task is left open
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: epic-workflow-skipped-subtasks
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #300: https://github.com/jkirsteins/pi-gui/pull/300
<!-- SECTION:FINAL_SUMMARY:END -->
