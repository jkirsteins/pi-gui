---
id: TASK-97
title: Run a project-declared teardown command before pi-gui removes a worktree
status: To Do
assignee: []
created_date: '2026-12-06T15:22:38Z'
updated_date: '2026-12-06T15:27:59Z'
labels:
  - fork
  - desktop
  - worktrees
dependencies:
  - TASK-94
references:
  - apps/desktop/electron/platform/worktrees/worktree-manager.ts
priority: low
type: feature
ordinal: 99000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: once worktrees run setup commands, some setups start things that outlive the folder: docker compose services, dev databases, background watchers, ports held by a dev server. Deleting the folder (removeWorktree, destroyWorktree, or the startup prune in pruneOrphanedWorktrees, all in worktree-manager.ts) leaves them running. The tools recalled as prior art on 2026-12-06 (Conductor's archive script, Dev Container lifecycle hooks) pair setup with a teardown for this reason.

Related: TASK-29 removes worktrees automatically when a task closes. Teardown has to run in that path too, so the two should agree on when removal happens.

Open question for design: whether pruning at startup (no UI, possibly many worktrees) runs teardown, or skips it and records that it was skipped.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Removing a worktree whose project declares a teardown command runs it with the worktree as working directory before the folder is deleted (test in a temp repo: the command writes a marker outside the worktree)
- [ ] #2 A teardown command that exits non-zero does not stop the removal, and its output is kept in a log that survives the deleted folder (test)
- [ ] #3 Teardown follows the same approval rules as the setup command from TASK-94 (test)
- [ ] #4 A project with no teardown command is removed exactly as before (test)
- [ ] #5 Every removal path in worktree-manager.ts either runs teardown or records why it skipped it (test per path)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: archived as speculative at the user's choice. The core worktree setup is TASK-94, TASK-95 and TASK-98. No setup command in use starts anything that outlives the worktree; restore this task if one does.
<!-- SECTION:NOTES:END -->
