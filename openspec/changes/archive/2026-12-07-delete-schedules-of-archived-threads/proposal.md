## Why

The Scheduled tab filled up with 37 "Babysit PR #N" schedules, each pointing at an archived PR Babysitter thread. Some were paused with the error "Scheduled task target thread is missing or archived.", and 4 were still active and firing. The user works on at most 4 threads at a time, so all of it was junk. The user's rule: "When something is archived, it must disappear from the Scheduled tab. No archived task can keep working, that must be a hard guarantee." Backlog: TASK-203 (follows TASK-87.2).

Causes found in the code:

- A user archive pauses the thread's schedules (TASK-87.2) instead of removing them, and only matches schedules that target the thread, not schedules the thread created.
- An agent archive (`archive_child_threads`) does not touch schedules at all, so an archived babysitter keeps its wake-up.
- Nothing removes schedules of threads archived earlier, for example by an older build.
- When a schedule fires for an archived thread, it records a failed run and pauses with an error, and stays listed.
- The driver brings an archived thread back from the archive whenever any caller sends or queues a message to it. The app checks for an archived thread before sending, but there are awaits between that check and the driver's send, so a scheduled run, a child notice or an agent message that races an archive can wake the archived thread. Confirmed in a spike (see design.md).

## What Changes

- **BREAKING (behaviour)**: archiving a thread, by the user (directly or cascaded to descendants) or by an agent through `archive_child_threads`, deletes every scheduled task, in any status, whose target thread or creating thread is one of the archived threads. No error and no run are recorded. Before, a user archive paused them.
- Unarchiving a thread brings no schedule back (they were deleted).
- On app start, every scheduled task whose target or creating thread is archived in the session catalog is deleted. Tasks whose thread is not in the catalog are left alone.
- A scheduled run is never delivered to an archived thread. A claim or a delivery that finds the target or creating thread archived deletes the task instead of recording a failure.
- No message that is not the user's own send (scheduled runs, `send_message_to_thread`, child notices) can wake or unarchive an archived thread. The driver refuses such a message atomically when the thread is archived. The user's own send to an archived thread still restores it, as today.
- Creating a scheduled task that targets an archived thread stays refused (already true; now covered by a scenario).
- Entering Done: the task's worker threads are archived as before, so their schedules are now deleted instead of left as completed. The lead's own schedules are still completed, because the lead is not archived.

Out of scope: what entering Done does beyond the above; any redesign of the Scheduled tab; restoring deleted schedules; schedules whose thread is missing (not archived), which keep today's behaviour.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `thread-archive`: archiving deletes the thread's schedules (by target or creator) for user and agent archives; unarchive brings none back; no message other than the user's own can wake an archived thread.
- `scheduled-tasks`: startup removes schedules of archived threads; a scheduled run never reaches an archived thread; creating a schedule for an archived thread is refused.
- `task-stages`: entering Done deletes the archived workers' schedules instead of leaving them completed.

## Impact

- App: `apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts` (delete instead of pause, origin matching, claim and delivery checks, startup filter), `apps/desktop/electron/workspace/app-store-workspace.ts` (user and agent archive), `apps/desktop/electron/application/app-store.ts` (host wiring, startup sweep), `apps/desktop/electron/conversation/app-store-composer.ts` (agent and background sends refuse archived threads and mark their driver calls).
- Driver: `packages/session-driver/src/types.ts` (a flag on sends and queue changes), `packages/pi-sdk-driver/src/session-supervisor.ts` (refuse a flagged message to an archived session, at the moment it would be accepted).
- Tests: `apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts`; new `apps/desktop/tests/unit/archived-thread-delivery.spec.ts`; new `packages/pi-sdk-driver/test/archived-send-guard.test.mts`; `apps/desktop/tests/core/thread-archive-stops-work.spec.ts` and `task-done-stand-down.spec.ts` (renamed and changed tests); new `apps/desktop/tests/core/archived-schedules-removed.spec.ts`.
- Data: the startup sweep rewrites `<userData>/scheduled-tasks.json` once if it removes anything. Deleted schedules cannot be restored.
- Branch: this worktree is 13 commits behind `jk`; none of them touch the files above (checked with `git diff --stat HEAD origin/jk` on these paths).
