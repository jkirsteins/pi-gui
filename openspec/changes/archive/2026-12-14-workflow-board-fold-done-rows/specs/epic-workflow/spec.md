## ADDED Requirements

### Requirement: Merged rows fold inside an open step

An open step with both merged rows and rows that are not merged SHALL fold its merged rows behind one button (`workflow-done-fold`) at the top of its rows. The button SHALL read "<K> done", carry `aria-expanded`, and start folded. Clicking it SHALL show or hide the merged rows in their ordinal places. Rows that are not merged SHALL stay shown. Other steps SHALL show no fold button. A row that folds away SHALL leave no highlight.

#### Scenario: Merged rows fold inside an open step

- **WHEN** the workflow from "Board steps" is shown; the user clicks the Step 1 toggle; then the user focuses the Step 2 toggle, presses Tab and moves the pointer over the TASK-1.2 row; then TASK-1.2 merges and TASK-1.3's lead starts; then the pointer moves to the board heading; then the user clicks Step 2's `workflow-done-fold`; then the user clicks it again
- **THEN** after the Step 1 click, Step 1's toggle has `aria-expanded="true"`, Step 1's rows are [TASK-1.1], and the board has no `workflow-done-fold`
- **AND** the TASK-1.2 row has keyboard focus and `data-relation="self"`
- **AND** after the merge and the pointer move, Step 2's toggle has `aria-expanded="true"` and reads "1 of 2 done"; Step 2 holds exactly one `workflow-done-fold`, with `aria-expanded="false"` and the text "1 done", placed above the TASK-1.4 row; Step 2's rows are [TASK-1.4]; no row has `data-relation`, and the board has no `data-highlighting`
- **AND** after the first click, the fold has `aria-expanded="true"`, Step 2's rows are [TASK-1.2, TASK-1.4], and the TASK-1.2 row reads "Done"
- **AND** after the second click, the fold has `aria-expanded="false"` and Step 2's rows are [TASK-1.4]
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "merged rows fold inside an open step"`

## MODIFIED Requirements

### Requirement: The workflow board shows each subtask's state

The board SHALL show one row per subtask: a status icon, backlog ID, title and status text. The text SHALL be "Done" (merged), "Failed", "Needs you" (its lead has an open card for the user: any open card other than an `ask_user` question), "Running", "Ready - queued" (not started, every dependency merged), or "Waiting on <IDs>" naming only direct unmerged blockers not named in its step header ("Waiting" when none remain). A subtask not started whose dependencies failed SHALL read "Blocked: <IDs> ended without a merge". Rows and icons SHALL carry the status. Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open text prompt "Which one?"; then the user answers it with "The first" in the workflow thread, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed", TASK-1.3 reads "Blocked: TASK-1.2 ended without a merge" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`
