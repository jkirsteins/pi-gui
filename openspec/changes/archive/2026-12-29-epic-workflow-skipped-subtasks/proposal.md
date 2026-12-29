## Why

The workflow thread cannot say that a subtask was left out of this run on purpose. It can count a failed subtask as done, which hides that the work never happened. It can drop a waiting subtask, which takes it off the board. The user wants to say that a subtask was skipped, "without it being marked as a failure or done", because "we might want to pick this task up later, but not in this run". This is TASK-535.

## What Changes

- **New status.** An epic workflow's subtask can be `skipped`.
- **How it is set.** `update_epic_plan` gets `skip`, a list of waiting or failed subtasks. The user approves it on the existing card. On "Lead decides" the workflow thread decides it, like every other plan change.
- **Dependencies.** A skipped subtask no longer blocks. The subtasks that wait on it may start.
- **Board.** The subtask stays on the board as "Skipped", with its own icon. The summary and the sidebar text get "<n> skipped". It counts as neither done nor failed. A step is complete when every subtask in it is merged or skipped.
- **Agent wording.** The workflow agent's instructions, the tool text and the message about a failed subtask name skipping as an option.
- **Phone.** A skipped row shows the text "Skipped" with the waiting icon. The phone protocol does not change.

Out of scope: skipping a running subtask, undoing a skip within a run, and any write to the backlog task. The backlog task stays open, so a later run can pick it up.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: the skipped status, how it is set, what it unblocks, and how the board, the sidebar and the phone show it.

## Impact

- `crates/pi-client-core/src/workflow_order.rs` and `crates/pi-client-wasm/src/thread_list.rs`: status, kind, blocking rule, counts, progress text.
- `apps/desktop/contracts`: `workflows.ts`, `workflow-progress.ts`, `workflow-board.ts`.
- `apps/desktop/electron/workflows`: `workflow-scheduler.ts`, `workflow-runtime.ts`, `workflow-agent-prompt.ts`, `app-store-workflows.ts`.
- `apps/desktop/electron/remote/phone-projection.ts`.
- `apps/desktop/src/features/workflows/workflow-board.tsx` and `apps/desktop/src/styles/workflows.css`.
- `workflows.json` keeps version 1. Saved workflows need no migration.
