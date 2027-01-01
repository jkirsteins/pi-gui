---
id: TASK-560
title: >-
  Archiving a worktree's owner thread hides another open thread of that worktree
  when the project was removed
status: To Do
assignee: []
created_date: '2026-12-30T19:22:49Z'
labels:
  - desktop
  - worktrees
  - bug
dependencies: []
priority: medium
type: bug
ordinal: 787000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.39 designer (epic TASK-473) in a test run of the app; the cause in the code was not traced. Steps: remove a project from pi-gui (its worktree stays listed); the worktree has two open threads, its owner and one more; archive the owner. The worktree folder is deleted as agreed, but the other open thread also leaves the list, although the user did not archive it. When the project is still in pi-gui, the spec says a thread in a removed worktree can still be opened to read. The conversation file should stay on disk; not checked whether adding the project again brings the thread back. Rare.
Scope: decide and implement what the list shows for such a thread (for example keep it listed and readable as for a project that is still in pi-gui), with a test of the steps above.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After the steps above, the other open thread stays findable in the list and can be opened to read
- [ ] #2 A test of these steps fails before the fix
<!-- AC:END -->
