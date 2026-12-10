## Why

The window must never freeze. A wait is fine only when it is shown. Today, a slash command sent in a thread while that thread's pi is still starting freezes every other window action until pi is ready. Clicking another thread or opening Settings does nothing and gives no feedback. If pi never starts, the window stays stuck. This breaks the requirement "The window keeps reacting while a family waits" (backlog TASK-257, epic TASK-281).

## What Changes

- A slash command sent while its thread's pi starts waits for that pi outside the window's shared action queue. Other window actions (thread switch, Settings, and so on) run at once while it waits.
- While it waits, the command's thread shows "Starting pi..." (existing indicator, unchanged).
- When pi is ready, the command runs exactly once, in the same way as a slash command sent when pi was already ready. An extension or local command then runs through the window's action queue as today. It may change the selection even if the user has moved to another thread meanwhile. No separate path suppresses that.
- Out of scope: timeouts or errors when pi never starts (beyond the window staying usable), and other lag work in the epic.
- Out of scope: selecting a thread of a starting family still holds the window queue while its history loads, so actions taken after that selection wait for pi. TASK-281.8 tracks it. TASK-257's first acceptance criterion is fully met only once TASK-281.8 lands.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `runtime-status`: "The window keeps reacting while a family waits" also covers a slash command that waits for its thread's pi to start.

## Impact

- `apps/desktop/electron/ipc/register-desktop-ipc.ts`: the `submitComposer` handler waits for the thread's commands before it picks the queued or the immediate dispatch.
- `apps/desktop/electron/conversation/app-store-composer.ts` and `apps/desktop/electron/application/app-store.ts`: a new owner method that waits for the thread's pi and commands.
- `apps/desktop/tests/core/runtime-process.spec.ts`: one new e2e test.
