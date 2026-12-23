---
id: TASK-429
title: >-
  Archiving an epic workflow thread stops the whole workflow, not just new
  subtask starts
status: To Do
assignee: []
created_date: '2026-12-16T16:53:37Z'
labels:
  - epic-workflow
  - threads
dependencies: []
priority: high
type: bug
ordinal: 534000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On 2026-12-16 the user archived "Implement epic TASK-360", the workflow thread of the TASK-360 epic. They expected the workflow to stop, but it kept running. Archiving only holds the workflow: it starts no new subtask leads. Everything else carries on. The running leads (for example TASK-360.9, which was in review) kept starting workers and moving through stages. The workflow tick kept refreshing their results, and the app could still relay their questions and merge their PRs. So the archive looked like it worked, but autonomous work went on with no visible owner. The user could not see or steer it, because the thread that shows the board and answers lead questions was hidden.

Decide and make consistent what archiving a workflow thread means. For example: archiving pauses the workflow and its running leads, or it asks the user what to do with the running leads first. Restoring it resumes the workflow.

Related tasks: TASK-128 (archiving a thread family stops or refuses threads that are still running), TASK-219 (epic workflow), TASK-260 (auto-merge of subtask PRs).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After the user archives a workflow thread, no subtask lead starts, no relayed question is sent and no subtask PR is merged by the workflow
- [ ] #2 Leads that were running when the workflow thread was archived are paused, or the user chose on a card what happens to them before the archive takes effect
- [ ] #3 The user can see that the workflow is stopped because its thread is archived
- [ ] #4 Restoring the workflow thread resumes the workflow from where it stopped, without starting a second lead for any subtask
- [ ] #5 An automated test covers archive with a running lead, and restore
<!-- AC:END -->
