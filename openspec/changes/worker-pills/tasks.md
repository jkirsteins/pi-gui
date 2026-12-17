## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, attributes, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.
- [x] 0.4 Add the script `"test:core:task-pills": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/task-pills.spec.ts"` to `apps/desktop/package.json`, next to `test:core:task-summary`.

## 1. Contract and main (Decisions 1 to 3)

- [x] 1.1 Create `apps/desktop/contracts/task-threads.ts` with the exports and rules of Decision 2.
- [x] 1.2 Add `role?: WorkerRole` to `ChildThreadLink` and the `roleOf` argument to `childThreadLinksOf` in `apps/desktop/contracts/desktop-state.ts`. Create `apps/desktop/electron/orchestration/worker-role.ts` with `workerRoleOfBrief`, and pass it from `orchestrationChildrenState` in `apps/desktop/electron/application/app-store.ts`. Update any other caller of `childThreadLinksOf` to pass a role function.

## 2. Sidebar (Decision 4)

- [x] 2.1 In `apps/desktop/tests/unit/thread-groups.spec.ts`, write `a task lead rolls up its hidden workers` from its scenario in `specs/sidebar-child-activity/spec.md`. See it fail.
- [x] 2.2 Implement Decision 4 in `apps/desktop/contracts/thread-groups.ts`. Run the unit scenario's `Verified by` command and the whole `apps/desktop/tests/unit/thread-groups.spec.ts`.
- [x] 2.3 Implement Decision 4's sidebar parts in `apps/desktop/src/features/threads/sidebar.tsx`: no expand control or nested rows for task members, and the lead's row active while a member is selected.

## 3. Pills and the read-only box (Decisions 5 and 6)

- [x] 3.1 Create `apps/desktop/tests/core/task-pills.spec.ts` on the rig of `apps/desktop/tests/core/task-summary.spec.ts` (`startStopWorkRig`, `startThreadFromSurface` with `environment: "worktree"`, `createChild`, `childOf`). Have the scripted reply answer by the request's first user message, so each thread's reply text is known. Write the tests of every scenario in `specs/task-thread-pills/spec.md` and of "Only the lead's row shows" in `specs/sidebar-thread-hierarchy/spec.md`. For the running worker, have the implementer's reply call bash with `blockingCommand` from `apps/desktop/tests/helpers/stop-work-rig.ts`. Archive with `window.piApp.archiveSession`, pin with `window.piApp.setSessionPinned` and switch grouping with `window.piApp.setThreadGrouping`. For "a plain thread and its child", open the second (OpenSpec) project with the rig's `extraWorkspaces`. See the tests fail.
- [x] 3.2 Create `apps/desktop/src/features/conversation/task-pills.tsx` and draw it from `ComposerPanel` as in Decision 5. Pass `taskThreadsOf(...)`, the indicators and the select action from `apps/desktop/src/app/App.tsx`.
- [x] 3.3 Draw the read-only box in `apps/desktop/src/features/conversation/composer-panel.tsx` as in Decision 6.
- [x] 3.4 Add the pill, spinner and read-only box styles to `apps/desktop/src/styles/main.css`.
- [x] 3.5 Run the `Verified by` command of each scenario in `specs/task-thread-pills/spec.md` and `specs/sidebar-thread-hierarchy/spec.md`. Look at the pill row and the read-only box in a screenshot from the test run, in light and dark mode.

## 4. Task summary (modified scenario)

- [x] 4.1 In `apps/desktop/tests/core/task-summary.spec.ts`, change "a worker shows its lead's task facts": drop the "Expand children of" click, and select the worker by focusing its "Implementer" tab and pressing Enter, as its scenario says. Run both `Verified by` commands of `specs/task-summary/spec.md`.

## 5. Finish

- [x] 5.1 Run `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy`, `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity` and the baseline checks in `docs/ci-baseline.md`. Fix what this change broke.
- [x] 5.2 Review the diff for unused code and duplicate paths. Commit and push.

## 6. Design revision of 2026-12-17: vendor marks, muted rolled-up spinner, workflow subtask lead

- [ ] 6.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase.
- [ ] 6.2 Vendor marks on pills (Decision 8). In `apps/desktop/tests/core/task-pills.spec.ts`, write `pills show each thread's vendor mark` from its scenario in `specs/task-thread-pills/spec.md`, and extend `a running worker's pill shows the spinner` with its new colour check. See them fail. Move `ModelMarkGlyph` and add `ModelMarkBadge` in `apps/desktop/src/features/threads/model-mark-glyph.tsx`, use it in `sidebar.tsx` and `task-pills.tsx`, and pass the marks from `apps/desktop/src/app/use-task-threads.ts`. Run both `Verified by` commands and `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark`. Commit and push.
- [ ] 6.3 Muted rolled-up spinner (Decision 9). In `apps/desktop/tests/unit/thread-groups.spec.ts`, write `the running source is own or rolled up`. In `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, write `a rolled-up spinner is muted` (reuse the theme-preset loop of `worker titles are fainter but legible` in `sidebar-hierarchy.spec.ts`), and change `lead and worker spinners look the same` to compare width, height, border-top-width and animation-name. See the new tests fail. Add `runningSource`, the row attribute, the class, `--status-running-muted` and the CSS rule. Run every `Verified by` command in `specs/sidebar-child-activity/spec.md`. Commit and push.
- [ ] 6.4 Workflow subtask lead (Decision 1). In `apps/desktop/tests/unit/thread-groups.spec.ts`, write `a workflow's subtask lead nests under the workflow and has its own pills` from its scenario in `specs/sidebar-thread-hierarchy/spec.md`. Fix the code if it fails. Commit and push.
- [ ] 6.5 Run the `Verified by` commands of every scenario in this change, `pnpm --filter @pi-gui/desktop run test:core:sidebar-hierarchy` and the baseline checks in `docs/ci-baseline.md`. Look at the muted spinner and the pill marks in a screenshot in light and dark mode. Commit and push.
