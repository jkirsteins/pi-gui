---
id: TASK-328
title: Backlog tool to change or clear a task's parent
status: In Progress
assignee: []
created_date: '2026-12-11T15:44:53Z'
updated_date: '2026-12-11T15:48:54Z'
labels:
  - backlog
  - lifecycle
  - tools
dependencies: []
priority: medium
type: feature
ordinal: 357000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Backlog.md (1.57.4) can set a task's parent only at creation (`task create --parent`). Neither the MCP `task_edit` nor the CLI `task edit` can change or clear it, and the user will not pursue this upstream. The epic workflow (TASK-219) runs only a parent's subtasks, so moving existing tasks under an epic needed a worker thread hand-editing `parent_task_id` in task files (done for TASK-281 in commit c98718e8; Backlog.md then lists them as subtasks).

Add a pi-gui tool, in the lifecycle plugin next to `backlog_init`, that sets or clears `parent_task_id` on one or more tasks in the primary checkout's backlog and commits the change the way Backlog.md does. Callable by any role, including the lead.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One call can move several tasks under a parent or clear their parent
- [ ] #2 It refuses a missing or archived task or parent, a task as its own parent, and a cycle, and changes nothing then
- [ ] #3 The change is committed in the primary checkout when the backlog auto-commits, touching only the changed task files
- [ ] #4 Backlog.md lists the moved tasks as subtasks of the new parent
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-11: picked up as OpenSpec change backlog-set-parent-tool (thread our-backlog-mcp-se-a8af00).
<!-- SECTION:NOTES:END -->
