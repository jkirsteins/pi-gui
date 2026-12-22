## Why

An epic workflow thread can be archived while its subtask leads are still live. On the phone those leads carry `workflow_thread`, so the phone hides them, and the archived workflow thread is not sent to the phone. The user can then not open them. The agent tool `archive_child_threads` can also archive a workflow thread on its own and leave its leads and their workers live. The desktop and the phone must agree on what archiving means, and the phone must never have live threads it cannot open.

## What Changes

- `archive_child_threads` archives a workflow child together with every open subtask lead of its workflow and each lead's workers and helpers. It keeps its idle-only rule: if any thread in that tree is busy, it archives nothing of the workflow and says which thread is busy. Each archived thread loses its worktree and schedules, as on the other archive paths.
- The phone projection marks a thread of a workflow whose workflow thread is not on the phone (archived) with a new optional field `workflow_archived`, instead of `workflow_thread`. Such a lead is then a normal top-level row on the phone, as in the desktop sidebar.
- The phone core keeps those threads read-only with the workflow notice, but shows no "Chat with Workflow" button and no Workflow pill. `ReadOnlyView` gets an optional button.
- The iOS read-only box hides the button when there is none.
- The desktop refuses a phone `send`, `steer` or `queue` command for a read-only thread with "This thread is read-only.". Card answers, dismissals and stop keep working. This keeps the read-only rule for older phone builds that ignore `workflow_archived`.
- A one-word bug fix in `apps/desktop/electron/remote/phone-commands.ts`: the phone stop refusal for a sub-thread called `result` instead of `commandResult`. It threw a `ReferenceError`, so the existing test "a phone stop for a sub-thread is refused" failed.

Not changing: unarchiving, the read-only rule of TASK-228.1, the desktop sidebar, the other archive paths (they already archive the tree), and live leads left over from the past (they are shown, not archived automatically).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `child-thread-control`: the archive tool archives a workflow child with its whole tree, or skips it whole.
- `desktop-remote-api`: a thread of an archived workflow is sent with `workflow_archived` instead of `workflow_thread`.
- `remote-client-core`: such a thread is listed when it is a lead, and is read-only without a button.
- `ios-app`: the read-only box shows no button when the core gives none.

## Impact

- `apps/desktop/electron/workspace/archive-family.ts`, `app-store-workspace.ts`, `orchestration/app-store-orchestration.ts`, `application/app-store.ts`.
- `apps/desktop/electron/remote/phone-projection.ts`, `apps/desktop/electron/remote/phone-commands.ts`.
- `crates/pi-remote-protocol/src/envelope.rs` and its generated TypeScript and Swift types.
- `crates/pi-remote-core/src/app.rs`, `view.rs`, `demo.rs`.
- `apps/ios/Pi/Views/TaskPillRow.swift`, `ThreadScreen.swift`, `apps/ios/PiUITests/DemoTests+Pills.swift`.
- The change builds on PR #206 (TASK-360.48) and PR #203 (TASK-228.1). Build starts only after both are in `jk`.
