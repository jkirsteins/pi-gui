## Why

One thread can be both a task lead and an epic workflow thread. Any thread may call `propose_epic_plan`, and a worktree thread in this project is a lifecycle task lead. For such a thread the desktop already sends both pill lists to the phone: `task_threads` (Lead, workers, helpers) and `workflow_threads` (Workflow, subtask leads). The phone core shows only `workflow_threads`. So the lead's own workers and helpers cannot be reached from the phone. This change is backlog task TASK-360.44. The user chose on 2026-12-18 to keep the dual role and show both lists in one row.

## What Changes

- Core: when the open thread is a task lead that also has `workflow_threads`, its pill row is the lead's `task_threads` ("Lead", workers, helpers), then the workflow's subtask lead pills in the sent order. The thread appears once, as "Lead": the workflow's own "Workflow" pill is left out. No divider.
- Core: a worker or helper of that lead shows the same combined row, with its own pill selected. It stays read-only with "Chat with Lead", as today.
- `selected_pill`, `first_waiting_pill` and `last_waiting_pill` follow from the combined row with no new rule.
- A subtask lead opened from the row shows its own task pills, as today. Threads with only one role keep today's rows.
- Demo: the in-core demo host gets a task lead that also runs a workflow, so one focused iOS UI test can check the combined row.

Not in this change: the desktop (the projection already sends both lists), the nesting list (TASK-360.42), read-only subtask leads (TASK-228.1), and any change to the iOS views (they already draw any `pills` list on one scrolling line).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: the pill row of a task lead that also runs a workflow, and of its workers and helpers, holds both lists.
- `ios-app`: the demo has a task lead that runs a workflow, and a UI test checks its combined row.

## Impact

- `crates/pi-remote-core/src/mirror.rs` (`Mirror::pills_view`) and `crates/pi-remote-core/src/demo.rs`.
- Tests: one new test in `crates/pi-remote-core/tests/task_threads.rs`, and one new UI test in a new file `apps/ios/PiUITests/DemoTests+Pills.swift`.
- No protocol, desktop or iOS view change. No saved data changes.
