## Why

In a lifecycle task, the worker threads sit as nested rows under the lead in the sidebar. The sidebar is already deep (project -> task -> threads), so the roles are hard to see. The user can also open a worker and type into it. That bypasses the lead, which is meant to coordinate every worker. This change is the first slice of backlog task TASK-228.

## What Changes

- A task thread shows a row of pills directly above the message box: a "Lead" pill, one pill per worker role that has a live thread ("Designer", "Implementer", "Reviewer", "PR Babysitter"), and one pill per live helper thread. A new task chat shows only "Lead". Archived threads have no pill.
- Clicking a pill shows that thread in place: transcript, message box or read-only box, and topbar title. The sidebar keeps the lead's row selected.
- Each pill shows its thread's own status mark. The running spinner is checked; the other marks reuse the sidebar's rules and are an accepted risk.
- Each worker and helper pill shows the vendor logo of its thread's model (Claude, OpenAI or generic), the same mark the sidebar drew on child rows. The "Lead" pill shows none.
- In the sidebar, a row that is running itself keeps the normal running colour. A row whose running mark comes only from threads under it (a lead with a busy worker, a plain parent, a workflow thread) draws the spinner in a muted colour. Marks and their priority do not change. The spinners keep the same size and motion. Pills keep the normal colour.
- A workflow's subtask lead stays nested under the workflow thread. When selected, it shows its own pill row, and its workers have no sidebar row.
- A worker or helper is read-only. Its message box is replaced by the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary.", its model chip (disabled), its context meter and a "Chat with Lead" button that selects the lead. It has no text field and no send, stop or attach button.
- A worker's or helper's open question shows as a card above its read-only box. The user answers it by picking an option. Answering a card is not a chat message, so the thread stays read-only. The pill shows the waiting mark while the card is open.
- The user cannot rename a worker or helper. Thread actions, the command palette and the rename shortcut offer no "Rename thread" for them; the lead keeps it. Only the Thread actions menu is checked; the palette and the shortcut are an accepted risk.
- **BREAKING** The sidebar no longer shows a task's workers and helpers: no nested rows, no Pinned rows, no Archived rows. The lead's row still rolls up their running, waiting and turn-gate states. A pinned worker or helper is hidden too, and it still rolls up into its lead; the rule "pinned children do not roll up" now covers only children that have their own sidebar row. Archived workers and helpers do not roll up.
- A shared contract (`apps/desktop/contracts/task-threads.ts`) says which thread is a task's lead and whether each other task thread is a worker (with its role) or a helper. `ChildThreadLink` gets a `role` field that main fills from the child's brief. The pill labels check it. The iOS app (TASK-360.39) reuses this contract later; that use is not part of this change.
- Threads outside a task (a project without OpenSpec, or a Local thread in an OpenSpec project) work as before: no pill row, normal message box, and their child threads stay nested in the sidebar.

Not in this change: one rule for every thread, with no nested plain children (TASK-228.3); the "Chat with Workflow" button and read-only workflow subtask leads (TASK-228.1); blocking user messages in the main process on every IPC path (TASK-228.2), and sending the new data over the remote API (TASK-360.39).

## Capabilities

### New Capabilities

- `task-thread-pills`: the pill row above the message box, switching threads with it, the pill status mark, the vendor mark on worker and helper pills, the read-only box of workers and helpers, a worker's question card above that box, no rename for workers and helpers, and the unchanged behaviour of threads outside a task.

### Modified Capabilities

- `sidebar-thread-hierarchy`: a task's workers and helpers have no sidebar row; a workflow's subtask lead stays nested under the workflow thread and has its own pills.
- `sidebar-child-activity`: a task lead's row rolls up its hidden workers and helpers, pinned ones included and archived ones not; pinned children with their own row do not roll up; a rolled-up spinner is muted; lead and worker spinners keep the same size and motion, not the same colour.
- `sidebar-model-mark`: child rows show the mark only where a child has a row; task workers' pills show it instead.
- `task-summary`: the scenario "A worker shows its lead's task facts" selects the worker by its pill, because the worker has no sidebar row any more.

## Impact

- Contracts: new `apps/desktop/contracts/task-threads.ts`; `ChildThreadLink.role` and a `roleOf` argument to `childThreadLinksOf` in `apps/desktop/contracts/desktop-state.ts`; task-member handling in `apps/desktop/contracts/thread-groups.ts`.
- Main: `apps/desktop/electron/application/app-store.ts` passes a role function built on `parseBrief` from `plugins/lifecycle/src/roles.ts`.
- Renderer: a shared vendor-mark badge (`apps/desktop/src/features/threads/model-mark-glyph.tsx`), `--status-running-muted` in `apps/desktop/src/styles/tokens.css` and the rolled-up spinner class in `apps/desktop/src/styles/sidebar.css`, a new pill row component, `apps/desktop/src/features/conversation/composer-panel.tsx` (read-only box and worker question card), `apps/desktop/src/features/threads/thread-actions.tsx` (no rename for workers), `apps/desktop/src/app/App.tsx`, `apps/desktop/src/features/threads/sidebar.tsx` (active row, no expand control), `apps/desktop/src/styles/main.css`.
- Tests: new `apps/desktop/tests/core/task-pills.spec.ts` and `test:core:task-pills` script, a new unit test in `apps/desktop/tests/unit/thread-groups.spec.ts`, the worker test in `apps/desktop/tests/core/task-summary.spec.ts`, and the spinner tests in `apps/desktop/tests/core/sidebar-child-activity.spec.ts`.
- No change to the lifecycle plugin, the remote API or saved data.
