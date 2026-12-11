## MODIFIED Requirements

### Requirement: One approval starts an epic workflow

pi-gui SHALL offer threads the tool `propose_epic_plan` (parent task, concurrency, and edges between Backlog.md subtasks). It SHALL refuse an invalid plan without a card. In a thread that already runs a workflow it SHALL refuse and name `update_epic_plan`. A valid plan SHALL show one confirm card with the graph and the concurrency. On approval the thread SHALL become the epic's workflow thread, with a "Workflow" badge. Without approval nothing SHALL be stored.

#### Scenario: The plan card makes the thread a workflow thread

- **WHEN** in the desktop app a project with OpenSpec and a backlog has the parent task TASK-1 with subtasks TASK-1.1 (status Done), TASK-1.2 and TASK-1.3, and a scripted model in a Local thread calls `propose_epic_plan` with the edge "TASK-1.3 waits on TASK-1.2" and concurrency 2
- **THEN** a card titled "Run TASK-1 as a workflow?" shows exactly two table rows: one for TASK-1.2 with "-" in that row's last cell, and one for TASK-1.3 with "TASK-1.2" in that row's last cell; it also shows TASK-1.1 as done, and "Concurrency: 2"
- **AND** after the user confirms, that thread's sidebar row contains a `.session-row__workflow` badge reading "Workflow", no other row contains one, and the thread view shows the board with the heading "Workflow: TASK-1"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the plan card makes the thread a workflow thread"`

#### Scenario: Plans that are refused or declined store nothing

- **WHEN** the tool runs with a fake Backlog.md list and a fake card, once each with: an edge waiting on TASK-9, which is not a subtask; edges where TASK-1.2 and TASK-1.3 wait on each other; concurrency 0; a valid plan in a thread that already has a workflow; and a valid plan that the user declines on the card
- **THEN** the first four replies name the problem and show no card, the fourth reply also contains "update_epic_plan", the fifth reply says the user did not approve, and afterwards the workflow store holds only the workflow the test saved before the fourth case
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "plans that are refused or declined store nothing"`

### Requirement: Plain code decides when a subtask starts

Pure functions SHALL decide starts and results. A subtask SHALL start only when it has no lead, every dependency is merged, and the workflow thread is not archived. At most `concurrency` subtasks SHALL run, in ordinal order. A lead at done is merged unless its outcome is closed, which is failed. A lead that cannot start is failed. A saved merged result SHALL never change. A saved failed result SHALL become merged when its lead is at done and not closed. Results SHALL be saved.

#### Scenario: Start and wait decisions

- **WHEN** the start function is given: a subtask whose dependency is running; a subtask whose dependency is merged; a subtask whose dependency failed; a subtask whose dependency was done in Backlog.md before the run; four startable subtasks with concurrency 3 and one subtask already running; and a startable subtask in a workflow whose thread is archived
- **THEN** it starts, in order: none; that subtask; none; that subtask; the two startable subtasks with the lowest ordinals; none
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-scheduler.spec.ts -g "start and wait decisions"`

#### Scenario: A subtask's result comes from its lead's task state

- **WHEN** the result function is given, for a subtask saved as running: a lead task state at stage monitor, at stage done with no outcome, at stage done with outcome closed, and at stage done with outcome completed; for a subtask saved as merged: no task state, and a task state at stage done with outcome closed; for a subtask saved as failed: a task state at stage done with outcome completed, a task state at stage done with no outcome, a task state at stage discuss, and no task state
- **THEN** the results are, in order: running, merged, failed, merged, merged, merged, merged, merged, failed, failed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-scheduler.spec.ts -g "a subtask's result comes from its lead's task state"`

#### Scenario: A completed subtask counts as merged, also in a record saved before

- **WHEN** the runner runs once over a workflow with concurrency 3 in which TASK-1.2 is saved running and its lead's task state is at done with outcome completed and reason "already on the base", TASK-1.3 is saved failed with a lead whose task state is at done with outcome completed, TASK-1.4 waits on TASK-1.2, and TASK-1.5 waits on TASK-1.3
- **THEN** TASK-1.2 and TASK-1.3 are saved merged, TASK-1.4 and TASK-1.5 each have a lead, and the workflow thread got exactly two messages
- **AND** one message contains "TASK-1.2", "without a merge", "already on the base" and "TASK-1.4"; the other contains "TASK-1.3", "without a merge" and "TASK-1.5"; neither contains "ask_user"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a completed subtask counts as merged, also in a record saved before"`

### Requirement: The workflow board shows each subtask's state

The workflow thread's view SHALL show one row per subtask with its backlog ID, title and status: "Done" when merged, "Failed" when failed, "Needs you" when started and its lead has an open card or question, and "Running" when started otherwise. A subtask not started SHALL read "Blocked: <IDs> ended without a merge" when dependencies failed, else "Waiting on <IDs>". Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open question; then the question is answered, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.1 "Done", TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed", TASK-1.3 reads "Blocked: TASK-1.2 ended without a merge" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`

## ADDED Requirements

### Requirement: The workflow thread is told when a subtask ends without a merge

When the runner saves a subtask as failed, or as merged because its lead ended with outcome completed, it SHALL send the workflow thread one message. It names the subtask, how it ended, the reason or error, and the subtasks waiting on it. For a failed subtask it says they stay blocked, to ask the user with `ask_user` first, and names `update_epic_plan`. Each ending SHALL send one message, also across restarts. Messages to one thread SHALL go one at a time, none waiting for a run to end.

