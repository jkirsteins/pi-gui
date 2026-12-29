## Why

A lifecycle task can run for hours while its sidebar row and its epic workflow row say only "Running". TASK-435.1 added facts-based progress, but it shows only in the task thread's own status line. The user does not look there for threads they are not reading. This is the second slice of epic TASK-435 (backlog task TASK-435.2).

## What Changes

- The progress formatter in `plugins/lifecycle/src/progress.ts` gets two short forms next to the full line: one without the stage (for the sidebar, where the stage badge shows the stage) and one with the stage (for the epic panel). It also gives the loop text on its own. All three come from the same facts in the same module.
- The desktop main process computes progress for lead threads every 60 seconds, from design onwards (in discuss the facts describe only the base branch). It reads the facts with the plugin's own `readProgressFacts`. It never runs a scenario check and has no access to any run.
- A lead thread's sidebar row shows the short form without the stage as a one-line subtitle. It ends in "..." when too long. The full line is its tooltip and the row's accessible description.
- In the epic workflow panel, a running subtask whose lead has progress shows the short form with the stage instead of "Running". The full line is its tooltip. Other statuses read as today.
- When a check failed on 3 or more code versions with no pass since (the loop signal), the lead's sidebar row and its panel row show a warning-colored mark. The mark's tooltip names the check.
- The subtitle has its own grid row below the row used by TASK-435.3's activity line, and it is upright, not italic. So both lines can show on one row.

Not changing: how facts are measured, the thread's own status line, the workflow thread's "N of M merged" subtitle, the "Needs you", "Failed", "Done" and waiting texts in the panel. No notification, no ping, and nothing stops or changes a run.

## Capabilities

### New Capabilities

- `sidebar-task-progress`: a lead thread's sidebar row shows its task's short progress and the loop mark.

### Modified Capabilities

- `task-progress`: adds the short forms and the loop text to the formatter.
- `epic-workflow`: a running subtask's row shows its lead's progress and loop mark instead of only "Running".

## Impact

- `plugins/lifecycle/src/progress.ts` (short forms, loop text).
- `apps/desktop/contracts/desktop-state.ts` (`taskProgress` on `SessionRecord`).
- `apps/desktop/electron/workflows/task-progress-owner.ts` (new), `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/main.ts` (test hook).
- `apps/desktop/src/features/threads/sidebar.tsx`, `apps/desktop/src/features/workflows/workflow-board.tsx`, `apps/desktop/src/ui/icons.tsx`, `apps/desktop/src/styles/sidebar.css` and the board stylesheet.
- No change to `pi-sdk-driver`, preload or IPC: the data rides on the existing state push.
