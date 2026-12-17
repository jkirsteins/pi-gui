## Why

In a lifecycle task, the worker threads sit as nested rows under the lead in the sidebar. The sidebar is already deep (project -> task -> threads), so the roles are hard to see. The user can also open a worker and type into it. That bypasses the lead, which is meant to coordinate every worker. This change is the first slice of backlog task TASK-228.

## What Changes

- A task thread shows a row of pills directly above the message box: a "Lead" pill, one pill per worker role that has a live thread ("Designer", "Implementer", "Reviewer", "PR Babysitter"), and one pill per live helper thread. A new task chat shows only "Lead". Archived threads have no pill.
- Clicking a pill shows that thread in place: transcript, message box or read-only box, and topbar title. The sidebar keeps the lead's row selected.
- Each pill shows its thread's own status mark. The running spinner is checked; the other marks reuse the sidebar's rules and are an accepted risk.
- A worker or helper is read-only. Its message box is replaced by the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary.", its model chip (disabled), its context meter and a "Chat with Lead" button that selects the lead.
- **BREAKING** The sidebar no longer shows a task's workers and helpers: no nested rows, no Pinned rows, no Archived rows. The lead's row still rolls up their running, waiting and turn-gate states.
- A shared contract (`apps/desktop/contracts/task-threads.ts`) says which thread is a task's lead and whether each other task thread is a worker (with its role) or a helper. `ChildThreadLink` gets a `role` field that main fills from the child's brief. The pill labels check it. The iOS app (TASK-360.39) reuses this contract later; that use is not part of this change.
- Threads outside a task (a project without OpenSpec, or a Local thread in an OpenSpec project) work as before: no pill row, normal message box, and their child threads stay nested in the sidebar.

Not in this change: workflow subtask leads and the "Chat with Workflow" button (TASK-228.1), blocking user messages in the main process on every IPC path (TASK-228.2), and sending the new data over the remote API (TASK-360.39).

## Capabilities

### New Capabilities

- `task-thread-pills`: the pill row above the message box, switching threads with it, the pill status mark, the read-only box of workers and helpers, and the unchanged behaviour of threads outside a task.

### Modified Capabilities

- `sidebar-thread-hierarchy`: a task's workers and helpers have no sidebar row.
- `sidebar-child-activity`: a task lead's row rolls up its hidden workers and helpers.
- `task-summary`: the scenario "A worker shows its lead's task facts" selects the worker by its pill, because the worker has no sidebar row any more.

## Impact

- Contracts: new `apps/desktop/contracts/task-threads.ts`; `ChildThreadLink.role` and a `roleOf` argument to `childThreadLinksOf` in `apps/desktop/contracts/desktop-state.ts`; task-member handling in `apps/desktop/contracts/thread-groups.ts`.
- Main: `apps/desktop/electron/application/app-store.ts` passes a role function built on `parseBrief` from `plugins/lifecycle/src/roles.ts`.
- Renderer: a new pill row component, `apps/desktop/src/features/conversation/composer-panel.tsx` (read-only box), `apps/desktop/src/app/App.tsx`, `apps/desktop/src/features/threads/sidebar.tsx` (active row, no expand control), `apps/desktop/src/styles/main.css`.
- Tests: new `apps/desktop/tests/core/task-pills.spec.ts` and `test:core:task-pills` script, a new unit test in `apps/desktop/tests/unit/thread-groups.spec.ts`, and the worker test in `apps/desktop/tests/core/task-summary.spec.ts`.
- No change to the lifecycle plugin, the remote API or saved data.
