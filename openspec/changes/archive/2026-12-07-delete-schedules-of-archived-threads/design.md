# Design

## Context

See proposal.md for why. This section records what the code does today, checked in this worktree (13 commits behind `jk`; `git diff --stat HEAD origin/jk` shows no change to any file below).

- User archive: `archiveSession` -> `archiveThreads` in `apps/desktop/electron/workspace/app-store-workspace.ts`. For each thread it stops the run, closes dialogs and calls `driver.archiveSession`; in a `finally` it calls `pauseScheduledTasksForArchivedThreads(archived)`. That owner method (`apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts`) pauses only _active_ tasks matched by `targetsAnyThread`, so it ignores `originSessionId` and leaves paused and completed tasks listed. "Archive task" on a finished task and `archiveDescendants` (entering Done) use the same `archiveThreads`.
- Agent archive: `archive_child_threads` -> `archiveFinishedChild` (`app-store-orchestration.ts`) -> `archiveIdleSession` (`app-store-workspace.ts`) -> `driver.archiveSessionIfIdle`. Nothing touches scheduled tasks.
- Fire time: `claimDueScheduledTasks` throws "Scheduled task target thread is missing or archived." for an archived or missing existing-thread target; `failedRunTask` then appends a failed run and pauses with `lastError`. It never looks at `originSessionId`. `deliverClaimedRun` records a failed run when delivery throws, and already returns early when the task was deleted meanwhile.
- Create: `createScheduledTask` already refuses an archived target with "Cannot bind a scheduled task to an archived thread." No test covers it.
- Turning off: `updateScheduledTask` checks the target only when the target changes or the result is active, so a status-only pause or complete works on an archived or missing target (TASK-87.1). Covered by the existing unit tests "a status-only pause or complete works when the target thread is archived" and "a status-only pause works when the target thread is missing". Nothing to do.
- Delivery into a thread:
  - `deliverBackgroundInstruction` (`app-store-composer.ts`; used by scheduled runs, cross-project `send_message_to_thread` and child notices) awaits `ensureSessionReady`, then throws "The target thread is archived." if the _app state_ says archived, then calls `driver.sendUserMessage` or `driver.replaceQueuedMessages`.
  - Same-project `send_message_to_thread` resolves its target from `listThreadsForContext`, which skips archived threads ("Unknown thread: <id>"), then awaits `persistUiState` and `launchPromptDelivery` and calls `submitComposerToSession`. For an idle target that ends in `sendMessageToSession`, which calls `driver.unarchiveSession` when the app state shows the thread archived. So an archive that lands in that window is undone by the agent's message.
  - Child notices: `sendChildNotice` -> `deliverBackgroundInstruction`. Already covered by the child-completion-notice requirement "The notice respects the parent's state" (scenario "An archived parent gets no notice"); not duplicated in this change.
  - Queued follow-ups: a user archive drops the queue, covered by the thread-archive requirement "Archiving stops the thread's work"; `archiveSessionIfIdle` refuses a thread with a queue or a send in progress (`archive-session-if-idle.test.mts`). Not duplicated.
  - `sendChildThreadFollowUp` is exposed over IPC and preload, but nothing in `apps/desktop/src` calls it (checked with grep).
- Driver: `sendUserMessage` always passes `revivesArchived: true`, and `sendPrompt`/`sendShellCommand` clear `record.archivedAt` when it is set. `replaceQueuedMessages` clears `archivedAt` whenever the new list holds a message it has not accepted before. Neither knows who sent the message.

### Spikes

