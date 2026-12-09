---
id: TASK-284
title: >-
  Project actions in worktrees: runs nested under a thread, ended with the
  thread or worktree
status: To Do
assignee: []
created_date: '2026-12-09T20:32:10Z'
labels:
  - desktop
  - ux
  - actions
  - runtime
dependencies:
  - TASK-283
references:
  - TASK-283
  - TASK-244.1
  - TASK-250
  - apps/desktop/src/features/threads/thread-groups.ts
  - apps/desktop/src/features/threads/sidebar.tsx
priority: medium
type: feature
ordinal: 293000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why

Split out of TASK-283 by the user on 2026-12-09. TASK-283 ships project actions for the primary checkout only: the Run button in the project header, the run owner (outside every pi runtime process), run records, run rows nested under the project, the main-area run view, stop, the quit prompt, notifications and persistence. Everything about running scripts in a thread's worktree was moved here, to revisit later.

TASK-283 keeps the data model ready for this: each run record stores its checkout folder and an optional owning thread, and the run owner can start a run in any folder. This task adds what uses those fields.

## Scope (moved from TASK-283)

- **Entry point**: worktree runs start from the floating task card (TASK-244.1). They run in the current thread's worktree folder, with the same discovered scripts (package.json root and workspace scripts, Makefile targets) as the primary-checkout menu. A thread in the primary checkout (no worktree) shows the primary checkout's scripts there instead, labelled as such. Coordinate with TASK-244.1, which owns the card itself.
- **Sidebar nesting**: a worktree run row nests under the thread that owns the worktree, the way child threads nest under a lead. Its checkout label is the worktree's branch. A thread row whose nested runs include an active one does not change its own indicator: runs are not agent work.
- **Lifetime**: worktree runs end (same stop path as TASK-283: SIGTERM to the process group, SIGKILL after 5 s) when their owning thread is archived or its worktree is removed.
- **Duplicate guard**: the same script already active in the same worktree shows Stop and Show instead of Run, like the primary-checkout menu. The same script may run in different checkouts at once.
- **Git**: as in TASK-283, pi-gui runs no git command for a run.

## Out of scope

- Port management between parallel dev servers in different worktrees.
- Agent-started runs (TASK-250).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Running a discovered script for a thread's worktree starts it in that worktree's root folder with no git command run, and its run row nests under that thread in the sidebar, labelled with the worktree's branch
- [ ] #2 A thread row's own indicator does not change while one of its nested runs is active
- [ ] #3 Archiving the owning thread, or removing its worktree, stops the thread's active worktree runs (process group SIGTERM, then SIGKILL after 5 s) and they show as stopped
- [ ] #4 A script already active in the same worktree cannot be started again there; Stop and Show are offered instead
<!-- AC:END -->
