## Why

A thread that has clearly finished can still look busy: "Working..." in the header and under the transcript, the Stop button in the composer, and a spinner on its sidebar row. The user cannot tell whether to wait or type, and a new message looks like it interrupts work. Backlog task TASK-345 (epic TASK-473) asks to find the cause, fix it, test it, and log slow end-of-run steps.

The investigation found two causes (details and evidence in `design.md`):

1. The 2026-12-12 occurrence: main showed the thread as idle, then a state refresh wrote an older "running" status back over it. Main runs a full state refresh after every sent message's turn ends. That refresh reads the thread list before the runtime has saved the idle status, waits on slow steps, and then replaces every thread record. Nothing corrects the status until the thread's next event, so the thread stays in Working until the user types.
2. On every run: pi waits for each extension's end-of-run handlers before it reports the run as settled, and before it starts a message sent meanwhile. pi-gui's own turn snapshot handler (the "after" checkpoint of the changes card) runs there. Over the last 469 finished runs it kept 42% of them in Working for more than 2 seconds after the final reply.

## What Changes

- Main keeps the newest status from each thread's own events since it last started listening to the thread. A state refresh, and the hydration of a thread the user opens while main was not listening to it, use that status instead of the status in the thread list or snapshot they read earlier. A finished thread no longer goes back to Working.
- The turn snapshot at the end of a run no longer holds the run's end. Its handler starts the snapshot and returns at once. The next run's opening snapshot waits for it, so the snapshots stay in order. The thread goes idle as soon as pi settles, and a message sent right after the final reply starts its run at once.
- pi-gui logs slow end-of-run steps to `<user data>/logs/end-of-run.jsonl`, one JSON line per step that took 500 ms or more:
  - each extension `agent_end`, `agent_before_settle` and `agent_settled` handler, named by its extension;
  - main's step from the run's end in the runtime to main publishing the finished thread state to the window.
- New test hooks hold main's state refreshes right after they read the thread list, and selected-thread hydrations right after they read the snapshot, so tests can reproduce both stale writes.

Not in this change:
- The lifecycle plugin's merge-ready `gh pr view` check in a monitor-stage lead's `agent_settled` handler. TASK-201 owns it (it carries TASK-120's criterion "a lead turn in monitor goes idle without waiting for gh pr view"). The new log names it when it is slow.
- The orchestration extension's pull request push at `agent_end` (at most 2 seconds). The merge card relies on it, and no data shows it is slow. The new log names it when it is slow.
- Slow handlers of third-party extensions. The thread keeps showing Working while pi really waits for them, and the log names them. Showing idle while pi still holds the next message would hide the wait.

## Capabilities

### New Capabilities

- `run-end`: a finished run shows as finished in every Working surface and is not overwritten by an older status; pi-gui's turn snapshot does not hold the end of a run or the next message; slow end-of-run steps are logged with their step, source and duration.

### Modified Capabilities

None.

## Impact

- Main: `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/application/app-store-utils.ts`, `apps/desktop/electron/conversation/app-store-session-state.ts`, `apps/desktop/electron/conversation/session-state-map.ts`, new `apps/desktop/electron/diagnostics/end-of-run-log.ts`, `apps/desktop/electron/main.ts` (log and test hooks), `apps/desktop/electron/runtime/main-host-handlers.ts`, `apps/desktop/electron/runtime/runtime-entry.ts`.
- Driver: `packages/pi-sdk-driver/src/turn-capture.ts`, new `packages/pi-sdk-driver/src/compat/pi-end-of-run-timing.ts`, `packages/pi-sdk-driver/src/session-supervisor.ts`; shared type and threshold in new `packages/session-driver/src/end-of-run.ts`.
- Tests: new `apps/desktop/tests/core/run-end.spec.ts`; a new test in `packages/pi-sdk-driver/test/turn-capture.test.mts`; the `buildWorkspaceRecords` callers in desktop unit tests get the new argument.
