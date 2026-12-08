# Tasks

All core commands below build first through `test:e2e:runner`. Run `pnpm install` in the worktree before the first check. Unit commands are `pnpm exec playwright test -c apps/desktop/playwright.config.ts <file> -g "<name>"`.

## 1. Slow-main test control

- [x] 1.1 In `apps/desktop/tests/helpers/electron-app.ts`, add `slowMainIpc`, `releaseMainIpc`, `waitForMainIpcCalls`, `readMainIpcCalls` and `clearSlowMainIpc` on the existing `__PI_TEST_IPC_INVOKE_CONTROL__` control (channel list or `"all"`, `delayMs`, `hold`, `failWith`, per-channel counts), keeping `installIpcInvokeControl` and its users working; write `apps/desktop/tests/core/slow-main-hook.spec.ts` with "a delay on every channel slows every call", "a held call answers only after release while other calls answer" and "a failing channel rejects with the given message and runs no work" (these drive `window.piApp` directly because they test the control, not a user flow), and verify they pass
- [x] 1.2 Write `apps/desktop/tests/unit/slow-main-control-isolation.spec.ts` ("app sources contain no trace of the control"), and verify it passes and fails when a file under `apps/desktop/src` mentions `_invokeHandlers` (try it locally, then remove the probe)
- [x] 1.3 Re-run `hydrate-recovery.spec.ts` and `window-controls.spec.ts` (existing users of the control) and verify they still pass

## 2. Main reports which request failed

- [x] 2.1 Add `apps/desktop/electron/application/action-error-scope.ts` (`AsyncLocalStorage` scope, `recordActionError`, `withActionErrorScope`), call `recordActionError` from `withError` and `withSessionError` in `app-store.ts`; write `apps/desktop/tests/unit/action-error-scope.spec.ts` with "an error is reported only on the request that caused it" (through a real `SerializedActionQueue`), "a request that changes nothing reports no failure" and "an error outside any request is not reported on a request", and verify they pass
- [x] 2.2 Add optional `actionError` to `DesktopAppState` in `apps/desktop/contracts/desktop-state.ts` (documented as answer-only), apply `withActionErrorScope` in `run`, `immediate` and the `pickWorkspace` handler of `register-desktop-ipc.ts` outside `runStateAction`, and make `applySnapshotIfNewer` drop the field; verify `pnpm --dir apps/desktop typecheck`, `pnpm check:architecture` and the existing `apps/desktop/tests/unit/desktop-app-state.spec.ts` and `window-action-queue.spec.ts` pass

## 3. Action tracker and optimistic overlays

- [x] 3.1 Add `apps/desktop/src/app/actions/action-tracker.ts` (begin/settle/status/dismiss/subscribe, 150 ms indicator delay with injected timers, Electron prefix stripping); write `apps/desktop/tests/unit/action-tracker.spec.ts` with "an action that settles before the delay never shows its indicator", "an action still pending after the delay shows its indicator until it settles", "a second start of a pending action runs nothing", "a failed action keeps its error until dismissed or run again" and "a rejected request shows only its message", and verify they pass
- [x] 3.2 Add optimistic overlays to the hydration model in `desktop-app-state.ts` (`optimistic-added`, `action-settled` with the revision guard, overlaid snapshot from `useDesktopAppState`, raw `liveSnapshot` for `setSnapshot`) plus `patchSession`/`patchWorkspace` helpers; add "a newer state from main does not undo a pending optimistic change" and "settling an optimistic action replaces or drops its change" to `apps/desktop/tests/unit/desktop-app-state.spec.ts`, and verify the whole file passes
- [x] 3.3 Add `apps/desktop/src/app/actions/use-desktop-actions.ts` (`runStateAction`, `runAction`, `useActionStatus`, never-rejecting `ActionOutcome`) and the `ActionPendingIndicator` and `ActionErrorAlert` components with their styles; verify `pnpm --dir apps/desktop typecheck` and `pnpm check:architecture` pass

## 4. Migrate thread actions

