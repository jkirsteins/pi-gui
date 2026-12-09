## ADDED Requirements

### Requirement: One approval starts an epic workflow

pi-gui SHALL offer threads the tool `propose_epic_plan` (parent task, concurrency, and edges between its Backlog.md subtasks, each of kind design or order). It SHALL refuse an invalid plan without a card. For a valid plan it SHALL show one confirm card with the graph, the edge kinds and the concurrency. On approval the thread SHALL become the epic's workflow thread, marked with a "Workflow" badge. Without approval nothing SHALL be stored.

#### Scenario: The plan card makes the thread a workflow thread

- **WHEN** in the desktop app a project with OpenSpec and a backlog has the parent task TASK-1 with subtasks TASK-1.1 (status Done), TASK-1.2 and TASK-1.3, and a scripted model in a Local thread calls `propose_epic_plan` with the edge "TASK-1.3 waits on TASK-1.2, kind design" and concurrency 2
- **THEN** a card titled "Run TASK-1 as a workflow?" shows rows for TASK-1.2 and TASK-1.3, the text "TASK-1.2 (design dependency)" in the TASK-1.3 row, TASK-1.1 as done, and "Concurrency: 2"
- **AND** after the user confirms, that thread's sidebar row contains a `.session-row__workflow` badge reading "Workflow", no other row contains one, and the thread view shows the board with the heading "Workflow: TASK-1"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the plan card makes the thread a workflow thread"`

#### Scenario: Plans that are refused or declined store nothing

- **WHEN** the tool runs with a fake Backlog.md list and a fake card, once each with: an edge waiting on TASK-9, which is not a subtask; edges where TASK-1.2 and TASK-1.3 wait on each other; concurrency 0; a valid plan in a thread that already has a workflow; and a valid plan that the user declines on the card
- **THEN** the first four replies name the problem and show no card, the fifth reply says the user did not approve, and afterwards the workflow store holds only the workflow the test saved before the fourth case
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "plans that are refused or declined store nothing"`

### Requirement: Plain code decides when a subtask starts

Pure functions SHALL decide starts and results. A subtask SHALL start only when it has no lead, its design dependencies are merged, no dependency failed, and the workflow thread is not archived; order-only dependencies SHALL NOT delay it. At most `concurrency` subtasks SHALL run, started in ordinal order. A subtask is merged when it was done in Backlog.md at approval or its lead is at done with no outcome, and failed when its lead is at done with an outcome. Results SHALL be saved.

#### Scenario: Start and wait decisions

- **WHEN** the start function is given: a subtask whose design dependency is running; a subtask whose design dependency is merged; a subtask whose only dependency is order-only and running; a subtask whose order-only dependency failed; a subtask whose dependency was done in Backlog.md before the run; four startable subtasks with concurrency 3 and one subtask already running; and a startable subtask in a workflow whose thread is archived
- **THEN** it starts, in order: none; that subtask; that subtask; none; that subtask; the two startable subtasks with the lowest ordinals; none
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-scheduler.spec.ts -g "start and wait decisions"`

#### Scenario: A subtask's result comes from its lead's task state

- **WHEN** the result function is given a lead task state at stage monitor, at stage done with no outcome, at stage done with outcome closed, at stage done with outcome completed, and no task state file for a subtask whose saved result is merged
- **THEN** the results are, in order: running, merged, failed, failed, merged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-scheduler.spec.ts -g "a subtask's result comes from its lead's task state"`

### Requirement: Each started subtask runs as a normal task lead

The runner SHALL start each subtask as a thread with no parent thread in a new worktree of the project branched from `origin/<base>` (the lifecycle base), so the lifecycle makes it the lead. Its first message SHALL name the subtask's backlog ID. A subtask SHALL never get a second lead, also across restarts. The runner SHALL run at app start, after a plan approval and every 60 seconds. Each lead SHALL nest under its workflow thread in the sidebar.

#### Scenario: Leads start in their own worktrees and nest under the workflow

- **WHEN** the plan from "The plan card makes the thread a workflow thread" is approved in a project whose `origin` remote has the base branch
- **THEN** TASK-1.2 gets one new thread whose workspace is a new worktree of the project with `HEAD` equal to `origin/<base>`, whose worktree has `.pi/task/state.json` with stage discuss, whose first user message contains "TASK-1.2", and whose sidebar row has `data-parent-thread` equal to the workflow thread's key
- **AND** TASK-1.1 and TASK-1.3 have no thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "leads start in their own worktrees and nest under the workflow"`

