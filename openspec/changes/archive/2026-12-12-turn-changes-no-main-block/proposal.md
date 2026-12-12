## Why

The lag probe (TASK-246) shows that the IPC handler `pi-gui:get-turn-changes` blocks the Electron main event loop for about 140 ms per call (p95 175 ms, max 195 ms), about 26 calls per hour. Each call freezes input, IPC and stream relay for every thread. Source: TASK-277, part of the epic TASK-281.

The handler is slow before its first `await`. It checks that the thread exists by copying the whole app state with `structuredClone`. That copy grows with the stored child threads and their evidence records. Git work is not the main cause. But the first read of a thread with many turns starts one `git` process per turn in one tick, which also blocks main (about 70 ms for 29 turns, about 190 ms for 50 turns).

## What Changes

- The thread check and the task checkout check of the review owner read the live workspace list instead of a full state copy.
- Turn summaries run at most 4 `git` processes at a time. The others wait for a free slot.
- The turn changes card and the task summary show the same data as before.
- No renderer change. No new process or worker.

## Capabilities

### New Capabilities

- `turn-changes`: reading the files each turn changed does not block the main event loop.

### Modified Capabilities

## Impact

- `apps/desktop/electron/main.ts`: `validateTask` and `isTaskCheckout` of the `ReviewOwner` options.
- `apps/desktop/electron/workbench/review-owner.ts`: a 4-slot limit around turn summaries.
- New core test `apps/desktop/tests/core/turn-changes-main-block.spec.ts`. New unit test in `apps/desktop/tests/unit/review-owner.spec.ts`.
- `getReview` also uses `validateTask`, so it gets faster too. Its behaviour does not change.
