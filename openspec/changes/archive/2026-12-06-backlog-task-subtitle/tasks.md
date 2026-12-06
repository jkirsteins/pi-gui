# Tasks

## 1. Plugin: record the backlog task and name threads

- [x] 1.1 Write `plugins/lifecycle/test/backlog-task.test.ts` first, with the seven tests named in `specs/backlog-task-link/spec.md` (all except the prompts test). They drive `extensions/lifecycle.ts` through a stub `ExtensionAPI` in a temporary git repository with a linked worktree and `openspec/config.yaml`. Verify they fail on the current code.
- [x] 1.2 Add `backlogTask` to `TaskState` and `readState` in `plugins/lifecycle/src/state.ts`, add the `backlogTask` argument to `sessionName` in `src/roles.ts`, and wire `backlog_task` into `set_stage`, `nameLead` and worker naming in `extensions/lifecycle.ts`. Verify every `backlog-task.test.ts` scenario command passes and `pnpm --filter pi-lifecycle test` passes.
- [x] 1.3 Add the test "the lead is told to record the backlog task id with set_stage" to `plugins/lifecycle/test/prompts.test.ts`, then update the Discuss section of `prompts/lead.md` and the text of `prompts/backlog.md`. Verify with the scenario command.

## 2. Sidebar: show the ID as a subtitle

- [x] 2.1 Add the test "backlog task ids are split out of lead, worker and plain titles" to `apps/desktop/tests/unit/stage-title.spec.ts`, then extend `splitStageTitle` in `apps/desktop/src/features/threads/stage-title.ts`. Verify with the scenario command and confirm the existing stage-title tests still pass.
- [x] 2.2 Add the test "backlog task subtitle uses only defined theme variables" to `apps/desktop/tests/unit/sidebar-stage-badge.spec.ts`, then render `.session-row__backlog-task` under the title in `apps/desktop/src/features/threads/sidebar.tsx`, style it in `apps/desktop/src/styles/sidebar.css`, and set the raw-title tooltip. Verify with the scenario command.
- [x] 2.3 Add the script `test:core:sidebar-backlog-task` to `apps/desktop/package.json`, modelled on `test:core:sidebar-stage-badge`. Write `apps/desktop/tests/core/sidebar-backlog-task.spec.ts` with the tests "backlog task id is shown under the title" and "a row without a backlog task id has no subtitle", seeding sessions the way `tests/core/sidebar-stage-badge.spec.ts` does. Verify both scenario commands pass.

## 3. Checks

- [x] 3.1 Run `pnpm check`, the `sidebar-stage-badge` core tests, and the sidebar hierarchy badge tests in `apps/desktop/tests/core/sidebar-hierarchy.spec.ts`, and confirm they pass. Resolved: the sidebar-stage-badge (5) and sidebar-hierarchy (16) core tests pass. Every `pnpm check` step passes except `format:check` and `test:guards`, which fail on base `jk` in files this change does not touch.