#### Scenario: Dependents start after the merge, also after a restart

- **WHEN** after that, TASK-1.2's lead worktree gets `.pi/task/state.json` with stage done and no outcome, the app is closed and launched again with the same user data, and the runner runs
- **THEN** TASK-1.3 has one lead thread nested under the workflow thread, and TASK-1.2 still has exactly one lead thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "dependents start after the merge, also after a restart"`

### Requirement: The workflow board shows each subtask's state

The workflow thread's view SHALL show a board with one row per subtask: its backlog ID, title and status. The status SHALL be "Done" for a merged subtask, "Failed" for a failed one, "Needs you" for a started one whose lead has an open card or question, "Running" for another started one, and "Waiting on <IDs>" for one not started, naming the dependencies that keep it from starting. Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open question; then the question is answered, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.1 "Done", TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed" and TASK-1.3 still reads "Waiting on TASK-1.2" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`

### Requirement: Ready designs are approved as a batch

The board SHALL list, under "Designs ready for approval", every lead of the workflow that has an open confirm card whose title starts with the lifecycle's "Approve design: " prefix, with that card's message. A button "Approve <N> designs" SHALL answer exactly the listed cards as confirmed, each through its own lead's card, and SHALL leave every other card open.

#### Scenario: One click approves every listed design and nothing else

- **WHEN** a workflow has three running leads, two of them have an open confirm card titled "Approve design: A" and "Approve design: B", and the third has an open confirm card titled "Merge it?"
- **THEN** the board lists A and B with their messages and a button "Approve 2 designs"
- **AND** after the user clicks it, the A and B leads have no open card, and the third lead's "Merge it?" card is still open
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "one click approves every listed design and nothing else"`

### Requirement: An order-only dependency holds only the build

The runner SHALL list a lead's unmerged order-only dependencies in `.pi/task/build-waits.json`. When none are left, it SHALL empty the list, fast-forward the worktree to `origin/<base>` and message the lead once. While the list is not empty, `set_stage` into build SHALL save the approved fingerprint and keep the stage at design. When the saved fingerprint equals the current one, `set_stage` into build SHALL skip the design check and the card.

#### Scenario: The lifecycle keeps an approved design waiting

- **WHEN** a lead in design with a valid change calls `set_stage` with stage build while `.pi/task/build-waits.json` lists TASK-1.2, and the user approves the card; then calls it again after the list is emptied; then, in a second task set up the same way, a delta spec is edited after the approval and the list is emptied before the second call
- **THEN** after the first call the stage is design, the state's `approvedSpec` equals the specs' fingerprint, and the reply names TASK-1.2; the second call moves the task to build without a card or a design check
- **AND** in the second task the second call shows the card again
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-build-wait.test.ts "an approved design waits for its order-only dependencies"`

#### Scenario: The runner writes and releases the build hold

- **WHEN** the runner starts a lead for a subtask with an order-only dependency that is running, using a temporary repository with an `origin` remote; then the dependency's commit is pushed to `origin/<base>`, the dependency is marked merged, and the runner runs twice
- **THEN** right after the start the lead's `.pi/task/build-waits.json` lists the dependency
- **AND** after the first run the file lists nothing, the worktree's `HEAD` equals `origin/<base>`, and the lead got one message that names the dependency; the second run sends no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-build-waits.spec.ts -g "the runner writes and releases the build hold"`