1. **The driver unarchives for any caller.** Script `/tmp/spike-archive-revive/spike.mjs`, run against the primary checkout's built `packages/pi-sdk-driver/dist/session-supervisor.js` (its `src/session-supervisor.ts` is identical to this worktree's). A fake running record with `archivedAt` set, then `replaceQueuedMessages(ref, [{ id: "m1", text: "scheduled ping", mode: "followUp" }])`. Result: `archivedAt` went from `2026-12-07T00:00:00Z` to `undefined`, queue length 1. `spike2.mjs` did the same with `sendUserMessage` on an idle archived record: `archivedAt` became `undefined` before the (stubbed) prompt failed. So the app's "is archived" check is the only guard, and it is separated from the driver's write by awaits (`ensureRecord`, `settleReloadsBeforeSend`, `changeQueue`).
2. **Startup ordering** (`initializeInternal` in `apps/desktop/electron/application/app-store.ts`): `readScheduledTasksFile` fills `state.scheduledTasks` first; then every known workspace is synced; then `refreshState` builds `state.workspaces` from `driver.listSessions()`, which reads the session catalog (`catalogs.json`) and carries `archivedAt` without opening any session file; only after that does it call `scheduleScheduledTasks()` (the first timer). So archive state is known before the first fire.
3. **Owner methods cannot run inside startup.** Every scheduled-task owner method first awaits `store.initialize()`, which returns the `initPromise` of the running `initializeInternal`. Calling one from inside `initializeInternal` would wait for itself. The sweep must be a plain function applied inline.
4. **"Missing" is not reliable at startup.** `syncWorkspaceNow` drops a catalog entry only when its session file is confirmed missing (ENOENT); a transient error (unmounted volume, permissions) keeps the entry, and a failed `syncStartupWorkspace` leaves the catalog untouched. But a removed workspace (`removeWorkspace`) deletes its catalog entries, and a session file deleted on disk drops its entry. So "not in the catalog" can mean "gone for good" or "the user removed the folder from the app and may add it back". "Archived" is an explicit, persisted user or agent action.

## Goals / Non-Goals

**Goals:** archived means no schedule and no wake-up, by every archive path and every delivery path, enforced where the write happens (driver) and not only where the app checks.

**Non-Goals:** schedules whose thread is missing keep today's behaviour (failed run, paused with error) at fire time and are not swept. The Scheduled view is not redesigned. Deleted schedules are not restorable.

## Decisions

### 1. Delete, in any status, by target or creator

Archiving deletes every task whose existing-thread target `{workspaceId, sessionId}` matches an archived thread, or whose `originSessionId` equals an archived thread's session id (the creator is stored by session id only). Status does not matter: paused and completed tasks are deleted too, otherwise the Completed tab keeps the junk the user complained about. Decided by the user; pausing or hiding was rejected.

One owner method, `deleteScheduledTasksOfThreads(threads)`, replaces `pauseScheduledTasksForArchivedThreads`. It runs in the mutation queue, saves once, re-arms the timer, records no run and no error. Callers publish state as today.

### 2. Hook both archive paths