- [x] 4.1 Replace `mutate` in `use-thread-actions.ts` with `runStateAction` using the keys and labels in design.md (rename and pin optimistic; archive, restore, mark read and show-sidebar pending), mark pending actions disabled in `buildThreadActions`/`ThreadActionsMenu`, and render busy mark, indicator and alert on the sidebar thread row and its Pin and Archive buttons; write in `apps/desktop/tests/core/responsive-actions.spec.ts` "a slowed archive shows progress on the thread row", "archiving twice while pending calls main once", "a forced archive failure shows the error under the thread row", "a pinned thread moves to Pinned at once", "an unpinned thread leaves Pinned at once", "a failed pin goes back and shows the error", "a renamed thread keeps its new title when a newer state arrives", "a failed thread rename restores the old title", "restore and mark as read show progress on the thread row" and "renaming with the sidebar hidden opens the sidebar for the rename", and verify they pass
- [x] 4.2 Show the indicator and alert for the open thread in `chat-header-actions.tsx`; write "the header shows progress and errors for the open thread" and verify it passes

## 5. Migrate project and sidebar actions

- [x] 5.1 Move renameWorkspace (optimistic), removeWorkspace, hideWorkspaceIcon, detectWorkspaceIcon, createWorktree and removeWorktree in `use-workspace-menu.tsx` to `runStateAction` (selectWorkspace stays on `updateSnapshot` for TASK-204.4), disable pending items in the folder menu and render busy mark, indicator and alert on folder rows; write "a pending project action is disabled in its menu", "a failure main reports shows under the folder row", "a renamed project shows its new name at once and a failure restores it" and "project actions show progress on the folder row", and verify they pass
- [x] 5.2 Move setThreadGrouping and both pickWorkspace calls in `sidebar.tsx` to `runStateAction` (setWorkspaceCollapsed stays for TASK-204.5), disable the controls while pending and show the alert under the Threads header; write "grouping and open folder show progress on their controls and run once" and "open first folder shows progress and runs once" (both with `stubNextOpenDialog`) and verify they pass
- [x] 5.3 Fix TASK-210 as in design.md "Removing an orphan worktree": export a helper next to `resolveRepositoryRoot` in `worktree-manager.ts` that returns the parent of a worktree's `--git-common-dir`; in `removeWorktree` (`app-store-worktree.ts`), when the project is not in the app, build its ref from the worktree's linked catalog entry and that helper, and fall back the selection with `fallbackSelectionAfterWorkspaceRemoval`. Add "removing a worktree from an orphan worktree row removes it from disk and the app" to `apps/desktop/tests/core/worktrees.spec.ts`, check that it fails before the fix (shows "Unknown workspace") and passes after it, and verify the rest of `worktrees.spec.ts` still passes
- [x] 5.4 Rework "project actions show progress on the folder row" in `responsive-actions.spec.ts` to the amended order (Hide icon, Detect icon again, Create permanent worktree, Remove project, then Remove worktree on the orphan row) and to expect a successful removal after release (no alert, worktree folder gone, row and workspace gone), and verify it passes

## 6. Integration

- [x] 6.1 Run the regression command of "the existing thread, project and folder specs still pass" and the full `responsive-actions.spec.ts` and `slow-main-hook.spec.ts`, and verify they pass
- [x] 6.2 Run `openspec validate responsive-action-foundation --strict` and `pnpm check`, and verify both pass
- [x] 6.3 Run `responsive-actions.spec.ts` once more with `PI_APP_TEST_MODE=foreground` on the visible Electron window, verify it passes, and save screenshots of a row indicator and an inline alert for the pull request
- [x] 6.4 Add a short "Renderer actions" note to `docs/architecture.md` (tracker, keys, overlays, `actionError`, slow-main control) and verify its links resolve

## Workflow follow-up

- Archive the change after review with the openspec-archive-change skill.
- Note the change name in TASK-204.2 and point TASK-204.3 to 204.8 at design.md's call-site survey.
