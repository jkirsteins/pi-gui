## MODIFIED Requirements

### Requirement: The workflow board shows each subtask's state

The board SHALL show one row per subtask: a status icon, backlog ID, title and status text. The text SHALL be "Done" (merged), "Failed", "Needs you" (its lead has an open card other than an `ask_user` question), the running text, "Ready - queued" (not started, every dependency merged), "Waiting on <IDs>" naming only direct unmerged blockers not in its step header ("Waiting" when none remain), or "Blocked: <IDs> ended without a merge". Rows and icons SHALL carry the status. Clicking a started subtask's row SHALL open its lead.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open text prompt "Which one?"; then the user answers it with "The first" in the workflow thread, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed", TASK-1.3 reads "Blocked: TASK-1.2 ended without a merge" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`

## ADDED Requirements

### Requirement: A running subtask's row shows its lead's progress

A running subtask's text SHALL be its lead's short progress form with the stage, with the full progress line as tooltip, ending in an ellipsis instead of wrapping. Without progress, for example in discuss, it SHALL be "Running". While the lead's loop signal is on, its running or needs-you row SHALL show a warning-colored mark whose tooltip is the loop text.

#### Scenario: A running subtask shows its lead's progress and loop mark

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown, and TASK-1.2's lead worktree gets task state at stage build entered 2 hours 5 minutes ago, a change with one scenario, and a ledger where that scenario's check failed on 3 different trees
- **AND** the progress tick runs
- **THEN** TASK-1.2's row has `data-status` "running", its `workflow-status` text matches `^Build 2h 0\dm - not checked yet - commit \d+m ago - quiet \d+m$`, and its `title` starts with `Stage: Build 2h 0` and ends with `Failed on 3 code versions, no pass since: <scenario name>`
- **AND** the status's height is less than twice its font size
- **AND** the row has one `workflow-loop` element whose computed `color` equals the theme's `--warning` value and whose `title` is exactly `Failed on 3 code versions, no pass since: <scenario name>`
- **AND** TASK-1.3 still reads "Waiting on TASK-1.2" and has no `workflow-loop` element
- **AND** after TASK-1.2's lead gets an open text prompt "Which one?", its status reads "Needs you" and the row still has one `workflow-loop` element
- **AND** the workflow thread's `workflow-progress` subtitle reads "0 of 4 merged - 1 needs you"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a running subtask shows its lead's progress and loop mark"`
