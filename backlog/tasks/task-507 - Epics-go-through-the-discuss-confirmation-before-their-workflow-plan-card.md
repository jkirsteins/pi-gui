---
id: TASK-507
title: Epics go through the discuss confirmation before their workflow plan card
status: Done
assignee: []
created_date: '2026-12-27T05:58:36Z'
updated_date: '2026-12-27T06:56:17Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 713000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
What: a thread can file an epic and call propose_epic_plan straight from discuss. The plan card "Run TASK-X as a workflow?" has no link to the lifecycle stage and needs no confirmed understanding or task name. So the epic never goes through discuss (problem, scope cuts, "Does this capture what you want?").

Seen in: the thread "Session Boundary Error Resume" (worktree what-isthis-sessio-dda765). It began as a session boundary error question, pivoted to filing epic TASK-470 (retire the Claude bridge) and now runs that workflow. Its title is still "[Discuss] Session Boundary Error Resume" and its Intent tab shows the first message as "Not confirmed yet.".

Decisions (user): an epic must pass the normal discuss confirmation before its plan card; the plan card is refused without it. The confirmed understanding becomes the Intent tab and the task name becomes the title, without the [Discuss] tag. An already running workflow thread with no confirmed understanding can still confirm one.

Related tasks: TASK-244.4 (Intent tab), TASK-305.12 (discuss understanding card), TASK-503 (epic lead cards title prefix test).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 propose_epic_plan is refused in a lifecycle thread with no confirmed understanding
- [ ] #2 After the understanding is confirmed, the workflow thread's title is its task name with no [Discuss] tag, and its Intent tab shows the confirmed understanding
- [ ] #3 A running workflow thread with no confirmed understanding can confirm one and then shows the new title and intent
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: epic-discuss-confirmation
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #278 (merge commit aa98bef into jk), change epic-discuss-confirmation. The lifecycle plugin blocks propose_epic_plan until the task has a confirmed understanding. set_stage with stage "discuss" while in discuss shows the "Does this capture what you want?" card and stores the understanding without leaving discuss. Workflow threads are named "<backlog task>: <task name>" without a stage tag (also right after an approved plan card), and the Intent tab shows the understanding. lead.md tells the lead to confirm an epic before filing and running it. Existing workflow threads (like TASK-470's) can confirm once.
<!-- SECTION:FINAL_SUMMARY:END -->
