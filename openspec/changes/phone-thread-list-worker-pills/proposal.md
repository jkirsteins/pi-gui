## Why

The phone's thread list is flat. It lists every thread, so a task's designer, implementer, reviewer, babysitter and helpers sit next to real tasks. TASK-228 changes the desktop: the sidebar lists only a task's lead, and a pill row above the message box reaches the lead's workers and helpers, which are read-only. The user wants the phone to match the desktop exactly (decision of 2026-12-17). This change is backlog task TASK-360.39. It replaces that task's first idea, a collapsible nested list.

## What Changes

- Protocol: `ThreadSummary` gets two optional fields. `task_lead` names the lead of a task member. `task_threads` lists a lead's pills: id, label, status and needs-you mark. Older phones ignore both fields and keep working.
- Desktop: the phone projection fills both fields from TASK-228's shared contract (`taskLeadOf`, `taskThreadsOf` in `apps/desktop/contracts/task-threads.ts`). It adds no role logic of its own.
- Core: the thread list hides threads that have a `task_lead`. A lead's row shows running when one of its pills runs. The open thread of a task gets the lead's pill row, with the open thread selected. A worker or helper is read-only: the composer allows nothing, the core drops composer actions, and the view gives the desktop's notice and the lead to open with "Chat with Lead".
- iOS: the thread screen draws the pill row above the composer, and the read-only box (notice and "Chat with Lead") in place of the composer. Tapping a pill or "Chat with Lead" opens that thread with the existing open-thread event.
- Demo: the in-core demo host gets one task (a lead with a designer and an implementer), so the iOS UI test can use it.

Not in this change: the desktop UI (TASK-228), refusing user messages to workers in the desktop (TASK-228.2), cards, pairing, transcript rendering, the iPad layout (TASK-360.28) and new threads from the phone (TASK-360.11).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: `ThreadSummary` carries optional task fields.
- `desktop-remote-api`: the projection fills the task fields.
- `remote-client-core`: the list hides task members, the open task thread has a pill row, and workers and helpers are read-only.
- `ios-app`: the thread screen draws the pill row and the read-only box.

## Impact

- `crates/pi-remote-protocol/src/envelope.rs` and the generated `pi-remote-protocol.ts` and `PiRemoteProtocol.swift`.
- `apps/desktop/electron/remote/phone-projection.ts`.
- `crates/pi-remote-core/src/mirror.rs`, `view.rs`, `app.rs`, and the generated Swift types of the core.
- `apps/ios/Pi/Views/ThreadScreen.swift` and a new pill row view.
- `crates/pi-remote-core/src/demo.rs` (the demo task).
- Tests: `crates/pi-remote-protocol/tests/generated.rs`, `apps/desktop/tests/unit/phone-projection.spec.ts`, a new `crates/pi-remote-core/tests/task_threads.rs`, and one new UI test in `apps/ios/PiUITests/DemoTests.swift`.
- Depends on TASK-228's merged code in `jk`. No saved data changes.
