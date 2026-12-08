# Spec Delta

## ADDED Requirements

### Requirement: The task ID under a thread title opens the task

When the thread's repository has a backlog, the task ID shown under a sidebar thread's title SHALL be a keyboard-focusable button labelled "Open <ID> in Backlog". Clicking it SHALL open the Backlog view on the thread's repository with that task selected, without selecting the thread. Clicking anywhere else on the row SHALL still open the thread.

#### Scenario: Clicking the ID opens the task

- **WHEN** the sidebar shows the thread "[Build] TASK-2: Sidebar polish" in alpha, which has a backlog, and the user clicks "TASK-2" under its title
- **THEN** the Backlog view shows alpha with TASK-2 selected in the list and in the detail panel, and the button had the accessible name "Open TASK-2 in Backlog"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "sidebar task id opens the task in backlog"`

#### Scenario: Clicking the title still opens the thread

- **WHEN** the user clicks the title text "Sidebar polish" of that row
- **THEN** the thread "[Build] TASK-2: Sidebar polish" is selected and its conversation is shown, not the Backlog view
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "clicking the title of a linked row still opens the thread"`
