## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Shared rules (Decision 2)

- [x] 1.1 `git mv apps/desktop/electron/workspace/archive-family.ts apps/desktop/contracts/archive-family.ts`. Replace `RefreshStateOptions` with `ArchiveSelection`, move `WorkspaceStateView` (exported as `ArchiveFamilyState`) and `selectionAfterArchiving` into it, add the `archivePending` skip, and add `archiveFamilyOf` and `selectionAfterArchive`, all as in Decision 2.
- [x] 1.2 Make `archiveSession` in `apps/desktop/electron/workspace/app-store-workspace.ts` use `archiveFamilyOf` and `selectionAfterArchive` as in Decision 2. Update every importer named in Decision 2.
- [x] 1.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-family.spec.ts apps/desktop/tests/unit/archive-child-threads.spec.ts` and `pnpm typecheck`.

## 2. The mark and the sidebar model (Decision 1)

- [x] 2.1 Add `archivePending?: true` to `SessionRecord` in `apps/desktop/contracts/desktop-state.ts` with the doc line from Decision 1.
- [x] 2.2 In `buildThreadSidebarModel` (`apps/desktop/contracts/thread-groups.ts`), drop entries whose session has `archivePending`, in the filter that drops thread starts. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts`.

## 3. UI archive and restore (Decisions 3 and 4)

- [x] 3.1 In `apps/desktop/tests/unit/state-patches.spec.ts`, write `the archive patch hides the archived threads and moves the selection like main` from the scenario "The window's archive change follows main's rules" in `specs/action-feedback/spec.md`. Build each fixture from `createEmptyDesktopAppState()` with one project "P". For (b) add a `childThreadLinks` entry from L to W. Call `archiveSessionPatch(state, target)(state)` and check the fields the scenario names. See it fail.
- [x] 3.2 Add `archiveSessionPatch` and `restoreSessionPatch` to `apps/desktop/src/app/actions/state-patches.ts` as in Decisions 3 and 4. Run the 3.1 command until it passes.
- [x] 3.3 Add the `snapshot` parameter to `useThreadActions` and pass `snapshot` from `apps/desktop/src/app/App.tsx`. Add the archive patch, the restore patch and the restore `release()` as in Decisions 3 and 4.
- [x] 3.4 In `apps/desktop/tests/core/responsive-actions.spec.ts`, make these test changes (Decision 8). Write each test from its scenario in `specs/action-feedback/spec.md`. For "no element has a status ... after 400 ms", wait 400 ms with `window.waitForTimeout(400)` and then expect `window.getByRole("status", { name: /^Archiving/ })` (or `/^Restoring/`) to have count 0. Check the active row with `window.locator(".session-row--active")` and the header with `window.locator(".chat-header__title")`. Read `archivedAt` from main with `getDesktopState`.
  - Replace "a slowed archive shows progress on the thread row" with "an archived thread leaves the sidebar at once".
  - Delete "archiving twice while pending calls main once".
  - Split "restore and mark as read show progress on the thread row" into "a restored thread is listed at once" and "mark as read shows progress on the thread row". Keep the mark-as-read steps as they are.
  - Add "a failed restore goes back to archived with the error". Use `hold(harness, desktopIpc.unarchiveSession, "forced restore failure")`, then `release(harness, desktopIpc.unarchiveSession)`. Locate the archived row with `window.locator(".session-list--archived .session-row", { hasText: "Restore me" })` and its alert with the file's `alertUnder`.
  - In "a pending action does not hide the error of another action on the same thread", hold `desktopIpc.renameSession` instead of `desktopIpc.archiveSession`. Rename "Busy thread" to "Busy renamed" from the row's menu ("Rename thread", fill the field, press Enter). Locate the row by its `data-session-id` from then on. Expect the status named `/^Renaming/` where the test expected `/^Archiving/`.
- [x] 3.5 In `apps/desktop/tests/core/visible-action-progress.spec.ts`, delete "a slowed archive shows its progress text on the thread row". Rewrite "two pending actions on a thread row at the narrowest sidebar show one progress text inside the row" from its scenario: hold `desktopIpc.setSessionPinned` and `desktopIpc.renameSession`, click the row's Pin button, then rename the thread from the row's menu, locate the row by its `data-session-id`, and expect the single label "Pinning...".
- [x] 3.6 Run the `Verified by` command of every scenario in `specs/action-feedback/spec.md`, and also `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts apps/desktop/tests/core/visible-action-progress.spec.ts apps/desktop/tests/core/thread-menu.spec.ts apps/desktop/tests/core/archive.spec.ts`.

