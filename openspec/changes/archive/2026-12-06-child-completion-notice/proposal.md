## Why

A lead thread learns that a worker finished only if the worker calls `send_message_to_thread`. Workers often forget, mostly on follow-up runs such as review fix rounds, and the task then stops with nothing running and nobody told. On 2026-12-06 this cost about 2 hours on one task and 9 minutes on another (backlog TASK-22).

## What Changes

- When a worker run that its parent started ends, and the worker did not message its parent during that run, the app sends the parent one notice. The notice names the worker, says how the run ended, and carries the worker's final reply.
- "Started by the parent" means the run that `create_child_thread` started with the brief, and every run started by the parent's `send_message_to_thread` to that worker. Runs started by a scheduled task (for example a PR Babysitter's wake-up) or by the user typing in the worker thread send no notice.
- The notice reaches the parent the way a background message does today: an idle parent starts a run on it, a busy parent gets it as a queued follow-up after its current turn, and the parent's composer draft is left alone. An archived parent gets nothing.
- The status in the notice is one of: completed, failed, stopped, incomplete, or interrupted (the app quit during the run).
- Each parent request produces at most one notice, also across an app restart. A run cut off by quitting the app is reported after the app starts again.
- The workers' own reporting instructions in the role prompts stay as they are. A scheduled run still needs them, and a worker that reports gets no extra notice.

Out of scope:

- A notice while a worker is blocked on a dialog. Its run has not ended, workers cannot use `ask_user`, and the sidebar already rolls a waiting worker's mark up to its parent row. (Drops TASK-22 AC #6.)
- Detecting a lead that has gone idle for other reasons. That is TASK-85, which builds on this change.

## Capabilities

### New Capabilities

- `child-completion-notice`: how and when the app tells a parent thread that a run it started in one of its child threads has ended.

### Modified Capabilities

None.

## Impact

- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: child records, `create_child_thread` and `send_message_to_thread` handling, notice delivery.
- `apps/desktop/electron/application/app-store.ts`: passing run-ending session events and startup hydration to the orchestration owner.
- `apps/desktop/electron/persistence/app-store-persistence.ts` and the `OrchestrationChildThread` contract: one new persisted field on a child record.
- Tests: new `apps/desktop/tests/core/child-completion-notice.spec.ts` with a `test:core:child-completion-notice` script in `apps/desktop/package.json`, and new `apps/desktop/tests/unit/child-completion-notice.spec.ts`. Test helpers under `apps/desktop/tests/helpers/` may grow (for example a delayed or failing scripted reply).
