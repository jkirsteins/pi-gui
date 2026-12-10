# epic-workflow Specification

## Purpose

Run a Backlog.md parent task (an epic) from one place. One approved plan makes a thread the epic's workflow thread. Plain code then starts a normal task lead for each subtask once every subtask it waits on is merged, shows each subtask's state on a board, and lets the user approve ready designs as a batch.

## Requirements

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

### Requirement: Each started subtask runs as a normal task lead

The runner SHALL start each subtask as a thread with no parent thread in a new worktree of the project branched from the newest commit of the base branch on `origin` (the lifecycle base), so the lifecycle makes it the lead. Its first message SHALL name the subtask's backlog ID. A subtask SHALL never get a second lead, also across restarts. The runner SHALL run at app start, after a plan approval and every 60 seconds. Each lead SHALL nest under its workflow thread in the sidebar.

#### Scenario: Leads start in their own worktrees and nest under the workflow

- **WHEN** the plan from "The plan card makes the thread a workflow thread" is approved in a project whose base branch on `origin` has a newer commit than the primary checkout
- **THEN** TASK-1.2 gets one new thread whose workspace is a new worktree of the project with `HEAD` equal to that newest commit on the origin's base branch, whose worktree has `.pi/task/state.json` with stage discuss, whose first user message contains "TASK-1.2", and whose sidebar row has `data-parent-thread` equal to the workflow thread's key
- **AND** TASK-1.1 and TASK-1.3 have no thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "leads start in their own worktrees and nest under the workflow"`

#### Scenario: Dependents start after the merge, also after a restart

- **WHEN** after that, TASK-1.2's lead worktree gets `.pi/task/state.json` with stage done and no outcome, the app is closed and launched again with the same user data, and the runner runs
- **THEN** TASK-1.3 has one lead thread nested under the workflow thread, and TASK-1.2 still has exactly one lead thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "dependents start after the merge, also after a restart"`

### Requirement: The workflow board shows each subtask's state

The board SHALL show one row per subtask: a status icon, backlog ID, title and status text. The text SHALL be "Done" (merged), "Failed", "Needs you" (lead has an open card or question), "Running", "Ready - queued" (not started, every dependency merged), or "Waiting on <IDs>" naming only direct unmerged blockers not named in its step header ("Waiting" when none remain). A subtask not started whose dependencies failed SHALL read "Blocked: <IDs> ended without a merge". Rows and icons SHALL carry the status. Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open question; then the question is answered, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed", TASK-1.3 reads "Blocked: TASK-1.2 ended without a merge" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`

### Requirement: Ready designs are approved as a batch

The board SHALL list, under "Designs ready for approval", every lead of the workflow that has an open confirm card whose title starts with the lifecycle's "Approve design: " prefix, with that card's message. A button "Approve <N> designs" SHALL answer exactly the listed cards as confirmed, each through its own lead's card, and SHALL leave every other card open.

#### Scenario: One click approves every listed design and nothing else

- **WHEN** a workflow has three running leads, two of them have an open confirm card titled "Approve design: A" and "Approve design: B", and the third has an open confirm card titled "Merge it?"
- **THEN** the board lists A and B with their messages and a button "Approve 2 designs"
- **AND** after the user clicks it, the A and B leads' cards are answered as confirmed and closed, and the third lead's "Merge it?" card is still open and unanswered
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "one click approves every listed design and nothing else"`

### Requirement: A thread gets at most one workflow, also from parallel calls

When `propose_epic_plan` runs twice at once in one thread and the user confirms both cards, pi-gui SHALL save exactly one workflow for that thread. The other call SHALL reply that the thread already runs a workflow. This SHALL hold when the tool runs in a pi runtime process apart from Electron's main process.

#### Scenario: Two parallel plan calls in one thread save one workflow

- **WHEN** in the desktop app, in the project from "The plan card makes the thread a workflow thread", a scripted model answers "Run TASK-1 as a workflow" with one reply that holds two `propose_epic_plan` calls for TASK-1, so that two cards titled "Run TASK-1 as a workflow?" are open in that thread at the same time, and both cards are confirmed in one step
- **THEN** exactly one of the two tool results says "The user approved the plan" and the other says "already runs a workflow"
- **AND** the app state holds exactly one workflow, and exactly one sidebar row has a `.session-row__workflow` badge
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "two parallel plan calls in one thread save one workflow"`