#### Scenario: A failed subtask wakes the workflow thread once

- **WHEN** a workflow with concurrency 3 has: TASK-1.2 saved running, whose lead's task state is at done with outcome closed and reason "fixed elsewhere"; TASK-1.3 saved running with no lead, as after a restart during its start; TASK-1.4 waiting, whose lead start throws "no worktree"; TASK-1.5 waiting, whose lead starts but whose first message fails with "session closed"; and TASK-1.6 waiting on TASK-1.2; the fake workflow thread takes each message 20 ms after it is sent; and the runner runs once, then once more, then a new runner over the saved records runs once
- **THEN** after the first run TASK-1.2, TASK-1.3, TASK-1.4 and TASK-1.5 are saved failed, TASK-1.5 keeps its lead, and TASK-1.6 has no lead
- **AND** after all three runs the workflow thread got exactly four messages, and none was sent before the one before it was taken; the one about TASK-1.2 contains "without a merge", "closed", "fixed elsewhere", "TASK-1.6", "ask_user" and "update_epic_plan"; the one about TASK-1.3 contains "pi-gui stopped while starting this lead"; the one about TASK-1.4 contains "no worktree"; the one about TASK-1.5 contains "could not start" and "session closed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a failed subtask wakes the workflow thread once"`

### Requirement: The runner does not wait for a lead's first run

The runner SHALL put each message to a lead or the workflow thread on that thread's queue, also when it is idle, and wait only until it is queued, never for a run; an idle thread starts it. The lead SHALL be saved on the subtask only after its first message is queued. If that fails, the subtask SHALL be saved failed with its lead and the workflow thread told. A subtask cut off by a restart before its lead was saved SHALL fail as a cut-off start, with no second lead.

#### Scenario: A workflow message is queued, also on an idle thread

- **WHEN** the conversation owner delivers a message with `alwaysQueue` to an idle fake thread whose `sendUserMessage` never resolves; and once more to an idle fake thread whose `replaceQueuedMessages` fails with "session closed"
- **THEN** the first delivery resolves, `replaceQueuedMessages` got a list whose last entry has that text and mode followUp, and `sendUserMessage` was never called
- **AND** the second delivery rejects with an error that contains "session closed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-delivery.spec.ts -g "a workflow message is queued, also on an idle thread"`

#### Scenario: A lead cut off before it has its first message fails after a restart

- **WHEN** a runner starts TASK-1.2's lead and the first message to that lead never returns, and while it waits a new runner over the saved records runs once
- **THEN** while the message waits, TASK-1.2 is saved running with no lead
- **AND** the new runner saves TASK-1.2 failed with an error that contains "pi-gui stopped while starting this lead", the lead was started exactly once, and the workflow thread got exactly one message, about TASK-1.2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a lead cut off before it has its first message fails after a restart"`

### Requirement: The workflow thread changes its plan after the user approves

pi-gui SHALL offer the tool `update_epic_plan`. Its description SHALL say to ask the user with `ask_user` first. After the user confirms one card, it SHALL change the calling thread's workflow: count failed subtasks as done, drop waiting ones, and replace the edges of subtasks not started. Merged and running subtasks SHALL keep their state. A refused or declined change, or one where a subtask's status changed while the card was open, SHALL change nothing.

#### Scenario: An approved plan change is saved

- **WHEN** a workflow of TASK-1 has TASK-1.1 merged, TASK-1.2 failed with a lead and an error, TASK-1.3 failed with an error, TASK-1.4 waiting on TASK-1.2, TASK-1.5 waiting on TASK-1.4, TASK-1.6 waiting, and TASK-1.7 running; and `update_epic_plan` is called in its thread with `satisfied` TASK-1.2, `drop` TASK-1.6 and the edges "TASK-1.4 waits on TASK-1.2" and "TASK-1.5 waits on TASK-1.3", and the user confirms the card
- **THEN** the tool's description contains "ask_user", the card is titled "Change the TASK-1 workflow?" and contains "Count as done: TASK-1.2" and "Drop: TASK-1.6", and the reply says the user approved the change
- **AND** the saved workflow has TASK-1.2 merged with its lead kept and no error, no TASK-1.6, TASK-1.4 waiting on TASK-1.2 only, TASK-1.5 waiting on TASK-1.3 only, and TASK-1.1, TASK-1.3 and TASK-1.7 unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "an approved plan change is saved"`

#### Scenario: Plan changes that are refused, declined or out of date change nothing

- **WHEN** `update_epic_plan` runs with a fake card, once each with: a thread that has no workflow; `satisfied` naming a waiting subtask; `drop` naming a running subtask; an edge whose waiting subtask is running; edges that form a cycle; a valid change the user declines; and a change with an empty list of edges, so the card shows no dependency for TASK-1.4 and TASK-1.5, where TASK-1.5 starts running while the card is open and the user then confirms
- **THEN** the first five replies name the subtask, where there is one, and the problem, and show no card; the sixth says the user did not approve; the seventh says that nothing was changed
- **AND** afterwards the saved workflow is exactly as it was before the first call, apart from TASK-1.5 being running, so TASK-1.4 still waits on TASK-1.2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "plan changes that are refused, declined or out of date change nothing"`
