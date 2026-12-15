## ADDED Requirements

### Requirement: The board lives in a Workflow tab of the side panel

A workflow thread's main pane SHALL show no board. The side panel SHALL show the full board in a "Workflow" tab: first, not closable, only in workflow threads, not in the "Add tab" chooser. Selecting a workflow thread SHALL NOT open the panel. With no saved layout the first open SHALL select the tab; otherwise the saved selection SHALL win. Board summary items SHALL stay on one line.

#### Scenario: The board shows in the Workflow tab, not above the transcript

- **WHEN** in the desktop app the epic TASK-1 has the subtasks TASK-1.1 (Done), TASK-1.2, TASK-1.3 and TASK-1.4, where TASK-1.4 waits on TASK-1.3, with concurrency 2, and a project extension opens the confirm card "Approve design: A" with the message "Design A is ready." in TASK-1.2's lead only; the user runs TASK-1 as a workflow from the Local thread "Epic workflow" and confirms, and the leads of TASK-1.2 and TASK-1.3 have started and TASK-1.2's card is open; the user selects the "Epic workflow" row; then clicks "Toggle side panel"; then clicks the Review tab, clicks "Toggle side panel" twice and clicks the Workflow tab; then creates the Local thread "Plain thread", clicks "Toggle side panel" and clicks "Add tab"
- **THEN** after selecting the row, no `workbench` element exists, `.canvas--thread` holds no `workflow-board`, and the height of `.timeline-pane--thread` is at least 90% of the height of `.canvas--thread`
- **AND** after the toggle, the panel's tabs read "Workflow" and "Review", in this order, the Workflow tab has `aria-selected="true"`, and there is no button named "Close Workflow tab"
- **AND** after the two toggles, the Review tab has `aria-selected="true"`
- **AND** the workflow thread's saved layout, read with `getTaskWorkbenchTemplate`, has the selection `workflow` after the first toggle, the selection `changes` after the two toggles, and the selection `workflow` after the click on the Workflow tab
- **AND** after the click on the Workflow tab, the panel holds the `workflow-board` with the heading "Workflow: TASK-1"; the rows read TASK-1.2 "Needs you", TASK-1.3 "Running" and TASK-1.4 "Waiting on TASK-1.3"; `workflow-designs` contains "A" and "Design A is ready." and a button "Approve 1 design"
- **AND** every `span` child of `workflow-summary` is less than twice its computed font size high
- **AND** in "Plain thread", the panel's only tab reads "Review", no `workbench-tab-workflow` exists, and `workbench-chooser` has no button named "Workflow"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the board shows in the workflow tab, not above the transcript"`

#### Scenario: A saved Workflow tab is kept for workflow threads only and cannot be closed

- **WHEN** `decodeTaskWorkbenchTemplate` gets a saved layout with the tools `changes` and `workflow` and the selection `workflow`; `withWorkflowTab` gets that layout with `workflowThread` true, and then false; `effectiveWorkbenchView` gets the default layout from `initialWorkbenchView` three times: with `workflowThread` true and `hasSavedLayout` false, with `workflowThread` true and `hasSavedLayout` true, and with `workflowThread` false and `hasSavedLayout` false; `reduceWorkbench` gets a `close-tool` action for `workflow` on the decoded layout, and an `activate-tool` action for `workflow` on the default layout
- **THEN** the decoded layout has the tools [changes, workflow] and the selection `workflow`
- **AND** with true the tools are [workflow, changes] and the selection is still `workflow`; with false the tools are [changes] and the selection is `changes`
- **AND** `effectiveWorkbenchView` returns, in order: a hidden layout with the tools [workflow, changes] and the selection `workflow`; a hidden layout with the tools [workflow, changes] and the selection `changes`; and the default layout object itself
- **AND** the `close-tool` action returns the same layout object
- **AND** the `activate-tool` action returns a visible layout with the tools [changes, workflow] and the selection `workflow`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workbench-state.spec.ts -g "a saved workflow tab is kept for workflow threads only and cannot be closed"`

### Requirement: A workflow thread's sidebar row shows the epic's progress

A workflow thread's sidebar row SHALL show the subtitle "<merged> of <total> merged", then " - <n> needs you", " - <n> failed", " - <n> running" for each n above zero, counted like the board summary. It SHALL update live, end in an ellipsis instead of wrapping, and give its full text as tooltip and accessible description. No other row SHALL show it.

#### Scenario: Progress counts and subtitle text

- **WHEN** `workflowCounts` and `workflowProgressText` get a workflow with seven subtasks: two merged, one running whose lead has an open confirm card, one running whose lead has no open card, one failed and two waiting; and then a workflow with three waiting subtasks
- **THEN** the first counts are total 7, merged 2, needs you 1, failed 1 and running 1, and the text is "2 of 7 merged - 1 needs you - 1 failed - 1 running"
- **AND** the second text is "0 of 3 merged"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-progress.spec.ts -g "progress counts and subtitle text"`

