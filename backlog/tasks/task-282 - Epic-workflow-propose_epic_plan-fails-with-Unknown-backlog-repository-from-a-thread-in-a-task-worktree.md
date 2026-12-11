---
id: TASK-282
title: >-
  Epic workflow: propose_epic_plan fails with "Unknown backlog repository" from
  a thread in a task worktree
status: Done
assignee: []
created_date: '2026-12-09T19:40:25Z'
updated_date: '2026-12-10T05:04:30Z'
labels:
  - orchestration
  - desktop
dependencies: []
references:
  - apps/desktop/electron/main.ts
  - apps/desktop/electron/platform/backlog/backlog-owner.ts
  - apps/desktop/electron/workflows/workflow-runtime.ts
priority: medium
type: bug
ordinal: 291000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-09 while starting TASK-281 as an epic from a task lead thread in a worktree.

What happens: `propose_epic_plan` replies "The backlog could not be read: Unknown backlog repository" and shows no card.

Cause: the workflows host handler in apps/desktop/electron/main.ts (around line 1159) calls `backlogOwner.getTasks(caller.workspaceId)`. BacklogOwner only knows primary workspaces as repositories (main.ts around line 1378 filters `workspace.kind === "primary"`). A thread in a task worktree has the worktree's workspace id, so `requireRepository` in backlog-owner.ts throws. The epic-workflow e2e tests only use a Local thread in a primary workspace, so they never hit this.

Fix direction: resolve a worktree workspace to its primary workspace before loading the backlog (the backlog tools already pin to the primary checkout). Add a test that calls the tool from a worktree thread.

Workaround: call propose_epic_plan from a Local thread in the project's primary checkout.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 propose_epic_plan called from a thread in a task worktree reads the backlog of the project's primary checkout and shows the plan card
- [x] #2 A test covers the worktree-thread case
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up in OpenSpec change `verify-epic-workflow-runtime-port` (with TASK-270), worktree pi/can-we-fix-task-27-4d0e69. Confirmed cause plus a second break: the workflow saved the caller's worktree as its project, so leads resolved the base from the task branch (or landed in the wrong worktree folder when the base is pinned). Fix: DesktopAppStore.projectWorkspaceIdOf, used by the backlog read and addWorkflow.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed in PR #65 (merged into jk as 731c2343), together with TASK-270. OpenSpec change verify-epic-workflow-runtime-port, now archived.

Two breaks for a thread in a task worktree:
- The backlog read used the worktree's workspace id, which BacklogOwner does not know, so the tool replied "Unknown backlog repository".
- addWorkflow saved the worktree as the workflow's project, so leads took their base from the task branch, or got worktree folders named after the caller's worktree.

Fix: DesktopAppStore.projectWorkspaceIdOf maps a worktree to its primary checkout. Both the loadBacklog host handler (main.ts) and addWorkflow (app-store.ts) use it.

Test: e2e "a task worktree thread runs its project's epic as a workflow" in apps/desktop/tests/core/epic-workflow.spec.ts. The primary checkout holds an uncommitted rename of TASK-1.2. The card must show the primary checkout's title, the worktree's copy must still say "Second", and the TASK-1.2 lead must be rooted at the primary checkout and start from the origin base commit. The test failed on the old code and passes now.
<!-- SECTION:FINAL_SUMMARY:END -->
