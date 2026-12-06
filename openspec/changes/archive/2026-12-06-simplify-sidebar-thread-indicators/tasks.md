# Tasks

## 1. Status roll-up logic

- [x] 1.1 In `apps/desktop/tests/unit/thread-groups.spec.ts`, rename "idle parent shows children-running while a child runs" to "idle parent shows running while a child runs" and update it, "running grandchild rolls up to every ancestor" and "status mark priority with nested threads" to the new expectations; confirm they fail.
- [x] 1.2 Remove `"children-running"` from `ThreadIndicator` and make `threadIndicator` return `"running"` for own or nested runs, per design.md. Verify: the unit tests in 1.1, "archived or pinned children do not roll up" and "a thread with an open question is marked as waiting, ahead of running" pass.

## 2. Single status mark in the row

- [x] 2.1 In `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, replace "parent shows children working while a child runs" and "children working mark differs from the running spinner" with "parent shows the running spinner while a child runs", "lead and worker spinners look the same" and "a collapsed busy parent shows one mark"; keep "a waiting child marks its parent as waiting".
- [x] 2.2 In `apps/desktop/src/features/threads/sidebar.tsx` and `apps/desktop/src/styles/sidebar.css`, remove the children-running branch and styles, `WorkerSummary`, `countRunning` and `.session-row__workers` styles. Verify: `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity` passes and `sh -c '! grep -rn "children-running" apps/desktop/src'` exits 0.
- [x] 2.3 Delete "collapsed parent shows the worker count" and "collapsed parent shows a hidden running worker" from `apps/desktop/tests/core/sidebar-hierarchy.spec.ts`, and remove any other test reference to `.session-row__workers` or `children-running` (`grep -rn` under `apps/desktop/tests`).

## 3. Spacing and hover actions

- [x] 3.1 Add "chevron is spaced from the status slot" and "hover actions are square with a centred icon" to `apps/desktop/tests/core/sidebar-hierarchy.spec.ts`, and "row actions clear the worktree icon" to `apps/desktop/tests/core/worktrees.spec.ts`; confirm they fail.
- [x] 3.2 Add the disclosure gap to the sidebar column variables and fix the action button box and trailing area in `apps/desktop/src/styles/sidebar.css`. Verify: the three tests in 3.1 pass, and the whole `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy` suite still passes (column alignment and indent step).

## 4. Merge-ready signal in the lifecycle plugin

- [x] 4.1 Add "a merge-ready lead is named Ready" to `plugins/lifecycle/test/roles.test.ts` and create `plugins/lifecycle/test/merge-ready.test.ts` with "pull request readiness" and "merge readiness is refreshed only in monitor", and `plugins/lifecycle/test/lifecycle-merge-ready.test.ts` with "a lead turn settling in monitor renames the lead by readiness" (fake `pi` as in `test/usage-warning.test.ts`, temporary worktree as in `test/state.test.ts`, fake `gh` first on `PATH`); confirm they fail.
- [x] 4.2 Add `mergeReady?: boolean` to `TaskState`, the `ready` argument to `sessionName`, and `plugins/lifecycle/src/merge-ready.ts` (`isMergeReady`, `refreshMergeReady`) per design.md; make `nameLead` pass the stored flag; on `agent_settled` for a lead in monitor, call `refreshMergeReady` and rename. Verify: the four task-stages checks pass, and `pnpm --filter pi-lifecycle test` passes.

## 5. Ready in the sidebar

- [x] 5.1 Add "ready tag is split off the title" to `apps/desktop/tests/unit/stage-title.spec.ts`, "ready mark priority" to `apps/desktop/tests/unit/thread-groups.spec.ts`, "ready badge keeps neutral colors" to `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, and "a merge-ready lead shows the ready mark" to `apps/desktop/tests/core/sidebar-child-activity.spec.ts`; confirm they fail.
- [x] 5.2 Add `Ready` to `splitStageTitle`, a neutral `.session-row__stage--ready` badge style, the `"ready"` indicator with the priority in design.md, and a static check icon `.session-row__status--ready` in the status slot. Verify: the four checks in 5.1 pass, and "status mark priority with nested threads" still passes.

## 6. Close out

- [x] 6.1 Run `pnpm --filter @pi-gui/desktop run typecheck` and the lint used in `docs/ci-baseline.md`; both pass.
- [ ] 6.2 Take a screenshot of the sidebar in the running Electron app with a collapsed busy lead, an expanded lead with a running worker, a "[Ready]" lead, and a hovered worktree row, and attach it to the pull request.
