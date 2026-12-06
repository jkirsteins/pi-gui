---
id: TASK-100
title: >-
  Spike: can pnpm's global virtual store replace node-linker=hoisted in this
  repo?
status: To Do
assignee: []
created_date: '2026-12-06T15:22:38Z'
updated_date: '2026-12-06T15:42:23Z'
labels:
  - fork
  - worktrees
  - tests
dependencies: []
references:
  - .npmrc
  - pnpm-workspace.yaml
  - apps/desktop/package.json
priority: low
type: spike
ordinal: 100000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the generic fix (TASK-94, and TASK-95 for this repo) brings a new worktree's dependencies up to date, but every worktree still gets its own full node_modules. In this repo that is 1.3 GB and 7.7s per worktree with a warm store (measured 2026-12-06), because .npmrc sets node-linker=hoisted. That setting came in with commit cf9b5b66 on 2026-03-31, "build: switch to pnpm hoisted node-linker for electron-builder compat".

pnpm 10 added a global virtual store (the enableGlobalVirtualStore setting, recalled from memory, check the docs). Each project's node_modules then becomes links into one shared store, so a new worktree's install is close to instant and uses almost no disk. It is not compatible with the hoisted linker. This spike finds out whether the electron-builder reason still holds and what switching would cost. It only matters for this repo's speed and is independent of the generic tasks.

Output is a written recommendation, not a merged switch. If the answer is yes, the switch becomes its own task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The task notes record what electron-builder compatibility problem cf9b5b66 fixed, with evidence (the commit, linked issues, or a reproduction)
- [ ] #2 The task notes record install time and real disk use (APFS-aware, e.g. df before and after) for a new worktree under hoisted and under the global virtual store, each with a warm store
- [ ] #3 With the global virtual store, pnpm check, the desktop core e2e suite and the macOS package build are each run, and each result is recorded as pass or fail with the error for failures
- [ ] #4 The task ends with a recommendation (switch, do not switch, or switch with named workarounds) and, if switching, a follow-up task is created
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: archived at the user's choice. Measured install cost is about 11s per worktree with a warm store, so the possible gain from switching linkers is small next to the risk to electron-builder packaging. Restore this task if per-worktree install time or disk use becomes a real problem.
<!-- SECTION:NOTES:END -->