### Requirement: A thread in a task worktree runs its project's epic

When `propose_epic_plan` runs in a thread whose workspace is a worktree of a project, pi-gui SHALL read the backlog of the project's primary checkout. The workflow's project SHALL be that primary checkout: each lead SHALL start in a new worktree of the project, next to the project's other worktrees, branched from the newest commit of the base branch on `origin`. The calling thread SHALL be the workflow thread.

#### Scenario: A task worktree thread runs its project's epic as a workflow

- **WHEN** in the project from "The plan card makes the thread a workflow thread", the primary checkout has an uncommitted change that renames TASK-1.2 to "Second in the primary checkout", the user starts a Worktree thread with the prompt "Run TASK-1 as a workflow", the scripted model calls `propose_epic_plan` with the plan from that scenario, and the user confirms the card
- **THEN** the new worktree's backlog still names TASK-1.2 "Second", and the card "Run TASK-1 as a workflow?" shows two table rows and lists "TASK-1.2: Second in the primary checkout" and "TASK-1.3: Third"; after the confirm the thread view shows the heading "Workflow: TASK-1"
- **AND** the app state holds exactly one workflow, and its thread is the Worktree thread
- **AND** TASK-1.2's lead runs in a new worktree whose root workspace is the project's primary checkout, whose folder sits in the same parent folder as the calling thread's worktree, and whose `HEAD` equals the newest commit on the origin's base branch
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a task worktree thread runs its project's epic as a workflow"`

### Requirement: The board groups subtasks into steps by dependency order

The board SHALL group subtasks into numbered steps. A subtask SHALL be in Step 1 if it waits on nothing, else in the step after the latest step of what it waits on. Rows in a step SHALL be in ordinal order. A line SHALL join each step marker to the next. Each step header SHALL be a button with `aria-expanded` showing "Step <N>", "<K> of <M> done", a progress bar, and "after <IDs>" for blockers shared by 2+ waiting rows. A fully merged step SHALL show a check in its marker and start collapsed.

#### Scenario: Step, blocker and relation logic

- **WHEN** the order functions get these subtasks (ID, ordinal, waits on, status): TASK-1, 1, none, merged; TASK-2, 5, TASK-1, running; TASK-3, 3, TASK-1 and TASK-2, waiting; TASK-4, 4, TASK-2 and TASK-3, waiting; TASK-5, 2, TASK-1, waiting; TASK-6, 6, TASK-2, waiting; TASK-7, 7, TASK-6, merged; TASK-8, 8, TASK-6 and TASK-7, waiting
- **THEN** `workflowSteps` returns the IDs [[TASK-1], [TASK-5, TASK-2], [TASK-3, TASK-6], [TASK-4, TASK-7], [TASK-8]]
- **AND** `directBlockers` returns [TASK-2] for TASK-3, [TASK-3] for TASK-4, [TASK-6] for TASK-8 and [] for TASK-5
- **AND** `isQueued` is true for TASK-5 and false for TASK-2, TASK-3 and TASK-1
- **AND** `sharedBlockers` returns [TASK-2] for the third step and [] for the fourth step
- **AND** `relatedTasks("TASK-3")` returns upstream {TASK-1, TASK-2} and downstream {TASK-4}
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-order.spec.ts -g "step, blocker and relation logic"`

#### Scenario: Invalid stored graphs do not throw

- **WHEN** the order functions get these stored subtasks (ID, ordinal, waits on, status): TASK-1, 1, TASK-9 (not a subtask), waiting; TASK-2, 2, TASK-3, waiting; TASK-3, 3, TASK-2, waiting
- **THEN** `workflowSteps` returns the IDs [[TASK-1, TASK-3], [TASK-2]] without throwing
- **AND** `directBlockers` returns [TASK-9] for TASK-1, [TASK-3] for TASK-2 and [TASK-2] for TASK-3, and `isQueued` is false for all three
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-order.spec.ts -g "invalid stored graphs do not throw"`

