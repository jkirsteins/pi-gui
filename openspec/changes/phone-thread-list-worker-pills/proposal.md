## Why

The phone's thread list is flat. It lists every thread, so a task's designer, implementer, reviewer, babysitter and helpers sit next to real tasks, and an epic's subtask leads sit next to the epic. TASK-228 changed the desktop: the sidebar lists only a task's lead, a pill row above the message box reaches the lead's workers and helpers, which are read-only, and a lead whose workers run shows a grey spinner instead of the green one. The user wants the phone to match the desktop, and to reach an epic's subtask leads through pills on the workflow thread (decisions of 2026-12-17). This change is backlog task TASK-360.39. It replaces that task's first idea, a collapsible nested list.

## What Changes

- Protocol: `ThreadSummary` gets optional fields. `task_lead` names the lead of a task member. `task_threads` lists a lead's pills. `workflow_thread` names the workflow thread of a subtask lead. `workflow_threads` lists a workflow thread's pills. `rolled_up_running` says that threads under a thread run while it does not. A pill has id, label, status, needs-you mark and the rolled-up flag. Older phones ignore all of them and keep working.
- Desktop: the phone projection fills the fields from the desktop's own data: TASK-228's `taskLeadOf` and `taskThreadsOf`, the sidebar's workflow nesting and node order, and `runningSource`. It adds no rule of its own.
- Core:
  - The thread list hides workers, helpers and subtask leads.
  - A row shows the green running mark when its thread runs, and the grey one when only threads under it run.
  - The open thread of a task gets the lead's pill row. The open workflow thread gets a pill row of its own pill and its subtask leads. A subtask lead opens with its own task pills.
  - A worker or helper is read-only: the composer allows nothing, the core drops composer actions, and the view gives the desktop's notice and the lead to open with "Chat with Lead". Workflow threads and subtask leads stay writable.
- iOS: the thread screen draws the pill row above the composer, and the read-only box (notice and "Chat with Lead") in place of the composer. Tapping a pill or "Chat with Lead" opens that thread with the existing open-thread event. A list row draws the grey spinner for rolled-up running.
- Demo: the in-core demo host gets one workflow with one subtask lead, and that lead has a designer and a running implementer, so the iOS UI test can check the pills and the green and grey marks.

Not in this change: the desktop UI (TASK-228), refusing user messages to workers in the desktop (TASK-228.2), "Chat with Workflow" and read-only subtask leads (TASK-228.1), an expand and collapse nesting list, cards, pairing, transcript rendering, the iPad layout (TASK-360.28) and new threads from the phone (TASK-360.11).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: `ThreadSummary` carries optional task and workflow fields.
- `desktop-remote-api`: the projection fills the task and workflow fields and the rolled-up running flag.
- `remote-client-core`: the list hides members and subtask leads and tells grey from green running, task and workflow threads have pill rows, and workers and helpers are read-only.
- `ios-app`: the thread screen draws the pill rows and the read-only box.

## Impact

- `crates/pi-remote-protocol/src/envelope.rs` and the generated `pi-remote-protocol.ts` and `PiRemoteProtocol.swift`.
- `apps/desktop/electron/remote/phone-projection.ts`, and `apps/desktop/contracts/workflow-order.ts` (export the node comparator).
- `crates/pi-remote-core/src/mirror.rs`, `view.rs`, `app.rs`, `demo.rs`, and the generated Swift types of the core.
- `apps/ios/Pi/Views/ThreadScreen.swift`, `ThreadRowView.swift` and a new pill row view.
- Tests: `crates/pi-remote-protocol/tests/generated.rs`, `apps/desktop/tests/unit/phone-projection.spec.ts`, a new `crates/pi-remote-core/tests/task_threads.rs`, and one new UI test in `apps/ios/PiUITests/DemoTests.swift`.
- Uses TASK-228's merged code in `jk`. No saved data changes.
