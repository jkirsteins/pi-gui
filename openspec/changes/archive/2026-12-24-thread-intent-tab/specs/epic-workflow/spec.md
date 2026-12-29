## MODIFIED Requirements

### Requirement: The board lives in a Workflow tab of the side panel

A workflow thread's main pane SHALL show no board. The side panel SHALL show the full board in a "Workflow" tab: second, right after the Intent tab, not closable, only in workflow threads, not in the "Add tab" chooser. Selecting a workflow thread SHALL NOT open the panel. With no saved layout the first open SHALL select the Workflow tab; otherwise the saved selection SHALL win. Board summary items SHALL stay on one line.

#### Scenario: The board shows in the Workflow tab, not above the transcript

- **WHEN** in the desktop app the epic TASK-1 has the subtasks TASK-1.1 (Done), TASK-1.2, TASK-1.3 and TASK-1.4, where TASK-1.4 waits on TASK-1.3, with concurrency 2, and a project extension opens the confirm card "Approve design: A" with the message "Design A is ready." in TASK-1.2's lead only; the user runs TASK-1 as a workflow from the Local thread "Epic workflow" and confirms, and the leads of TASK-1.2 and TASK-1.3 have started and TASK-1.2's card is open; the user selects the "Epic workflow" row; then clicks "Toggle side panel"; then clicks the Review tab, clicks "Toggle side panel" twice and clicks the Workflow tab; then creates the Local thread "Plain thread", clicks "Toggle side panel" and clicks "Add tab"
- **THEN** after selecting the row, no `workbench` element exists, `.canvas--thread` holds no `workflow-board`, and the height of `.timeline-pane--thread` is at least 90% of the height of `.canvas--thread`
- **AND** after the toggle, the panel's tabs read "Intent", "Workflow" and "Review", in this order, the Workflow tab has `aria-selected="true"`, and there is no button named "Close Workflow tab"
- **AND** after the two toggles, the Review tab has `aria-selected="true"`
- **AND** the workflow thread's saved layout, read with `getTaskWorkbenchTemplate`, has the selection `workflow` after the first toggle, the selection `changes` after the two toggles, and the selection `workflow` after the click on the Workflow tab
- **AND** after the click on the Workflow tab, the panel holds the `workflow-board` with the heading "Workflow: TASK-1"; the rows read TASK-1.2 "Needs you", TASK-1.3 "Running" and TASK-1.4 "Waiting on TASK-1.3"; `workflow-designs` contains "A" and "Design A is ready." and a button "Approve 1 design"
- **AND** every `span` child of `workflow-summary` is less than twice its computed font size high
- **AND** in "Plain thread", the panel's tabs read "Intent" and "Review", in this order, no `workbench-tab-workflow` exists, and `workbench-chooser` has no button named "Workflow"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the board shows in the workflow tab, not above the transcript"`

#### Scenario: A saved Workflow tab is kept for workflow threads only and cannot be closed

- **WHEN** `decodeTaskWorkbenchTemplate` gets a saved layout with the tools `changes` and `workflow` and the selection `workflow`; `withPinnedTabs` gets that layout with `workflowThread` true, and then false; `effectiveWorkbenchView` gets the default layout from `initialWorkbenchView` three times: with `workflowThread` true and `hasSavedLayout` false, with `workflowThread` true and `hasSavedLayout` true, and with `workflowThread` false and `hasSavedLayout` false; `reduceWorkbench` gets a `close-tool` action for `workflow` on the decoded layout, and an `activate-tool` action for `workflow` on the default layout
- **THEN** the decoded layout has the tools [changes, workflow] and the selection `workflow`
- **AND** with true the tools are [intent, workflow, changes] and the selection is still `workflow`; with false the tools are [intent, changes] and the selection is `changes`
- **AND** `effectiveWorkbenchView` returns, in order: a hidden layout with the tools [intent, workflow, changes] and the selection `workflow`; a hidden layout with the tools [intent, workflow, changes] and the selection `changes`; and a hidden layout with the tools [intent, changes] and the selection `intent`
- **AND** the `close-tool` action returns the same layout object
- **AND** the `activate-tool` action returns a visible layout with the tools [changes, workflow] and the selection `workflow`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workbench-state.spec.ts -g "a saved workflow tab is kept for workflow threads only and cannot be closed"`
