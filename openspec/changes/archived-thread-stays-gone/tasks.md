## 1. Checks first

- [ ] 1.1 Add the test hook `failArchive(sessionId, message)` to the hooks in `apps/desktop/electron/main.ts`. It calls a new `failArchiveForTest` in `app-store.ts`, which makes `driver.archiveSession` reject for that thread only. Follow `failNextRuntimeAnswerForTest`.
- [ ] 1.2 Write the three tests in the new file `apps/desktop/tests/core/archive-in-progress.spec.ts`. Use `startStopWorkRig`, `openSecondWindow`, `startInteractivePhone`, `slowMainIpc` and the hooks `holdSlowSteps`, `slowStepHeld` and `releaseSlowSteps`. Replace `window.confirm` in the page with a function that records the time and returns true, so the 150 ms are measured in the page. The watcher uses `requestAnimationFrame`. Start the worker with a prompt that begins with a role line, as other task tests do. In the phone test, call `window.piApp.archiveSession` from the page and keep the state it returns.
- [ ] 1.3 Run them and see all three fail on the missing mark.
- [x] 1.4 Add `a_refusal_after_the_desktop_took_the_thread_out_still_shows_its_error` to `crates/pi-remote-core/tests/archive.rs`. It passes without a product change.

## 2. The mark

- [ ] 2.1 `app-store.ts`: add `markArchiving(target, family)` and pass it in the workspace host (design Decision 1).
- [ ] 2.2 `app-store.ts`: `withArchivePending` skips threads with `archivedAt` (Decision 3).
- [ ] 2.3 `app-store-workspace.ts`: call `markArchiving` before `runSlowStep`, refresh on failure and rethrow, and move `clearArchivePending` to the outer `finally` (Decision 2).
- [ ] 2.4 Update the class comment in `archive-pending.ts`: a mark also covers an archive that runs.

## 3. Final checks

- [ ] 3.1 Run every `Verified by` command of this change.
- [ ] 3.2 Run the Core specs `archive`, `archive-finished-task`, `responsive-actions`, `slow-work-outside-queue` and `sidebar-quick-answers`. On 2026-12-29 "merge from the sidebar joins the merge queue and closes the card" failed before this change too. TASK-533 tracks it, so do not fix it here.
- [ ] 3.3 Run `pnpm check`.
