## Why

On 2026-12-06 the lifecycle plugin was not running in the app between about 19:50 and 21:21 UTC. Worker threads started then got no role. When the app restarted, the lead's next message to them made the plugin treat them as never briefed and turn them into leads. The TASK-87 implementer and reviewer were renamed to the lead's title "[Review] TASK-87: ...". In the sidebar they looked like two copies of the lead with stage badges, instead of "Implementer: ..." and "Reviewer: ...".

Separately, when a task reaches Done its workers are stopped but stay in the sidebar until the user answers the archive card. They are no longer needed then, and an archived thread can be restored or replaced by a new worker if a need comes back.

## What Changes

- A thread's role is decided by its first message, not by whichever message first reaches the plugin. A thread whose first message is a brief gets that brief's role, model, effort and name even when the plugin only sees it at a later message. It never becomes a lead.
- When a lead moves its task to Done, the app archives every worker thread the lead started, directly or further down. This happens after the existing stand-down (runs stopped, scheduled tasks completed). The lead itself stays open.
- The Done archive card asks "Task done. Archive this thread?", because the workers are already archived by then. "Archive task" still archives the lead and anything it started after Done.
- Not in scope: repairing the three threads already wrongly saved as leads (they belong to finished tasks and can be archived by hand), and enforcing one worker per role per task (TASK-90).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `role-models`: a thread's role is assigned from its first message, also when the plugin first sees the thread at a later message.
- `task-stages`: entering Done also archives the task's worker threads and keeps the lead open.
- `task-archive`: the Done card's question text no longer mentions worker threads.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts` (input hook), possibly `plugins/lifecycle/src/assign.ts`.
- `plugins/lifecycle/src/archive-offer.ts` (question text).
- `apps/desktop/electron/application/app-store.ts` (`standDownTask`), sharing the per-thread archive steps used by `archiveSession` in `apps/desktop/electron/workspace/app-store-workspace.ts`.
- Tests: new `plugins/lifecycle/test/lifecycle-role-recovery.test.ts`; updated `apps/desktop/tests/core/task-done-stand-down.spec.ts` and `apps/desktop/tests/core/archive-finished-task.spec.ts`.
