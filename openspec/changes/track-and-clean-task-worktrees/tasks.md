## 0. No worktree without a thread

- [x] 0.1 Write the test "the folder menu offers no Create permanent worktree" in `apps/desktop/tests/core/worktree-cleanup.spec.ts`; see it fail.
- [x] 0.2 Add the helper `createWorktreeThread` to `apps/desktop/tests/helpers/electron-app.ts`, delete `createPermanentWorktreeFromSidebar`, and move every call site listed in design Decision 2 to it. Delete the tests "creates and selects a worktree-backed workspace from the desktop UI" (`worktrees.spec.ts`) and "a failure main reports shows under the folder row" (`responsive-actions.spec.ts`). In "project actions show progress on the folder row", drop the held create step and make the worktree with the helper, as the modified `action-feedback` scenario says.
- [x] 0.3 Delete the create-without-a-thread code path listed in design Decision 2.
- [x] 0.4 Run 0.1 and the Verified by commands of the modified `action-feedback` and `worktree-removal` scenarios, plus `pnpm --filter @pi-gui/desktop run test:core:worktrees`; fix what fails; commit and push.

## 1. Tracking store and totals

- [x] 1.1 Write `apps/desktop/tests/core/worktree-cleanup.spec.ts` with the test "a new worktree thread raises the created total and the totals survive a restart"; see it fail.
- [x] 1.2 Add `apps/desktop/electron/platform/worktrees/worktree-tracking.ts` (design Decision 1) and load it at startup in `app-store.ts`.
- [x] 1.3a Write the test "a thread forked into a worktree owns its worktree" in `worktree-cleanup.spec.ts`; it passes only after section 2 too.
- [x] 1.3 Record the worktree after its owner session exists in `createThreadSession` and `forkThread` (Decision 3).
- [x] 1.4 Add `worktreeTotals` to `DesktopAppState` and the "Worktrees" group to Settings > General with translated labels (Decision 9).
- [x] 1.5 Run 1.1 until it passes; commit and push.

## 2. Removal on owner archive

- [x] 2.1 Write the tests "archiving the owner removes its folder and local branch even with unsaved work", "archiving a worker alone keeps the worktree", "a worktree made before tracking is neither removed nor counted" and "a removal that fails does not raise the removed total" in `worktree-cleanup.spec.ts`; see them fail.
- [x] 2.2 Add `GitWorktreeManager.forceRemoveAppWorktree` (Decision 6).
- [x] 2.3 Add `retireOwnedWorktree` to `WorkspaceOwnerHost`, call it in `archiveThreads` and `archiveIdleSession`, and run removals on one queue in the tracker (Decisions 5 and 6).
- [x] 2.4 Run the four tests until they pass; commit and push after each one that passes.

## 3. Epic leads

- [x] 3.1 Write the tests "archiving the workflow thread removes each lead's worktree" and "a finished lead archived by the workflow loses its worktree" in `apps/desktop/tests/core/epic-workflow.spec.ts`; see the first fail.
- [x] 3.2 Archive a workflow thread's leads and their descendants in `archiveSession` (Decision 7).
- [x] 3.3 Run both tests until they pass; commit and push.

## 4. Read-only threads of removed worktrees

- [x] 4.1 Write the test "a thread whose worktree was removed opens read-only without Restore, also after a restart" in `worktree-cleanup.spec.ts`; see it fail.
- [x] 4.2 Set `WorkspaceRecord.worktreeRemoved` from retired records; skip `driver.openSession` for such sessions; skip the startup warning for their paths (Decision 8).
- [x] 4.3 Show the read-only composer surface with the removed-worktree notice, and hide Restore on the archived row and in the thread menu (Decision 8).
- [x] 4.4 Run the test until it passes; commit and push.

## 5. Wrap-up

- [x] 5.1 Run every scenario's Verified by command and the repository baseline checks (`docs/ci-baseline.md`); fix what fails.
- [x] 5.2 Review the diff for unused code and duplicate paths; commit and push.