#### Scenario: Step toggles belong to one workflow

- **WHEN** in the project from "Board steps" two Local threads started from New thread each run TASK-1 as a workflow, the user opens the first workflow thread and collapses its Step 2, then opens the second workflow thread from the sidebar
- **THEN** the first workflow's Step 2 toggle had `aria-expanded="false"`, and the second workflow's Step 2 toggle has `aria-expanded="true"` and its Step 1 toggle has `aria-expanded="false"`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "step toggles belong to one workflow"`

#### Scenario: Board steps

- **WHEN** in the desktop app the epic TASK-1 has subtasks TASK-1.1 (Done), TASK-1.2, TASK-1.3, TASK-1.4, TASK-1.5 and TASK-1.6 in that ordinal order, the scripted model proposes concurrency 1 with the edges TASK-1.2 and TASK-1.4 wait on TASK-1.1, TASK-1.3 and TASK-1.6 wait on TASK-1.2, and TASK-1.5 waits on TASK-1.2 and TASK-1.3, the user starts a Local thread from New thread with the prompt "Run TASK-1 as a workflow", the user confirms, and TASK-1.2's lead has started
- **THEN** the board has four `workflow-step` elements; Step 1 has `data-complete="true"`, its toggle has `aria-expanded="false"` and reads "1 of 1 done", and no TASK-1.1 row is shown
- **AND** Step 1's `workflow-step-marker` holds a visible check icon (`data-icon="check"`) and no number; the markers of Steps 2 to 4 read "2", "3" and "4" and hold no check icon
- **AND** Steps 1 to 3 each hold one visible `workflow-step-line` and Step 4 holds none; Step 1's line has `data-complete="true"` and Step 2's has `data-complete="false"`
- **AND** each step toggle holds exactly one `progressbar` role element with `aria-valuemax` equal to the step's subtask count and `aria-valuenow` equal to its merged count: 1/1, 0/2, 0/2, 0/1
- **AND** Step 3's toggle reads "after TASK-1.2" and "0 of 2 done"; no other toggle contains "after"
- **AND** the rows read TASK-1.2 "Running", TASK-1.4 "Ready - queued", TASK-1.3 "Waiting", TASK-1.6 "Waiting" and TASK-1.5 "Waiting on TASK-1.3", and each row has `data-status` running, queued, waiting, waiting and waiting
- **AND** every listed row's `workflow-status` text is visible
- **AND** each of these rows holds exactly one visible `workflow-status-icon` whose `data-icon` equals the row's `data-status`, placed before the row's visible `workflow-status` text
- **AND** after the user clicks the Step 1 toggle, it has `aria-expanded="true"`, the TASK-1.1 row reads "Done" and holds a visible `workflow-status-icon` with `data-icon="done"`
- **AND** after Step 1 is expanded, the rows of Steps 1 to 4 are [TASK-1.1], [TASK-1.2, TASK-1.4], [TASK-1.3, TASK-1.6] and [TASK-1.5]
- **AND** with the board 260 px wide, Step 3's "after TASK-1.2" hint is visible inside its toggle, and the toggle ends above the TASK-1.3 row
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board steps"`

### Requirement: The board summarises progress and calls out what needs the user

The board SHALL show a summary: "<merged> of <total> done" with a progress bar, "<n> needs you", "<n> running" and "<n> failed" when n is not zero, and "<r> of <concurrency> slots in use" (r counts running subtasks). It SHALL show a banner entry "<ID> failed - <title>" per failed subtask and "<ID> needs you - <title>" per needs-you subtask. Clicking an entry SHALL open that subtask's lead thread.

