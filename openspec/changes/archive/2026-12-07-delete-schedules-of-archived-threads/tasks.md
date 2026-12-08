# Tasks

Write each named test first, see it fail, then implement. Commit and push after each group whose scenarios pass. Merge `jk` into the branch first (it is 13 commits behind; no overlap with these files).

## 1. Delete schedules of archived threads (specs: thread-archive, scheduled-tasks)

- [ ] 1.1 In `apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts` replace "pausing for archived threads records no error and the task does not fire" with "deleting the schedules of archived threads matches target or creator and records nothing"; then replace `pauseScheduledTasksForArchivedThreads` with `deleteScheduledTasksOfThreads` (any status, target or `originSessionId`, one save, timer re-armed) and update the host interfaces in `app-store-workspace.ts` and `app-store.ts`. Verify: that test passes.
- [ ] 1.2 Add "a due task whose target or creator is archived is deleted and never delivered" and "a run refused because its thread was archived deletes the task"; then make `claimDueScheduledTasks` check target and creator and delete, and make `deliverClaimedRun` delete instead of recording a failed run when the target or creator is archived by then. Verify: both tests pass, and the rest of the unit spec still passes.
- [ ] 1.3 Add "creating a scheduled task for an archived thread is refused" (no code change expected). Verify: it passes, and "reactivating or rebinding to an archived or missing thread is still refused" still passes.
- [ ] 1.4 In `apps/desktop/tests/core/thread-archive-stops-work.spec.ts` rename and change the two tests to "archiving a parent stops its running child, drops its queued message and deletes its schedule" and "unarchiving a thread brings back no schedule" (assert the task is gone from state and from `scheduled-tasks.json`); then call `deleteScheduledTasksOfThreads` from `archiveThreads`. Verify: both pass.
- [ ] 1.5 Write `apps/desktop/tests/core/archived-schedules-removed.spec.ts` with "archiving a thread deletes the schedules it created" (also checks the Scheduled view's All tab has no row with the title) and "archive_child_threads deletes the archived child's schedules"; then call `deleteScheduledTasksOfThreads` from `archiveIdleSession` after the guarded archive succeeds. Verify: both pass.

## 2. Startup sweep (spec: scheduled-tasks)

- [ ] 2.1 Add "startup deletes schedules of archived threads and keeps those of unknown threads" to `archived-schedules-removed.spec.ts`; then add the pure filter in `app-store-scheduled-tasks.ts` and apply it in `initializeInternal` after the startup `refreshState` calls and before `scheduleScheduledTasks()`, writing `scheduled-tasks.json` only when something was removed and the store is writable. Verify: the test passes.

## 3. No delivery wakes an archived thread (spec: thread-archive)

- [ ] 3.1 Write `packages/pi-sdk-driver/test/archived-send-guard.test.mts` with "an archive that lands while a send that is not the user's waits is not undone", "a queued message that is not the user's is refused for an archived session" and "a send from the user still brings a thread back from the archive"; then add `restoresArchived` to `SessionMessageInput` and an options argument to `replaceQueuedMessages` in `packages/session-driver/src/types.ts`, and in `session-supervisor.ts` refuse with "The target thread is archived." at the point that clears `archivedAt` today unless `restoresArchived` is set. Verify: `pnpm build:shared && node --test packages/pi-sdk-driver/test/archived-send-guard.test.mts` passes, and `pnpm --filter @pi-gui/pi-sdk-driver test` still passes.
- [ ] 3.2 Write `apps/desktop/tests/unit/archived-thread-delivery.spec.ts` with "agent and background messages never unarchive a thread"; then in `app-store-composer.ts` pass `restoresArchived: true` only from the user's composer submit (send and queue paths), and make `submitComposerToSession` without `userSubmit` throw "The target thread is archived." for an archived thread instead of calling `driver.unarchiveSession`. Verify: the test and `apps/desktop/tests/unit/background-recency.spec.ts` pass.
- [ ] 3.3 Add "send_message_to_thread to an archived thread is refused" to `archived-schedules-removed.spec.ts` (no code change expected). Verify: it passes.

## 4. Entering Done (spec: task-stages)

- [ ] 4.1 In `apps/desktop/tests/core/task-done-stand-down.spec.ts` rename "entering done stops and archives the task's workers and completes their schedules" to "entering done stops and archives the task's workers and deletes their schedules" and assert the babysitter's wake-up is gone while the lead's own reminder is completed with no next run time. Verify: it passes, and "entering done leaves threads, schedules and archive state outside the task alone" still passes.

## 5. Integration checks

- [ ] 5.1 Run `pnpm check`, `pnpm test:baseline`, and the core specs `archive.spec.ts`, `thread-hierarchy-archive.spec.ts`, `archive-finished-task.spec.ts`, `scheduled-tasks.spec.ts`, `scheduled-task-runtime-tools.spec.ts`, `child-completion-notice.spec.ts`, `thread-message-delivery.spec.ts` and `orchestration-runtime-tools.spec.ts`; all pass.
