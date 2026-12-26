## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, classes, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. The text logic (Decisions 1 and 2)

- [x] 1.1 In `apps/desktop/tests/unit/thread-groups.spec.ts`, write "rolled-up workers name roles in order, then count helpers" and "a workflow row names its running subtasks by backlog id" from their scenarios in `specs/sidebar-child-activity/spec.md`. See them fail.
- [x] 1.2 Add `workerRole` and `workflowTaskId` to `ThreadListEntry`, fill them in `buildThreadSidebarModel`, add them to `sameEntry`, and add `rolledUpWorkers`, all in `apps/desktop/contracts/thread-groups.ts`. Run both `Verified by` commands and the whole `apps/desktop/tests/unit/thread-groups.spec.ts`.

## 2. The sidebar row (Decisions 3 to 5)

- [x] 2.1 In `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, write "a parent names its running workers on its backlog line", "a row with no subtitle line gets the text as its own line", "a pinned parent names its running workers on its project label line" and "a workflow row names its running subtasks on its progress line" from their scenarios, on the rigs of Decision 6. See them fail.
- [x] 2.2 Draw the subtitle line and the workers element in `ThreadSessionRow` in `apps/desktop/src/features/threads/sidebar.tsx` as in Decision 3. Add the styles of Decision 4 to `apps/desktop/src/styles/sidebar.css`.
- [x] 2.3 Run the four `Verified by` commands. Then run `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity`, `pnpm --filter @pi-gui/desktop run test:core:sidebar-backlog-task`, and in `apps/desktop/tests/core/epic-workflow.spec.ts` the test "the sidebar row shows workflow progress and updates live". Look at a screenshot of the parent row from the test run.

## 3. Close

- [x] 3.1 Run the baseline checks in `docs/ci-baseline.md` that cover `apps/desktop`. Review the diff for unused code and duplicate paths.