#### Scenario: Board summary and attention banner

- **WHEN** the workflow from "Board steps", in a Local thread started from New thread, is shown; then TASK-1.2's lead gets an open question; then the user clicks the banner entry for TASK-1.2 and goes back to the workflow thread; then TASK-1.2's lead state becomes stage done with outcome closed and the runner runs
- **THEN** the summary first reads "1 of 6 done", "1 running" and "1 of 1 slots in use", contains neither "needs you" nor "failed", and no banner entry is shown
- **AND** the summary holds one `progressbar` role element with `aria-valuenow="1"` and `aria-valuemax="6"`
- **AND** then the summary reads "1 needs you" and not "running", and the only banner entry reads "TASK-1.2 needs you - Second"; the TASK-1.2 row has `data-status="needs-you"` and a visible `workflow-status-icon` with `data-icon="needs-you"`
- **AND** the click makes TASK-1.2's lead thread the selected thread
- **AND** finally the summary reads "1 failed", and the only banner entry reads "TASK-1.2 failed - Second"; the TASK-1.2 row has `data-status="failed"` and a visible `workflow-status-icon` with `data-icon="failed"`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board summary and attention banner"`

### Requirement: Hover or focus shows a subtask's related rows

While the pointer is over a row or a row has keyboard focus, every shown row SHALL carry `data-relation`: `self` for that row, `upstream` for a subtask it waits on directly or transitively, `downstream` for a subtask that waits on it directly or transitively, and `other` for the rest. The `other` rows SHALL be dimmed. When no row is hovered or focused, no row SHALL carry `data-relation`.

#### Scenario: Board highlights related rows

- **WHEN** the workflow from "Board steps" is shown; then the pointer moves over the TASK-1.3 row; then the pointer moves to the board heading; then the user focuses the Step 4 toggle and presses Tab; then the pointer moves over the TASK-1.3 row and then to the board heading
- **THEN** first TASK-1.3 has `data-relation="self"`, TASK-1.2 has `upstream`, TASK-1.5 has `downstream`, and TASK-1.4 and TASK-1.6 have `other`; the computed `opacity` of TASK-1.4 and TASK-1.6 becomes below 0.6 (polled, so a transition may finish), and that of TASK-1.3, TASK-1.2 and TASK-1.5 is "1"
- **AND** then no row has `data-relation`, and the computed `opacity` of TASK-1.4 and TASK-1.6 becomes "1" (polled)
- **AND** the Tab moves keyboard focus to the TASK-1.5 row
- **AND** then TASK-1.5 has `self`, TASK-1.2 and TASK-1.3 have `upstream`, and TASK-1.4 and TASK-1.6 have `other`; the computed `opacity` of TASK-1.4 and TASK-1.6 becomes below 0.6 (polled), and that of TASK-1.5, TASK-1.2 and TASK-1.3 is "1"
- **AND** finally TASK-1.5 still has keyboard focus and `data-relation="self"`, and TASK-1.4 and TASK-1.6 have `other`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board highlights related rows"`

#### Scenario: Highlight clears when its row's step collapses

- **WHEN** the workflow from "Board steps" is shown; the user focuses the Step 2 toggle, presses Tab and moves the pointer over the TASK-1.2 row; then TASK-1.2, TASK-1.3 and TASK-1.4 merge one after another, so Step 2 is complete and collapses; then the pointer moves to the board heading; then the user clicks the Step 2 toggle
- **THEN** the TASK-1.2 row first has keyboard focus and `data-relation="self"`
- **AND** after the collapse and the pointer move, no TASK-1.2 row is shown, no row has `data-relation`, and the board has no `data-highlighting`
- **AND** after the click, Step 2 has `aria-expanded="true"`, the TASK-1.2 row is shown, and no row has `data-relation`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "highlight clears when its row's step collapses"`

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
