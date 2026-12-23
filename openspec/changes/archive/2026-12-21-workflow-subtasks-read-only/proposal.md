## Why

In an epic workflow, the workflow thread is the only place where the user should type. Today the user can still open a subtask lead, or one of its workers or helpers, and type into it. That bypasses the workflow thread. A plain task's workers are already read-only (change `worker-pills`, PR #188). This change does the same one level up. Backlog task: TASK-228.1 (parent TASK-228).

## What Changes

- A new shared rule in `apps/desktop/contracts/task-threads.ts`: `readOnlyEntryOf` says whether a thread is read-only and which thread the user should chat with instead: the workflow thread, or the task lead.
- A subtask lead started by an epic workflow, and each of its workers and helpers, shows the read-only box instead of the message box. The box shows "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." and a **Chat with Workflow** button that opens the workflow thread.
- The composer uses `readOnlyEntryOf` for every read-only decision about task and workflow threads. Its own inline check goes away.
- Workflow threads, task leads outside a workflow and plain threads keep the message box. Workers of a task outside a workflow keep the "Subagents are read-only..." notice with Chat with Lead.
- The model chip and context meter stay in the read-only box. The pill row stays as it is. Nothing makes a read-only thread writable.
- **BREAKING (test):** the epic-workflow scenario "A lead thread shows no card and no waiting mark" no longer sends a message in the lead thread, because the lead has no message box now.

Out of scope: the main process refusing user messages to read-only threads (TASK-228.2), the phone and the remote API (TASK-360.48), plain-thread pills and sidebar changes (TASK-228.3).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: adds "Workflow subtasks are read-only" and "The read-only rule lives in one shared function"; changes "A lead thread asks the user nothing" so it no longer expects typing in a lead thread.

## Impact

- `apps/desktop/contracts/task-threads.ts`: new `topThreadOf`, `ReadOnlyEntry` and `readOnlyEntryOf`.
- `apps/desktop/src/app/use-task-threads.ts`, `apps/desktop/src/features/conversation/composer-panel.tsx`: the composer reads the shared rule.
- Tests: `apps/desktop/tests/unit/thread-groups.spec.ts`, `apps/desktop/tests/core/epic-workflow.spec.ts`.
- The phone (TASK-360.48) can reuse `readOnlyEntryOf` in `apps/desktop/electron/remote/phone-projection.ts`. See design.md, "What the phone needs".