## 4. Main's pending mark and the event (Decisions 5 and 6)

- [x] 4.1 In `apps/desktop/tests/unit/archive-task-request.spec.ts`, rename the test to `archive and pending requests act only for the thread that sent them` and extend it from its scenario in `specs/task-archive/spec.md`: give the fake bridge an `archiveTaskPending` that records its context, emit `pi-gui:archive-task-pending` the same three ways, and expect one record per event, each for the thread's own context. See it fail.
- [x] 4.2 Add the event, the bridge method and the listener (Decision 6) in `orchestration-runtime.ts`, `runtime-bridges.ts` and `main.ts`. Run the 4.1 command until it passes.
- [x] 4.3 Add the map, `markTaskArchivePending`, `withArchivePending`, the `noteTaskArchiveRequested` change, `noteArchivePendingStatus` and `clearArchivePending` in `apps/desktop/electron/application/app-store.ts`, and the `clearArchivePending` call in `archiveSession`, as in Decision 5. Run `pnpm typecheck`.

- [x] 4.4 In `markTaskArchivePending`, build the family as `[...descendantThreads(state.childThreadLinks ?? [], sessionRef), ...workflowTreeOf(state, sessionRef)]` (archived threads kept), not with `archiveFamilyOf`, as in Decision 5 "The stand-down on Done". Import both from `apps/desktop/contracts/archive-family.ts`.

## 5. The plugin (Decision 7)

- [x] 5.1 In `plugins/lifecycle/test/lifecycle-done-approval.test.ts`, add the test `archive options emit the pending event and keep-open options do not` from its scenario in `specs/task-stages/spec.md`. Use the file's `setUp` helper as the existing tests "a merged pull request without a recorded approval shows the Done card" (for (a) and (b)) and "a merge choice on the merge card approves Done only for its pull request" (for (c) and (d)) do. Filter `emitted` by the channel `pi-gui:archive-task-pending` and check the count, the data `{ sessionId: "s" }` and the recorded phase: call `setPhase("set_stage")` before each `set_stage` call and `setPhase("merge-card")` before answering the merge card. See it fail.
- [x] 5.2 Implement Decision 7 in `plugins/lifecycle/extensions/lifecycle.ts`. Run the `Verified by` command of `specs/task-stages/spec.md`, then `node --test "plugins/lifecycle/test/**/*.test.ts"`.

## 6. Done and archive in the real app (task-archive and sidebar-quick-answers)

- [x] 6.1 In `apps/desktop/tests/core/archive-finished-task.spec.ts`, change the rig's `reply` so the reply after the `set_stage` result awaits a promise that the test resolves (`return held.then(() => ({ text: "Task is done" }))`). Extend "done and archive archives the lead and its workers and shows New thread" from its scenario. Read `archivePending`, `archivedAt` and `status` from `getDesktopState`. While the reply is held, check the lead only: it is marked and not archived; do not check the worker, which the stand-down on Done archives. Check the lead's row with `window.locator(\`.session-row[data-session-id="${lead.sessionId}"]\`)`.
- [x] 6.2 In the same file, add "a stopped run after done and archive lists the task again" from its scenario. Stop the lead with `window.evaluate` calling `piApp.selectSession(lead)` and then `piApp.cancelCurrentRun()`. Poll until the lead's status is not "running" before the checks. Move the shared setup into one helper function in the file so both tests use it.
- [x] 6.3 In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, rename "merge and archive from the sidebar shows progress until the row leaves the list" to "merge and archive from the sidebar removes the row at once" and rewrite it from its scenario: at each checkpoint expect `row` to have count 0, and drop the `expectHeldAnswer`, `recordRowStates` and `expectOneStep` checks. Read `archivePending` from `getDesktopState`. In "a failed archive after merge and archive shows the failure in the row", replace `await expectProgress(groupInRow, "Merging and archiving...")` with `await expect(row).toHaveCount(0)`.
- [x] 6.4 Run every `Verified by` command of `specs/task-archive/spec.md` and `specs/sidebar-quick-answers/spec.md`.

## 7. Finish

- [x] 7.1 Run `pnpm check`. Fix what it reports.
- [x] 7.2 Run every `Verified by` command in this change's specs once more, all in one go, and report each result.
- [x] 7.3 Review the diff for unused code (for example an unused export left in `app-store-workspace.ts`) and remove it.
