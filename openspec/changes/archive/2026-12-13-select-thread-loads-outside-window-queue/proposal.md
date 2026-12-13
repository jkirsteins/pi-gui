## Why

The window must never freeze. Today, selecting a thread whose pi is still starting holds every later window action until that pi is ready. The header switches at once, because the renderer applies the selection itself. But main then loads the thread's history inside the window's shared action queue, and that load waits for pi. Opening Settings, selecting another thread or any other queued action waits behind it. Main never answers them if pi never starts (backlog TASK-281.8, epic TASK-281).

TASK-257 fixed the same hold for slash commands. Its proposal named this case as out of scope.

## What Changes

- Selecting a thread updates main's selection and answers at once. Main loads the thread's history in the background, outside the window queue. Main pushes the history to the window once the thread's pi is ready.
- A late history load never replaces a newer selection. The existing selection guard stays.
- A window that leaves a thread and comes back to it before the history of the thread in between has loaded gets the history of the thread it came back to. Today this cannot happen, because the queue serializes the selections. Once the selection no longer waits, the window would show "Loading history..." for that thread forever.
- Every path that selects a thread gets the new behaviour: the sidebar and palette, notifications, extension actions and extension views. They all call the same main function.

Out of scope:

- The renderer's loading UI (TASK-204.4 owns it).
- How pi starts, timeouts when pi never starts, and any other performance work.
- Showing a thread's history before its pi is ready. The history load itself goes through the thread's runtime process.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `runtime-status`: adds the requirement "Selecting a thread while pi starts holds no other window action".

## Impact

- `apps/desktop/electron/application/app-store.ts`: `selectSessionFast` starts the history load without awaiting it.
- `apps/desktop/electron/windows/window-owner.ts`: `publishTranscript` forgets the last sent transcript when the window now shows another thread.
- `apps/desktop/tests/core/runtime-process.spec.ts`: two new tests.