#### Scenario: The sidebar row shows workflow progress and updates live

- **WHEN** the workflow from "The board shows in the Workflow tab, not above the transcript" has started the leads of TASK-1.2 and TASK-1.3, and TASK-1.2's card is open; the user selects the "Epic workflow" row and clicks "Toggle side panel"; then creates and selects the Local thread "Plain thread"; then TASK-1.3's lead state becomes stage done and the runner runs; then the user selects the "Epic workflow" row again
- **THEN** in the Workflow tab, `workflow-summary` first reads "1 of 4 done", "1 needs you" and "1 running", and contains no "failed"
- **AND** the sidebar holds exactly one `workflow-progress` element, inside the "Epic workflow" row, and it reads "1 of 4 merged - 1 needs you - 1 running"
- **AND** its `title` attribute is that text, and the row's `.session-row__select` button has that text as its accessible description
- **AND** at the default sidebar width its `scrollWidth` is greater than its `clientWidth`, its computed `text-overflow` is "ellipsis", and its height is less than twice its computed font size
- **AND** after the runner runs, while "Plain thread" is still selected, it reads "2 of 4 merged - 1 needs you - 1 running"
- **AND** after the user selects the "Epic workflow" row again, the Workflow tab is selected and `workflow-summary` reads "2 of 4 done", "1 needs you" and "1 running", and contains no "failed"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the sidebar row shows workflow progress and updates live"`

## MODIFIED Requirements

### Requirement: One approval starts an epic workflow

pi-gui SHALL offer threads the tool `propose_epic_plan` (parent task, concurrency, and edges between Backlog.md subtasks). It SHALL refuse an invalid plan without a card. In a thread that already runs a workflow it SHALL refuse and name `update_epic_plan`. A valid plan SHALL show one confirm card with the graph and the concurrency. On approval the thread SHALL become the epic's workflow thread, with a "Workflow" badge. Without approval nothing SHALL be stored.

#### Scenario: The plan card makes the thread a workflow thread

- **WHEN** in the desktop app a project with OpenSpec and a backlog has the parent task TASK-1 with subtasks TASK-1.1 (status Done), TASK-1.2 and TASK-1.3, and a scripted model in a Local thread calls `propose_epic_plan` with the edge "TASK-1.3 waits on TASK-1.2" and concurrency 2
- **THEN** a card titled "Run TASK-1 as a workflow?" shows exactly two table rows: one for TASK-1.2 with "-" in that row's last cell, and one for TASK-1.3 with "TASK-1.2" in that row's last cell; it also shows TASK-1.1 as done, and "Concurrency: 2"
- **AND** after the user confirms, that thread's sidebar row contains a `.session-row__workflow` badge reading "Workflow", no other row contains one, and after the user opens the side panel's Workflow tab it shows the board with the heading "Workflow: TASK-1"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the plan card makes the thread a workflow thread"`

#### Scenario: Plans that are refused or declined store nothing

- **WHEN** the tool runs with a fake Backlog.md list and a fake card, once each with: an edge waiting on TASK-9, which is not a subtask; edges where TASK-1.2 and TASK-1.3 wait on each other; concurrency 0; a valid plan in a thread that already has a workflow; and a valid plan that the user declines on the card
- **THEN** the first four replies name the problem and show no card, the fourth reply also contains "update_epic_plan", the fifth reply says the user did not approve, and afterwards the workflow store holds only the workflow the test saved before the fourth case
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "plans that are refused or declined store nothing"`

### Requirement: A thread in a task worktree runs its project's epic

When `propose_epic_plan` runs in a thread whose workspace is a worktree of a project, pi-gui SHALL read the backlog of the project's primary checkout. The workflow's project SHALL be that primary checkout: each lead SHALL start in a new worktree of the project, next to the project's other worktrees, branched from the newest commit of the base branch on `origin`. The calling thread SHALL be the workflow thread.

#### Scenario: A task worktree thread runs its project's epic as a workflow

- **WHEN** in the project from "The plan card makes the thread a workflow thread", the primary checkout has an uncommitted change that renames TASK-1.2 to "Second in the primary checkout", the user starts a Worktree thread with the prompt "Run TASK-1 as a workflow", the scripted model calls `propose_epic_plan` with the plan from that scenario, and the user confirms the card
- **THEN** the new worktree's backlog still names TASK-1.2 "Second", and the card "Run TASK-1 as a workflow?" shows two table rows and lists "TASK-1.2: Second in the primary checkout" and "TASK-1.3: Third"; after the confirm and after the user opens the side panel's Workflow tab, it shows the heading "Workflow: TASK-1"
- **AND** the app state holds exactly one workflow, and its thread is the Worktree thread
- **AND** TASK-1.2's lead runs in a new worktree whose root workspace is the project's primary checkout, whose folder sits in the same parent folder as the calling thread's worktree, and whose `HEAD` equals the newest commit on the origin's base branch
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a task worktree thread runs its project's epic as a workflow"`