- `archiveThreads` calls it in its existing `finally` with the threads actually archived (so a cascade that fails part-way only deletes the archived threads' tasks).
- `archiveIdleSession` calls it right after `driver.archiveSessionIfIdle` returns. If the guarded archive throws, nothing is deleted.
- Entering Done keeps `completeScheduledTasksOfThreads` before `archiveDescendants`; the workers' tasks are then deleted by the archive and only the lead's stay, completed. No change to `standDownTask` is needed.

### 3. Claim and delivery check target and creator

In `claimDueScheduledTasks`, before creating a thread or claiming, look up the target (existing-thread) and the creator (any workspace's session with id `originSessionId`). If either is archived, drop the task from the list, save, deliver nothing. A missing target keeps the current failure path. In `deliverClaimedRun`, when delivery failed and the target or creator is archived by now, delete the task instead of writing a failed run. This also covers a run claimed just before an archive.

### 4. Startup sweep: archived only, missing kept

A pure exported function (for example `withoutTasksOfArchivedThreads(tasks, workspaces)`) returns the tasks to keep. `initializeInternal` applies it after the startup `refreshState` calls and before `scheduleScheduledTasks()`. If it removed anything and the store is writable, it replaces `state.scheduledTasks` and writes `scheduled-tasks.json` directly (not through the owner, see spike 3). If `scheduled-tasks.json` failed to load (`scheduledTasksWritable` false), nothing is swept.

Missing threads are kept because of spike 4: a removed project folder or a not-yet-readable catalog entry would otherwise lose schedules the user still wants, and deletion is not reversible. An archived thread is an explicit, persisted decision, so deleting its tasks is safe.

### 5. The driver refuses by default; only the user's own send restores

`SessionMessageInput` gets `restoresArchived?: boolean`, and `replaceQueuedMessages` gets an optional third argument `{ restoresArchived?: boolean }`. At the exact point where the driver clears `archivedAt` today (after its last await, before the session is marked busy or the queued message is accepted), it now:

- clears `archivedAt` as before when `restoresArchived` is true;
- otherwise, if `archivedAt` is set, throws "The target thread is archived." and changes nothing (no prompt, no queue change, no busy mark).

Extension-command sends (`extensionCommandOnly`) never revived and are unchanged. Queue edits that add no new message never revived and are unchanged.

In the app, only `submitComposer` (the user's composer, `userSubmit: true`) passes `restoresArchived: true`, on both its send and queue paths. `submitComposerToSession` without `userSubmit` and `deliverBackgroundInstruction` throw "The target thread is archived." when the app state shows the thread archived, before any driver call, and never call `driver.unarchiveSession`; the driver check closes the remaining window.

Alternative considered: an opt-in `refuseIfArchived` flag set by background callers. Rejected: a new delivery path that forgets the flag would silently wake archived threads again, which is exactly the failure being fixed. With refusal as the default, forgetting the flag fails safe; the only cost is that the user's composer must opt in.

Consequence: an agent's `send_message_to_thread` no longer undoes an agent archive that landed while the send was being prepared; the sender gets an error instead. `archiveSessionIfIdle` still refuses while a send is already inside the driver (`sendsSettling`), so a send that got there first still wins.

### 6. Tests

- Unit, `apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts` (existing host fake): deletion by target or creator; claim deletes; delivery refused after archive deletes; create refused. The old test "pausing for archived threads records no error and the task does not fire" is replaced.
- Unit, new `apps/desktop/tests/unit/archived-thread-delivery.spec.ts`, built like `background-recency.spec.ts` around `createConversationOwner` with a recording driver fake.
- Driver, new `packages/pi-sdk-driver/test/archived-send-guard.test.mts`, built like `archive-session-if-idle.test.mts` (fake record on a real `SessionSupervisor`); the race test holds `record.reloadInFlight` on a deferred promise, sets `archivedAt` while the send waits, then resolves it.
- Electron core: `thread-archive-stops-work.spec.ts` and `task-done-stand-down.spec.ts` get renamed and updated tests; new `archived-schedules-removed.spec.ts` uses `startStopWorkRig`. The startup test closes the app, edits `catalogs.json` (sets `archivedAt` on thread A, as `reopen-state.spec.ts` edits it) and `scheduled-tasks.json` (adds a paused task for an unknown session id), and relaunches with `launchDesktop` on the same user data.

## Risks / Trade-offs

- [Deleting is irreversible; a mistaken archive loses its schedules] -> The user chose this. Agents can recreate a wake-up with `create_scheduled_task`.
- [Default-refuse in the driver could block a user flow that is not the composer] -> The only app callers of `sendUserMessage` and of `replaceQueuedMessages` with new messages are the composer (user), `deliverBackgroundInstruction` and agent sends; `sendChildThreadFollowUp` (no caller in the renderer) is refused for an archived child. `pnpm test:baseline` and the existing archive core specs (`archive.spec.ts`, `thread-hierarchy-archive.spec.ts`, `archive-finished-task.spec.ts`) are rerun to catch anything else.
- [Startup sweep runs before the window sees state, but `refreshState` may emit once with the old list] -> Harmless: nothing fires before the sweep, and the next emit carries the swept list.
- [Tasks of missing threads stay] -> Kept on purpose (Decision 4); they fail visibly at fire time as today.

## Migration Plan

No data migration step. The first start of the new build deletes leftovers of archived threads from `scheduled-tasks.json`. Rolling back to an older build is safe; it just no longer deletes.
