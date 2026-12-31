## Why

On the phone, an epic workflow thread shows its subtask leads as pills (TASK-360.39, TASK-360.44). A tap opens a subtask lead with its own pills, but nothing leads back to the workflow thread. The user can also type into a subtask lead or its workers and so bypass the workflow thread. On the desktop, TASK-228.1 (OpenSpec change `workflow-subtasks-read-only`) makes these threads read-only with a "Chat with Workflow" button. The phone must match it. Backlog task: TASK-360.48 (epic TASK-360).

## What Changes

- The desktop's phone projection sets `workflow_thread` from the shared rule `readOnlyEntryOf` that TASK-228.1 adds. So a subtask lead and each of its workers and helpers carry the workflow thread's id. Today only the subtask lead carries it.
- The core puts a "Workflow" pill first in the pill row of every thread whose summary has `workflow_thread`. The pill opens the workflow thread. It shows the workflow thread's own mark.
- The core makes such a thread read-only: `read_only` has the notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." and the button "Chat with Workflow", and the composer allows nothing.
- `ReadOnlyView` gets the button label from the core and names the thread the button opens: `notice`, `button`, `target`. The field `lead` goes away. Workers outside a workflow keep "Chat with Lead".
- The iOS read-only box draws the core's button label.
- The demo's workflow subtask workers (`demo-6`, `demo-7`) carry `workflow_thread`, like the desktop now sends.
- **BREAKING (tests):** six existing checks change because they expect a subtask lead to be writable, its pills to start with "Lead", its workers to have no `workflow_thread`, or a `read_only.lead` field.

Not changing: the wire format (no new field), the desktop UI (TASK-228.1), the main process refusing user messages to read-only threads (TASK-228.2), the pill row's one-line scrolling, fade, scroll-into-view and needs-you dots.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-api`: `workflow_thread` comes from `readOnlyEntryOf`, so workers and helpers of a subtask lead carry it too.
- `remote-client-core`: adds "A workflow subtask shows a Workflow pill first and is read-only"; changes the pill row, workflow pills and read-only worker requirements to match.
- `ios-app`: the read-only box draws the core's button label; the demo scenarios follow the new subtask behaviour.

## Impact

- `apps/desktop/electron/remote/phone-projection.ts` (uses `readOnlyEntryOf` from `apps/desktop/contracts/task-threads.ts`, added by TASK-228.1).
- `crates/pi-remote-protocol/src/envelope.rs` (doc comment only) and its generated TypeScript and Swift files.
- `crates/pi-remote-core/src/mirror.rs`, `src/app.rs`, `src/view.rs`, `src/demo.rs`.
- `apps/ios/Pi/Views/TaskPillRow.swift`, `apps/ios/Pi/Views/ThreadScreen.swift`.
- Tests: `apps/desktop/tests/unit/phone-projection.spec.ts`, `crates/pi-remote-core/tests/task_threads.rs`, `apps/ios/PiUITests/DemoTests.swift`, `apps/ios/PiUITests/DemoTests+Pills.swift`.
- Order: merges only after TASK-228.1 is merged into `jk`.
