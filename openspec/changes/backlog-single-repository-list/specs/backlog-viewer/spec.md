## ADDED Requirements

### Requirement: The picker, the view and the sidebar share one repository list

The Backlog view, its repository picker and the sidebar SHALL read one repository list. Opening the repository picker SHALL refresh that list with counts. A repository that gained a backlog after the list first loaded SHALL then stay selected when the user chooses it.

#### Scenario: A backlog created after the view loaded can be chosen

- **WHEN** pi-gui runs with repositories "alpha" (with a backlog) and "gamma" (without one), "gamma" has a thread titled "[Build] TASK-1: Beta first task", the Backlog view shows "alpha", then the beta fixture backlog is written into "gamma", and the user opens the repository picker and picks "gamma"
- **THEN** the picker entry for "gamma" was enabled with "3 tasks", the picker reads "gamma" and the list shows TASK-1 "Beta first task", and the sidebar row of the gamma thread shows the "Open TASK-1 in Backlog" button
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:backlog-viewer --grep "a backlog created after the view loaded can be chosen"`
