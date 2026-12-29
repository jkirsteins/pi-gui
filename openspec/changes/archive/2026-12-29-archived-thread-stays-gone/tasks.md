## 1. Checks first

- [x] 1.1 Add the test hook `failArchive(sessionId, message)` to the hooks in `apps/desktop/electron/main.ts`. It calls a new `failArchiveForTest` in `app-store.ts`, which makes `driver.archiveSession` reject for that thread only. Follow `failNextRuntimeAnswerForTest`.
- [x] 1.2 Write the three tests in the new file `apps/desktop/tests/core/archive-in-progress.spec.ts`. Use `startStopWorkRig`, `openSecondWindow`, `startInteractivePhone`, `slowMainIpc` and the hooks `holdSlowSteps`, `slowStepHeld` and `releaseSlowSteps`. Replace `window.confirm` in the page with a function that records the time and returns true, so the 150 ms are measured in the page. The watcher uses `requestAnimationFrame`. Start the worker with a prompt that begins with a role line, as other task tests do. In the phone test, call `window.piApp.archiveSession` from the page and keep the state it returns.
- [x] 1.3 Run them and see all three fail on the missing mark.
- [x] 1.4 Add `a_refusal_after_the_desktop_took_the_thread_out_still_shows_its_error` to `crates/pi-remote-core/tests/archive.rs`. It passes without a product change.

## 2. The mark

- [x] 2.1 `app-store.ts`: add `markArchiving(target, family)` and pass it in the workspace host (design Decision 1).
- [x] 2.2 `app-store.ts`: `withArchivePending` skips threads with `archivedAt` (Decision 3).
- [x] 2.3 `app-store-workspace.ts`: call `markArchiving` before `runSlowStep`, refresh on failure and rethrow, and move `clearArchivePending` to the outer `finally` (Decision 2).
- [x] 2.4 Update the class comment in `archive-pending.ts`: a mark also covers an archive that runs.

## 3. Final checks

- [x] 3.1 Run every `Verified by` command of this change.
- [x] 3.2 Run the Core specs `archive`, `archive-finished-task`, `responsive-actions`, `slow-work-outside-queue` and `sidebar-quick-answers`. On 2026-12-29 "merge from the sidebar joins the merge queue and closes the card" failed before this change too. TASK-533 tracks it, so do not fix it here.
- [x] 3.3 Run `pnpm check`.

## Review fix round 1

Finding (BLOCKING, accepted): the refresh at the end of `archiveSession` can fail. Then its error replaces the archive error, and main publishes old rows, so an archived thread can show as active. The same happens when the archive succeeds and the last refresh fails, so the fix covers both. No scenario changes.

- [x] 4.1 Lost error: in the `catch` of `archiveSession` (`app-store-workspace.ts`), log a refresh error with `console.error` and always rethrow the archive error. After an archive that succeeded, the refresh error is still the one the user sees, because it is the only error.
- [x] 4.2 Archived thread shown as active: let `archiveThreads` fill a list that `archiveSession` owns with the threads whose archive is saved. When either refresh fails, call a new host method `noteArchived(threads)` before the mark is cleared. It sets `archivedAt` in main's state for those threads. Put the change of the rows in a pure function `withArchivedSessions` in `app-store-session-state.ts`. A record that already has `archivedAt` keeps it. Do not call `noteArchived` when the refresh works, because the catalog is then right. The next refresh that works replaces the time with the saved one.
- [x] 4.3 Proof: add a unit test to `apps/desktop/tests/unit/workflow-archive.spec.ts` with a fake host whose `refreshState` always rejects, and whose `noteArchived` uses the real `withArchivedSessions`. Case 1: the worker is archived and the archive of "alpha" fails. The archive error is thrown, and only "alpha" is active when the mark is cleared. Case 2: both are archived. The refresh error is thrown, and no thread is active when the mark is cleared. See both cases fail before 4.1 and 4.2. No app test is added. The one line in `app-store.ts` that connects `noteArchived` is checked by types and review only.
- [x] 4.4 Run the `Verified by` commands of the three `action-feedback` scenarios, the whole `workflow-archive.spec.ts`, and `pnpm check` again.
