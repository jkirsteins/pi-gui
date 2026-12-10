## Why

The window must never freeze. A wait is fine only when it is shown. Today, a slash command sent in a thread while that thread's pi is still starting freezes every other window action until pi is ready. Clicking another thread or opening Settings does nothing and gives no feedback. If pi never starts, the window stays stuck (backlog TASK-257, epic TASK-281).

The cause: while a thread's commands are unknown, every "/..." submit runs in the window's shared action queue, and it waits there for pi.

## What Changes

- A slash command sent while its thread's pi is not ready is refused at once. Nothing waits.
- The text stays in the thread's composer. The thread shows "Starting pi..." and a message that says to send the command again when pi is ready.
- The refusal starts nothing. Selecting a thread already starts its pi. After a crash, the existing rule "A crashed family stops until its next use" applies: a message sent in the thread, or selecting the thread again, starts the new process.
- A thread whose pi is busy is not refused. Its behaviour does not change.
- The earlier rule "a slash command sent while pi starts runs once it is ready" is dropped. The user sends the command again instead.
- Starting a thread from New thread and sending a plain message keep their behaviour.

Dropped approach: the first version of this change let the command wait for pi outside the window queue and then run by itself. Review round 1 found 3 bugs that all came from the submit being in flight while the user kept working: a crash restart that still waited in the queue, a newer draft that the late command erased, and a failed wait that put the text into another thread's composer. Each needed its own guard. Refusing removes the in-flight submit, so these bugs cannot happen.

Out of scope:

- Selecting a thread whose pi is starting still holds the window queue while its history loads. TASK-281.8 tracks it.
- Timeouts or errors when pi never starts, beyond the window staying usable.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `runtime-status`: "An action taken while pi starts waits visibly and runs once" is removed. Its New thread scenario moves unchanged to the new requirement "A new thread or message taken while pi starts waits visibly and runs once". The new requirement "A slash command is refused until pi is ready" replaces its slash command scenario. (OpenSpec cannot drop a scenario from a MODIFIED requirement, so the requirement is removed and added again under a new name.)

## Impact

- `apps/desktop/electron/runtime/runtime-families.ts`: a new `RuntimeRouter.acceptsCommands(ref)`.
- `apps/desktop/electron/application/app-store.ts`: passes it to the composer owner.
- `apps/desktop/electron/conversation/app-store-composer.ts`: the guard in `submitComposer`.
- `apps/desktop/tests/core/runtime-process.spec.ts`: one existing test changes.
