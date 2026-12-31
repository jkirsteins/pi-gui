# epic-workflow Specification

## Purpose

Run a Backlog.md parent task (an epic) from one place. One approved plan makes a thread the epic's workflow thread. Plain code then starts a normal task lead for each subtask once every subtask it waits on is merged, shows each subtask's state on a board, and lets the user approve ready designs as a batch.

## Requirements

### Requirement: One approval starts an epic workflow

pi-gui SHALL offer threads the tool `propose_epic_plan` (parent task, concurrency, and edges between Backlog.md subtasks). It SHALL refuse an invalid plan without a card. In a thread that already runs a workflow it SHALL refuse and name `update_epic_plan`. A valid plan SHALL show one confirm card with the graph and the concurrency. On approval the thread SHALL become the epic's workflow thread, with a "Workflow" badge. Without approval nothing SHALL be stored.

#### Scenario: The plan card makes the thread a workflow thread

- **WHEN** in the desktop app a project with OpenSpec and a backlog has the parent task TASK-1 with subtasks TASK-1.1 (status Done), TASK-1.2 and TASK-1.3, and a scripted model in a Local thread calls `propose_epic_plan` with the edge "TASK-1.3 waits on TASK-1.2" and concurrency 2
- **THEN** a card titled "Run TASK-1 as a workflow?" shows exactly two table rows: one for TASK-1.2 with "-" in that row's last cell, and one for TASK-1.3 with "TASK-1.2" in that row's last cell; it also shows TASK-1.1 as done, and "Concurrency: 2"
- **AND** after the user confirms, that thread's sidebar row contains a `.session-row__workflow` badge reading "Workflow", no other row contains one, and after the user opens the side panel's Workflow tab it shows the board with the heading "Workflow: TASK-1"

#### Scenario: Plans that are refused or declined store nothing

- **WHEN** the tool runs with a fake Backlog.md list and a fake card, once each with: an edge waiting on TASK-9, which is not a subtask; edges where TASK-1.2 and TASK-1.3 wait on each other; concurrency 0; a valid plan in a thread that already has a workflow; and a valid plan that the user declines on the card
- **THEN** the first four replies name the problem and show no card, the fourth reply also contains "update_epic_plan", the fifth reply says the user did not approve, and afterwards the workflow store holds only the workflow the test saved before the fourth case

### Requirement: Plain code decides when a subtask starts

Pure functions SHALL decide starts and results. A subtask SHALL start only when it has no lead, every dependency is merged or skipped, and the workflow thread is not archived. At most `concurrency` subtasks SHALL run, in ordinal order. A lead at done is merged, or failed when its outcome is closed. A lead that cannot start is failed. A saved merged or skipped result SHALL never change. A saved failed one SHALL become merged when its lead is at done and not closed. Results SHALL be saved.

#### Scenario: Start and wait decisions

- **WHEN** the start function is given: a subtask whose dependency is running; a subtask whose dependency is merged; a subtask whose dependency failed; a subtask whose dependency is skipped; a subtask whose dependency was done in Backlog.md before the run; four startable subtasks with concurrency 3 and one subtask already running; and a startable subtask in a workflow whose thread is archived
- **THEN** it starts, in order: none; that subtask; none; that subtask; that subtask; the two startable subtasks with the lowest ordinals; none

#### Scenario: A subtask's result comes from its lead's task state

- **WHEN** the result function is given, for a subtask saved as running: a lead task state at stage monitor, at stage done with no outcome, at stage done with outcome closed, and at stage done with outcome completed; for a subtask saved as merged: no task state, and a task state at stage done with outcome closed; for a subtask saved as failed: a task state at stage done with outcome completed, a task state at stage done with no outcome, a task state at stage discuss, and no task state; for a subtask saved as skipped: no task state, a task state at stage done with outcome closed, and a task state at stage done with outcome completed
- **THEN** the results are, in order: running, merged, failed, merged, merged, merged, merged, merged, failed, failed, skipped, skipped, skipped

#### Scenario: A completed subtask counts as merged, also in a record saved before

- **WHEN** the runner runs once over a workflow with concurrency 3 in which TASK-1.2 is saved running and its lead's task state is at done with outcome completed and reason "already on the base", TASK-1.3 is saved failed with a lead whose task state is at done with outcome completed, TASK-1.4 waits on TASK-1.2, and TASK-1.5 waits on TASK-1.3
- **THEN** TASK-1.2 and TASK-1.3 are saved merged, TASK-1.4 and TASK-1.5 each have a lead, and the workflow thread got exactly two messages
- **AND** one message contains "TASK-1.2", "without a merge", "already on the base" and "TASK-1.4"; the other contains "TASK-1.3", "without a merge" and "TASK-1.5"; neither contains "ask_user"

### Requirement: Each started subtask runs as a normal task lead

The runner SHALL start each subtask as a thread with no parent thread in a new worktree of the project branched from the newest commit of the base branch on `origin` (the lifecycle base), so the lifecycle makes it the lead. Its first message SHALL name the subtask's backlog ID. A subtask SHALL never get a second lead, also across restarts. The runner SHALL run at app start, after a plan approval and every 60 seconds. Each lead SHALL nest under its workflow thread in the sidebar.

#### Scenario: Leads start in their own worktrees and nest under the workflow

- **WHEN** the plan from "The plan card makes the thread a workflow thread" is approved in a project whose base branch on `origin` has a newer commit than the primary checkout
- **THEN** TASK-1.2 gets one new thread whose workspace is a new worktree of the project with `HEAD` equal to that newest commit on the origin's base branch, whose worktree has task state with stage discuss, whose first user message contains "TASK-1.2", and whose sidebar row has `data-parent-thread` equal to the workflow thread's key
- **AND** TASK-1.1 and TASK-1.3 have no thread

#### Scenario: Dependents start after the merge, also after a restart

- **WHEN** after that, TASK-1.2's lead worktree gets task state with stage done and no outcome, the app is closed and launched again with the same user data, and the runner runs
- **THEN** TASK-1.3 has one lead thread nested under the workflow thread, and TASK-1.2 still has exactly one lead thread

### Requirement: The workflow board shows each subtask's state

The board SHALL show one row per subtask: a status icon, backlog ID, title and status text. The text SHALL be "Done" (merged), "Failed", "Needs you" (its lead has an open card for the user: any open card that does not go to the workflow lead by the workflow thread's saved settings), "Running" (or its lead's progress, below), "Ready - queued" (not started, every dependency merged), or "Waiting on <IDs>" naming only direct unmerged blockers not named in its step header ("Waiting" when none remain). A subtask not started whose dependencies failed SHALL read "Blocked: <IDs> ended without a merge". Rows and icons SHALL carry the status. Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open text prompt "Which one?"; then the user answers it with "The first" in the workflow thread, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed", TASK-1.3 reads "Blocked: TASK-1.2 ended without a merge" and has no lead; then TASK-1.2's lead thread is the selected thread

#### Scenario: A card the workflow lead decides does not count as needs you

- **WHEN** the board model and the progress counts are built for a workflow with one running subtask whose lead has an open confirm card "Approve design: A" with `decisionType` `design`, once with no saved settings and once with the project's default for `design` at "lead"
- **THEN** with no saved settings the counts have 1 needs you and 0 running, and the board lists one design approval
- **AND** with `design` at "lead" the counts have 0 needs you and 1 running, and the board lists no design approval and no attention row

### Requirement: Ready designs are approved as a batch

The board SHALL list, under "Designs ready for approval", every lead of the workflow that has an open confirm card whose title starts with the lifecycle's "Approve design: " prefix, with that card's message. A button "Approve <N> designs" SHALL answer exactly the listed cards as confirmed, each through its own lead's card, and SHALL leave every other card open.

#### Scenario: One click approves every listed design and nothing else

- **WHEN** a workflow has three running leads, two of them have an open confirm card titled "Approve design: A" and "Approve design: B", and the third has an open confirm card titled "Merge it?"
- **THEN** the board lists A and B with their messages and a button "Approve 2 designs"
- **AND** after the user clicks it, the A and B leads' cards are answered as confirmed and closed, and the third lead's "Merge it?" card is still open and unanswered

### Requirement: A thread gets at most one workflow, also from parallel calls

When `propose_epic_plan` runs twice at once in one thread and the user confirms both cards, pi-gui SHALL save exactly one workflow for that thread. The other call SHALL reply that the thread already runs a workflow. This SHALL hold when the tool runs in a pi runtime process apart from Electron's main process.

#### Scenario: Two parallel plan calls in one thread save one workflow

- **WHEN** in the desktop app, in the project from "The plan card makes the thread a workflow thread", a scripted model answers "Run TASK-1 as a workflow" with one reply that holds two `propose_epic_plan` calls for TASK-1, so that two cards titled "Run TASK-1 as a workflow?" are open in that thread at the same time, and both cards are confirmed in one step
- **THEN** exactly one of the two tool results says "The user approved the plan" and the other says "already runs a workflow"
- **AND** the app state holds exactly one workflow, and exactly one sidebar row has a `.session-row__workflow` badge

### Requirement: A thread in a task worktree runs its project's epic

When `propose_epic_plan` runs in a thread whose workspace is a worktree of a project, pi-gui SHALL read the backlog of the project's primary checkout. The workflow's project SHALL be that primary checkout: each lead SHALL start in a new worktree of the project, next to the project's other worktrees, branched from the newest commit of the base branch on `origin`. The calling thread SHALL be the workflow thread.

#### Scenario: A task worktree thread runs its project's epic as a workflow

- **WHEN** in the project from "The plan card makes the thread a workflow thread", the primary checkout has an uncommitted change that renames TASK-1.2 to "Second in the primary checkout", the user starts a Worktree thread with the prompt "Run TASK-1 as a workflow", the scripted model, told to confirm its understanding of the epic first, calls `set_stage` with the stage discuss and an understanding, the user picks "Yes, that's right" on the card "Does this capture what you want?", the scripted model then calls `propose_epic_plan` with the plan from that scenario, and the user confirms the card
- **THEN** the new worktree's backlog still names TASK-1.2 "Second", and the card "Run TASK-1 as a workflow?" shows two table rows and lists "TASK-1.2: Second in the primary checkout" and "TASK-1.3: Third"; after the confirm and after the user opens the side panel's Workflow tab, it shows the heading "Workflow: TASK-1"
- **AND** the app state holds exactly one workflow, and its thread is the Worktree thread
- **AND** TASK-1.2's lead runs in a new worktree whose root workspace is the project's primary checkout, whose folder sits in the same parent folder as the calling thread's worktree, and whose `HEAD` equals the newest commit on the origin's base branch

### Requirement: The board groups subtasks into steps by dependency order

The board SHALL group subtasks into numbered steps: Step 1 waits on nothing, any other subtask sits one step after the latest step it waits on. Rows SHALL go in ordinal order. A line SHALL join each step marker to the next. Each step header SHALL be an `aria-expanded` button with the milestone name (else "Step <N>"), "<K> of <M> done", a progress bar, and "after <IDs>" for blockers shared by 2+ waiting rows. The marker SHALL show N, or a check when fully merged, and then start collapsed.

#### Scenario: Step, blocker and relation logic

- **WHEN** the order functions get these subtasks (ID, ordinal, waits on, status): TASK-1, 1, none, merged; TASK-2, 5, TASK-1, running; TASK-3, 3, TASK-1 and TASK-2, waiting; TASK-4, 4, TASK-2 and TASK-3, waiting; TASK-5, 2, TASK-1, waiting; TASK-6, 6, TASK-2, waiting; TASK-7, 7, TASK-6, merged; TASK-8, 8, TASK-6 and TASK-7, waiting
- **THEN** `workflowSteps` returns the IDs [[TASK-1], [TASK-5, TASK-2], [TASK-3, TASK-6], [TASK-4, TASK-7], [TASK-8]]
- **AND** `directBlockers` returns [TASK-2] for TASK-3, [TASK-3] for TASK-4, [TASK-6] for TASK-8 and [] for TASK-5
- **AND** `isQueued` is true for TASK-5 and false for TASK-2, TASK-3 and TASK-1
- **AND** `sharedBlockers` returns [TASK-2] for the third step and [] for the fourth step
- **AND** `relatedTasks("TASK-3")` returns upstream {TASK-1, TASK-2} and downstream {TASK-4}

#### Scenario: Invalid stored graphs do not throw

- **WHEN** the order functions get these stored subtasks (ID, ordinal, waits on, status): TASK-1, 1, TASK-9 (not a subtask), waiting; TASK-2, 2, TASK-3, waiting; TASK-3, 3, TASK-2, waiting
- **THEN** `workflowSteps` returns the IDs [[TASK-1, TASK-3], [TASK-2]] without throwing
- **AND** `directBlockers` returns [TASK-9] for TASK-1, [TASK-3] for TASK-2 and [TASK-2] for TASK-3, and `isQueued` is false for all three

#### Scenario: Step toggles belong to one workflow

- **WHEN** in the project from "Board steps" two Local threads started from New thread each run TASK-1 as a workflow, the user opens the first workflow thread and collapses its Step 2, then opens the second workflow thread from the sidebar
- **THEN** the first workflow's Step 2 toggle had `aria-expanded="false"`, and the second workflow's Step 2 toggle has `aria-expanded="true"` and its Step 1 toggle has `aria-expanded="false"`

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

### Requirement: The board summarises progress and calls out what needs the user

The board SHALL show a summary: "<merged> of <total> done" with a progress bar, "<n> needs you", "<n> running" and "<n> failed" when n is not zero, and "<r> of <concurrency> slots in use" (r counts running subtasks). It SHALL show a banner entry "<ID> failed - <title>" per failed subtask and "<ID> needs you - <title>" per needs-you subtask. Clicking an entry SHALL open that subtask's lead thread.

#### Scenario: Board summary and attention banner

- **WHEN** the workflow from "Board steps", in a Local thread started from New thread, is shown; then TASK-1.2's lead gets an open question; then the user clicks the banner entry for TASK-1.2 and goes back to the workflow thread, which shows its scripted model's own card "About: Which one?" with the label "TASK-1.2 Second", and picks its first option; then TASK-1.2's lead state becomes stage done with outcome closed and the runner runs
- **THEN** the summary first reads "1 of 6 done", "1 running" and "1 of 1 slots in use", contains neither "needs you" nor "failed", and no banner entry is shown
- **AND** the summary holds one `progressbar` role element with `aria-valuenow="1"` and `aria-valuemax="6"`
- **AND** then the summary reads "1 needs you" and not "running", and the only banner entry reads "TASK-1.2 needs you - Second"; the TASK-1.2 row has `data-status="needs-you"` and a visible `workflow-status-icon` with `data-icon="needs-you"`
- **AND** the click makes TASK-1.2's lead thread the selected thread
- **AND** finally the summary reads "1 failed", and the only banner entry reads "TASK-1.2 failed - Second"; the TASK-1.2 row has `data-status="failed"` and a visible `workflow-status-icon` with `data-icon="failed"`

### Requirement: Hover or focus shows a subtask's related rows

While the pointer is over a row or a row has keyboard focus, every shown row SHALL carry `data-relation`: `self` for that row, `upstream` for a subtask it waits on directly or transitively, `downstream` for a subtask that waits on it directly or transitively, and `other` for the rest. The `other` rows SHALL be dimmed. When no row is hovered or focused, no row SHALL carry `data-relation`.

#### Scenario: Board highlights related rows

- **WHEN** the workflow from "Board steps" is shown; then the pointer moves over the TASK-1.3 row; then the pointer moves to the board heading; then the user focuses the Step 4 toggle and presses Tab; then the pointer moves over the TASK-1.3 row and then to the board heading
- **THEN** first TASK-1.3 has `data-relation="self"`, TASK-1.2 has `upstream`, TASK-1.5 has `downstream`, and TASK-1.4 and TASK-1.6 have `other`; the computed `opacity` of TASK-1.4 and TASK-1.6 becomes below 0.6 (polled, so a transition may finish), and that of TASK-1.3, TASK-1.2 and TASK-1.5 is "1"
- **AND** then no row has `data-relation`, and the computed `opacity` of TASK-1.4 and TASK-1.6 becomes "1" (polled)
- **AND** the Tab moves keyboard focus to the TASK-1.5 row
- **AND** then TASK-1.5 has `self`, TASK-1.2 and TASK-1.3 have `upstream`, and TASK-1.4 and TASK-1.6 have `other`; the computed `opacity` of TASK-1.4 and TASK-1.6 becomes below 0.6 (polled), and that of TASK-1.5, TASK-1.2 and TASK-1.3 is "1"
- **AND** finally TASK-1.5 still has keyboard focus and `data-relation="self"`, and TASK-1.4 and TASK-1.6 have `other`

#### Scenario: Highlight clears when its row's step collapses

- **WHEN** the workflow from "Board steps" is shown; the user focuses the Step 2 toggle, presses Tab and moves the pointer over the TASK-1.2 row; then TASK-1.2, TASK-1.3 and TASK-1.4 merge one after another, so Step 2 is complete and collapses; then the pointer moves to the board heading; then the user clicks the Step 2 toggle
- **THEN** the TASK-1.2 row first has keyboard focus and `data-relation="self"`
- **AND** after the collapse and the pointer move, no TASK-1.2 row is shown, no row has `data-relation`, and the board has no `data-highlighting`
- **AND** after the click, Step 2 has `aria-expanded="true"`, the TASK-1.2 row is shown, and no row has `data-relation`

### Requirement: The workflow thread is told when a subtask ends without a merge

When the runner saves a subtask as failed, or as merged because its lead ended with outcome completed, it SHALL send the workflow thread one message: the subtask, how it ended, why, and the subtasks waiting on it. For a failed subtask it says they stay blocked, names `update_epic_plan`, and says to ask the user with `ask_user` first or, when the thread decides its plan changes, to decide. Messages SHALL go once, also across restarts, one at a time, none waiting for a run to end.

#### Scenario: A failed subtask wakes the workflow thread once

- **WHEN** a workflow with concurrency 3 has: TASK-1.2 saved running, whose lead's task state is at done with outcome closed and reason "fixed elsewhere"; TASK-1.3 saved running with no lead, as after a restart during its start; TASK-1.4 waiting, whose lead start throws "no worktree"; TASK-1.5 waiting, whose lead starts but whose first message fails with "session closed"; and TASK-1.6 waiting on TASK-1.2; the fake workflow thread takes each message 20 ms after it is sent; and the runner runs once, then once more, then a new runner over the saved records runs once
- **THEN** after the first run TASK-1.2, TASK-1.3, TASK-1.4 and TASK-1.5 are saved failed, TASK-1.5 keeps its lead, and TASK-1.6 has no lead
- **AND** after all three runs the workflow thread got exactly four messages, and none was sent before the one before it was taken; the one about TASK-1.2 contains "without a merge", "closed", "fixed elsewhere", "TASK-1.6", "ask_user" and "update_epic_plan"; the one about TASK-1.3 contains "The app stopped while starting this lead"; the one about TASK-1.4 contains "no worktree"; the one about TASK-1.5 contains "could not start" and "session closed"
- **AND** each of the four was sent with the app sender epic workflow "TASK-1" and its own subtask; the ones about TASK-1.2 and TASK-1.5 name that subtask's lead thread as the thread behind them, and the ones about TASK-1.3 and TASK-1.4 name no thread
- **AND** the first message to TASK-1.5's lead was sent with the app sender epic workflow "TASK-1" and no subtask, and names the workflow thread as the thread behind it

#### Scenario: A failed subtask's message tells a thread that decides its plan changes to decide

- **WHEN** a workflow has TASK-1.2 running, whose lead's task state is at done with outcome closed and reason "fixed elsewhere", and TASK-1.6 waiting on TASK-1.2; the fake host says that the workflow thread decides its plan changes; and the runner runs once
- **THEN** the workflow thread got exactly one message; it contains "closed", "fixed elsewhere", "TASK-1.6", "update_epic_plan" and "lead_decisions.design", and does not contain "ask_user"

### Requirement: The runner does not wait for a lead's first run

The runner SHALL put each message to a lead or the workflow thread on that thread's queue as a thread message, also when it is idle, and wait only until it is queued, never for a run; an idle thread starts it. The lead SHALL be saved on the subtask only after its first message is queued. If that fails, the subtask SHALL be saved failed with its lead and the workflow thread told. A subtask cut off by a restart before its lead was saved SHALL fail as a cut-off start, with no second lead.

#### Scenario: A workflow message is queued, also on an idle thread

- **WHEN** the conversation owner delivers a message with `alwaysQueue` and thread-message details D to an idle fake thread whose `sendUserMessage` never resolves; and once more to an idle fake thread whose `replaceQueuedMessages` fails with "session closed"
- **THEN** the first delivery resolves, `replaceQueuedMessages` got a list whose last entry has that text, mode steer and the thread-message details D, and `sendUserMessage` was never called
- **AND** the second delivery rejects with an error that contains "session closed"

#### Scenario: A lead cut off before it has its first message fails after a restart

- **WHEN** a runner starts TASK-1.2's lead and the first message to that lead never returns, and while it waits a new runner over the saved records runs once
- **THEN** while the message waits, TASK-1.2 is saved running with no lead
- **AND** the new runner saves TASK-1.2 failed with an error that contains "The app stopped while starting this lead", the lead was started exactly once, and the workflow thread got exactly one message, about TASK-1.2

### Requirement: The workflow thread changes its plan as Design and plan approval lets it

pi-gui SHALL offer the tool `update_epic_plan`. It SHALL change the calling thread's workflow: count failed subtasks as done, drop waiting ones, and replace the edges of subtasks not started. Unless the thread decides its plan changes, the user SHALL confirm one card first. Merged and running subtasks SHALL keep their state. A refused or declined change, or one where a subtask's status changed before the save, SHALL change nothing. The description SHALL say when to ask the user first.

#### Scenario: An approved plan change is saved

- **WHEN** a workflow of TASK-1 has TASK-1.1 merged, TASK-1.2 failed with a lead and an error, TASK-1.3 failed with an error, TASK-1.4 waiting on TASK-1.2, TASK-1.5 waiting on TASK-1.4, TASK-1.6 waiting, and TASK-1.7 running; and `update_epic_plan` is called in its thread with `satisfied` TASK-1.2, `drop` TASK-1.6 and the edges "TASK-1.4 waits on TASK-1.2" and "TASK-1.5 waits on TASK-1.3", and the user confirms the card
- **THEN** the tool's description contains "ask_user" and "lead_decisions.design", the card is titled "Change the TASK-1 workflow?" and contains "Count as done: TASK-1.2" and "Drop: TASK-1.6", and the reply says the user approved the change
- **AND** the saved workflow has TASK-1.2 merged with its lead kept and no error, no TASK-1.6, TASK-1.4 waiting on TASK-1.2 only, TASK-1.5 waiting on TASK-1.3 only, and TASK-1.1, TASK-1.3 and TASK-1.7 unchanged

#### Scenario: Plan changes that are refused, declined or out of date change nothing

- **WHEN** `update_epic_plan` runs with a fake card, once each with: a thread that has no workflow; `satisfied` naming a waiting subtask; `drop` naming a running subtask; an edge whose waiting subtask is running; edges that form a cycle; a valid change the user declines; and a change with an empty list of edges, so the card shows no dependency for TASK-1.4 and TASK-1.5, where TASK-1.5 starts running while the card is open and the user then confirms
- **THEN** the first five replies name the subtask, where there is one, and the problem, and show no card; the sixth says the user did not approve; the seventh says that nothing was changed
- **AND** afterwards the saved workflow is exactly as it was before the first call, apart from TASK-1.5 being running, so TASK-1.4 still waits on TASK-1.2

### Requirement: A lead's question goes to the workflow thread

A subtask lead's `ask_user` question SHALL go to the workflow thread's agent as one message with the question, subtask, context, options and question id, and the user SHALL see no copy of it. The message SHALL say who decides, by the setting of the question's type in the workflow thread. The answer the workflow thread gives, or the answer of the option the user picks on the workflow lead's own card, SHALL become the result of the lead's `ask_user`. A self-made answer SHALL need a reason, a cost and an impact and show as a decision entry; an answer of the user as a `workflow-answer`. The call an entry names SHALL NOT show too. The lead's thread SHALL get a note of who decided.

#### Scenario: A lead's question is answered through the workflow thread

- **WHEN** in the desktop app the project's default for `understanding` ("Intent and scope") is "lead", the workflow of TASK-1 runs, the scripted model of TASK-1.2's lead, in the discuss stage, calls `ask_user` with the question "Which database?", the context "Both work." and the options "Postgres" and "SQLite", and the scripted model of the workflow thread, once the test lets it, answers the message it got by calling `answer_subtask_question` with the question id from that message, the answer "Postgres", `decided_by` "workflow", the reason "The epic names Postgres.", the cost "None." and the impact "TASK-1.2 uses Postgres."; then the lead calls `ask_user` with the question "Which region?" and the options "eu" and "us", and the workflow thread's model answers it with "eu", `decided_by` "user" and the reason "The user picked eu."
- **THEN** while the first question is open, the TASK-1.2 lead thread, when selected, shows no `[data-question-card]` and no dialog, its sidebar row does not have `data-sidebar-indicator` "waiting", and the board row of TASK-1.2 reads "Running"
- **AND** the workflow thread's transcript has exactly one `thread-message-row` element for the first question, its `message-project-origin` element reads "From epic workflow TASK-1, subtask TASK-1.2", its `thread-message-preview` element reads "Question: Which database?", no `.timeline-item__bubble` element contains "Which database?", the view has no `queued-composer-message` row, and the transcript item's text contains "TASK-1.2", "Second", "Which database?", "Both work.", "Postgres", "SQLite", "Question id:" and "answer_subtask_question"
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is TASK-1.2's lead thread
- **AND** the workflow thread's transcript then has one `[data-testid="timeline-decision"]` element with `data-decided-by` "workflow-lead" that, after a click on its header, contains "Decided by the workflow lead", "TASK-1.2", "Which database?", "Postgres", "The epic names Postgres.", "None." and "TASK-1.2 uses Postgres.", and one `workflow-answer` message that, after a click on its header, contains "TASK-1.2", "Which region?", "eu", "the user" and "The user picked eu." and is not a `timeline-decision` element, and these two are its only `[data-event-kind="decision"]` elements, and no `.timeline-tool` element names `answer_subtask_question`
- **AND** TASK-1.2's lead thread then has one `[data-testid="timeline-decision"]` element with `data-decided-by` "workflow-lead" that contains "Decided by the workflow lead" and "Postgres", and one `workflow-answer` message that, after a click on its header, contains "Decided by the user" and "eu"
- **AND** the next model request of TASK-1.2's lead holds a tool result that contains `The workflow thread answered "Which database?" with: Postgres` and "counts as the user's answer"

#### Scenario: A lead's question shows to the user in the workflow thread by default

- **WHEN** in the desktop app the workflow of TASK-1 runs with the default settings, the scripted model of TASK-1.2's lead calls `ask_user` with the question "Which database?", the context "Both work." and the options "Postgres" and "SQLite", the scripted model of the workflow thread puts each card it must not decide to the user with `put_subtask_question_to_user`, as the question "About: <the card's heading>" with the context "The lead needs this from you." and one option "Pick <option>" for each option of a choice, or the options "Approve" (answer "Confirm") and "Send back" (answer "Decline") for a confirmation, and then replies "I put it to you.", and the user picks "Pick Postgres" on the card in the workflow thread
- **THEN** before the answer the workflow thread shows one `[data-question-card]` whose `question-card-subtask` element reads "TASK-1.2 Second" and that contains "About: Which database?", "The lead needs this from you.", `Asked for subtask TASK-1.2 (Second) of the epic workflow for TASK-1. Its own question: "Which database?"` and `Pick Postgres: "Postgres"`
- **AND** the model requests hold exactly one user message with "Question id:", and it contains "Question: Which database?", "Both work.", "Options: Postgres | SQLite" and "Intent and scope is set to Ask me for this thread, so the user decides and you do not. Put it to the user with put_subtask_question_to_user and this question id."
- **AND** while the card is open the workflow thread's last reply reads "I put it to you."
- **AND** after the answer a model request of TASK-1.2's lead holds a tool result that contains `The workflow thread answered "Which database?" with: Postgres`, and the workflow thread shows no `[data-question-card]`, no `[data-testid="timeline-decision"]` element, one `[data-event-kind="decision"]` element that contains "TASK-1.2", "Which database?", "Postgres" and "the user", and a question record "About: Which database?" with the outcome "Pick Postgres" and the subtask label "TASK-1.2 Second"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's question reaches the user as the workflow lead's own card by default"`

### Requirement: The workflow agent answers only its own leads' questions

pi-gui SHALL offer threads the tool `answer_subtask_question` (question id, answer, who decided, reason, and a cost and an impact for a self-made answer). It SHALL answer only an open choice or confirmation that goes to the caller's agent: a lead card of the caller's workflow, or a sub-thread card whose entry point is the caller. A choice takes the given text, a confirmation "Confirm" or "Decline". It SHALL refuse every other card and answer nothing. Each such card SHALL be sent once.

#### Scenario: Only the workflow's own lead questions are relayed and answered, once each

- **WHEN** the workflow owner runs over a fake host where every workflow thread's `question` setting is "lead" and every other type is at its default, workflow W1 has leads L1 of TASK-1.2 and L2 of TASK-1.3 and workflow W2 has lead L3; L1 has an open `select` card marked `askUser` (id q1) and an open confirm card "Approve design: A" with `decisionType` `design` (id d1); L2 has an open `select` card "PR #7 is ready. Merge it?" without the mark and with `decisionType` `merge` (id m1); L3 has an open `select` card marked `askUser` (id q3); and a thread in no workflow has an open `select` card marked `askUser` (id q9); and the relay runs twice
- **THEN** W1's thread got exactly three messages: the one for q1 contains "TASK-1.2" and "Other questions is set to Lead decides for this thread, so you decide.", the one for d1 contains "Design and plan approval is set to Ask me for this thread, so the user decides and you do not. Put it to the user with put_subtask_question_to_user and this question id. Do not copy the card:", and the one for m1 contains "TASK-1.3" and "Merge is set to Ask me for this thread"; W2's thread got exactly one message, and it contains q3; no message contains q9
- **AND** answering from W1's thread with the ids d1, m1, q3 and q9 each returns a refusal and answers no card, and the refusal for d1 contains "Design and plan approval is set to Ask me for this thread, so the user decides. Put the question to the user with put_subtask_question_to_user first."; answering q1 with "Postgres" answers exactly L1's card q1 with the value "Postgres"
- **AND** when L1's runtime rejects the answer, answering q1 returns a refusal that contains the runtime's error, and q1 stays open
- **AND** when two answers to q1, "Postgres" and "SQLite", are started at the same time, exactly one is accepted, the other returns a refusal, L1's card q1 is answered once, and that answer is the accepted one
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "every card of the workflow's own leads is relayed, once each, and answered as its type allows"`

### Requirement: A lead thread asks the user nothing

A workflow lead's thread SHALL show no question card and SHALL have the waiting mark only while its own run waits for an MCP server. The workflow thread's row SHALL have the waiting mark while the workflow thread has a card of its own for the user or a lead has a text prompt. A lead's choice or confirmation SHALL send no notification. The card the workflow lead wrote about it, and a lead's text prompt, SHALL each send one that names and opens the workflow thread. Other threads SHALL keep their own cards, mark and notifications. Opening or leaving a lead thread SHALL NOT close its cards.

#### Scenario: A lead thread shows no card and no waiting mark

- **WHEN** in the desktop app with notifications logged the workflow of TASK-1 runs and TASK-1.2 has its lead, the scripted model of the workflow thread puts each card it must not decide to the user with `put_subtask_question_to_user`, as the question "About: <the card's heading>" with the context "The lead needs this from you." and one option "Pick <option>" for each option of a choice, or the options "Approve" (answer "Confirm") and "Send back" (answer "Decline") for a confirmation, and then replies "I put it to you.", the user selects another thread, TASK-1.2's lead gets an open confirm card "Approve design: A" and an open text prompt "Which region?", then the user selects the TASK-1.2 lead thread and selects the workflow thread again
- **THEN** the notification log has one entry that contains "About: Approve design: A", no other entry that contains "Approve design: A", and one entry that contains "Which region?"; the `sessionRef` of each is the workflow thread and its title is the workflow thread's title; and no entry has the lead as its `sessionRef`
- **AND** while the lead thread is selected it shows no `[data-question-card]` and no dialog, the lead's sidebar row does not have `data-sidebar-indicator` "waiting", and the workflow thread's row has `data-sidebar-indicator` "waiting"
- **AND** after the lead thread is left, both cards are still open in the lead's pending cards
- **AND** after the user ticks "Approve" on the workflow thread's card "About: Approve design: A", which is labelled "TASK-1.2 Second", and answers the text prompt in the workflow thread, the lead has no pending card and the workflow thread's row no longer has `data-sidebar-indicator` "waiting"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead thread shows no card and no waiting mark"`

#### Scenario: A thread outside a workflow keeps its own cards and waiting mark

- **WHEN** an app state has a thread T that is in no workflow, with an open `select` card marked `askUser` and an open confirm card, and a workflow thread W whose lead L of TASK-1.2 has an open confirm card, an open `select` card marked `askUser` and an open text prompt
- **THEN** the cards shown in T are exactly T's two cards, each owned by T and with no subtask label, T's sidebar entry is waiting, and the notification target of each of T's cards is T
- **AND** with the default settings the cards shown in L are none and L's sidebar entry is not waiting; the cards shown in W are exactly L's text prompt, owned by L and labelled TASK-1.2, and W's sidebar entry is waiting; L's confirm card and L's `askUser` card have no notification target, and the notification target of L's text prompt is W
- **AND** with the project's default for `question` at "lead", W still shows only L's text prompt, and neither L's confirm card nor a confirm card of L with `decisionType` `design` has a notification target
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-cards.spec.ts -g "a thread outside a workflow keeps its own cards and waiting mark"`

### Requirement: A workflow lead follows the workflow's rules

pi-gui SHALL start each lead with the app-owned flag `pi-gui-workflow-lead` set to the workflow thread's session id, keeping the project's other flags. With it, the lifecycle plugin SHALL give the lead a "workflow lead" section and, in Task state, the workflow thread's id. The section SHALL say: decisions go to `ask_user`; all cards, the merge card included, are answered in the workflow thread, and those answers count as the user's; blocked merges and ejects go to the workflow.

#### Scenario: A workflow lead gets the workflow rules, and other leads do not

- **WHEN** the lifecycle plugin runs a lead at stage discuss once with the flag `pi-gui-workflow-lead` set to "wf-1" and once without it, and in each run the lead's run starts and the lead calls `ask_user` with the question "Which way?" and a fake card that answers "Lazy picker"
- **THEN** with the flag, the system prompt contains the heading "You lead a subtask of an epic workflow", the texts "counts as the user's answer", "Your merge card is one of these cards", "merge queue" and "send_message_to_thread", and the Task state message contains the line "- Workflow thread: session id wf-1"; and the `ask_user` reply is `The workflow thread answered "Which way?" with: Lazy picker. For this task this counts as the user's answer.`
- **AND** with the flag, the system prompt contains neither "merge-approved" nor "standing approval"
- **AND** without the flag, neither the system prompt nor the Task state message contains "You lead a subtask of an epic workflow" or "Workflow thread: session id", and the reply is `The user answered "Which way?" with: Lazy picker`
- **AND** in both runs the card's options include `askUser: true`

### Requirement: Only pi-gui makes a thread a workflow lead

pi-gui SHALL treat a thread as a workflow lead, for its cards, its notifications and its flag, exactly when a workflow names it as a subtask's lead, from before its first run. Only pi-gui SHALL set the flag `pi-gui-workflow-lead`: a thread started with it in its requested flags, and a fork of a lead, SHALL NOT get it.

#### Scenario: A lead belongs to its workflow before its first run

- **WHEN** a runner starts TASK-1.2's lead and the brief to that lead never finishes queueing
- **THEN** while it waits, the saved record of TASK-1.2 has no lead, and the board state published before the brief was sent names that lead on TASK-1.2
- **AND** in that published state the lead's cards are shown in no thread, a confirm card of the lead goes to the workflow thread's agent, which does not decide it, with the subtask TASK-1.2, and that card has no notification target

#### Scenario: Only a real workflow lead gets the workflow lead flag

- **WHEN** flags are resolved for a new thread that asks for `pi-gui-workflow-lead` "wf-1", flags are copied for a fork of a thread whose saved flags hold it, and flags for opening are made for a thread whose saved flags hold it but that no workflow names as a lead, for a lead that a workflow with thread "wf-1" names, and for that lead with the lifecycle built-in turned off
- **THEN** only the flags for opening the named lead with the lifecycle on hold `pi-gui-workflow-lead`, with the value "wf-1"

### Requirement: The workflow thread adds subtasks of the parent like any plan change

`update_epic_plan` SHALL take `add`, a list of subtask IDs. Each SHALL be a subtask of the workflow's parent task in the backlog and not yet in the workflow. An added subtask SHALL get its title and ordinal from the backlog. It SHALL be merged when its backlog status is the final status, and waiting otherwise. It SHALL count as not started for `edges`. The change SHALL need the same approval as other plan changes. The runner SHALL start an added subtask like any other subtask.

#### Scenario: An approved add of subtasks is saved

- **WHEN** the workflow of TASK-1 from the scenario above runs, the backlog also has TASK-1.8 (To Do, ordinal 8000), TASK-1.9 (Done) and TASK-1.10 (To Do) as subtasks of TASK-1, and the user confirms each card; and `update_epic_plan` is called with `add` TASK-1.8 and TASK-1.9 and the edges "TASK-1.8 waits on TASK-1.1", "TASK-1.9 waits on TASK-1.1", "TASK-1.4 waits on TASK-1.8" and "TASK-1.5 waits on TASK-1.4"; and then with `add` TASK-1.10 and no edges
- **THEN** the tool's description contains "ask_user" and "filed under the parent"; the workflow agent instructions contain "joins the running workflow only when the user agrees and you add it with update_epic_plan" and do not contain "it is not part of the running workflow"; the first card contains "Add: TASK-1.8, TASK-1.9.", "| TASK-1.8 | TASK-1.1 |", "| TASK-1.4 | TASK-1.8 |" and "Done already: TASK-1.1, TASK-1.9."; the second card contains "Add: TASK-1.10." and "| TASK-1.10 | - |"; both replies say the user approved the change
- **AND** the saved workflow has TASK-1.8 waiting on TASK-1.1 with title "Title TASK-1.8" and ordinal 8000; TASK-1.9 merged with title "Title TASK-1.9", waiting on TASK-1.1; TASK-1.10 waiting on nothing with title "Title TASK-1.10"; TASK-1.4 waiting on TASK-1.8 only; TASK-1.5 waiting on TASK-1.4 only; and TASK-1.1, TASK-1.2, TASK-1.3, TASK-1.6 and TASK-1.7 unchanged

#### Scenario: Adds that are refused, declined or out of date change nothing

- **WHEN** the backlog of the scenario above also has TASK-9 with no parent, and `update_epic_plan` runs with a fake card, once each with: `add` TASK-9; `add` TASK-1.4; `add` TASK-1.8 with the edges "TASK-1.8 waits on TASK-1.4" and "TASK-1.4 waits on TASK-1.8"; `add` TASK-1.8 that the user declines; and `add` TASK-1.8 where a TASK-1.8 node is put into the saved workflow while the card is open and the user then confirms
- **THEN** the first reply contains "TASK-9" and "is not a subtask of TASK-1"; the second contains "TASK-1.4" and "is already in the workflow"; the third contains "cycle"; none of the first three shows a card; the fourth says the user did not approve; the fifth says that nothing was changed
- **AND** afterwards the saved workflow is exactly as it was before the first call, apart from the one TASK-1.8 node put in while the card was open

#### Scenario: An added subtask starts once its dependencies are merged

- **WHEN** a saved workflow with concurrency 3 has TASK-1.1 merged and TASK-1.2 running with a lead at stage discuss; and a change that adds TASK-1.3 waiting on TASK-1.1 and TASK-1.4 waiting on TASK-1.2 is saved through the workflow owner's `changeWorkflow`, with `seen` matching the saved statuses; and the runner then runs once
- **THEN** the change is saved, TASK-1.3 is running with a lead, TASK-1.4 is waiting with no lead, and exactly one lead was started

#### Scenario: The add card is shown and approved in the app

- **WHEN** the Electron app runs a workflow of TASK-1 that the user approved on the plan card, TASK-1.4 "Late" is then filed under TASK-1 in the backlog, and the workflow thread calls `update_epic_plan` with `add` TASK-1.4 and the edges "TASK-1.3 waits on TASK-1.2" and "TASK-1.4 waits on TASK-1.2"
- **THEN** the thread shows a card that contains "Change the TASK-1 workflow?", "Add: TASK-1.4." and a table row with the cells "TASK-1.4" and "TASK-1.2"
- **AND** after the user clicks confirm, the board shows a row for TASK-1.4, and the saved workflow has TASK-1.4 with title "Late", status waiting and waiting on TASK-1.2

### Requirement: The plan names each step as a milestone

`propose_epic_plan` SHALL take `milestones`: one name per step, in step order. It SHALL refuse, with no card and nothing stored, a plan whose names are missing, empty, or not one per step, and the refusal SHALL list each step's subtask IDs. Its description SHALL say to name each milestone by its outcome, not by a step number or task IDs. The plan card SHALL list each name with its subtask IDs. Approved names SHALL be stored and survive a restart.

#### Scenario: Milestone names that do not fit the steps are refused

- **WHEN** the tool runs with a fake Backlog.md list where TASK-1 has the subtasks TASK-1.1 (Done), TASK-1.2 and TASK-1.3, a fake card, and the edge "TASK-1.3 waits on TASK-1.2", once each with: no `milestones`; `milestones` ["Base"]; `milestones` ["Base", " "]; and `milestones` ["Base", "Next", "Extra"]
- **THEN** each reply contains "Step 1: TASK-1.1, TASK-1.2", "Step 2: TASK-1.3" and "No plan was stored", no card is shown, and nothing is stored
- **AND** the tool's description contains "outcome", and the description of its `milestones` parameter contains "outcome" and "task IDs"

#### Scenario: Milestone names show on the plan card and the board, also after a restart

- **WHEN** in the desktop app the epic TASK-1 has the subtasks TASK-1.1 (Done), TASK-1.2 and TASK-1.3, the scripted model calls `propose_epic_plan` with the edge "TASK-1.3 waits on TASK-1.2" and `milestones` ["Shared base", "Second layer"], and the user confirms the card
- **THEN** the card "Run TASK-1 as a workflow?" contains "Shared base: TASK-1.1, TASK-1.2" and "Second layer: TASK-1.3"
- **AND** the app state's workflow has `milestones` ["Shared base", "Second layer"]; the Step 1 toggle contains "Shared base" and not "Step 1"; the Step 2 toggle contains "Second layer" and not "Step 2"; the two `workflow-step-marker` elements read "1" and "2"
- **AND** after the app is closed and launched again and the user selects the workflow thread, the Step 1 toggle contains "Shared base" and the Step 2 toggle contains "Second layer"

### Requirement: Plan changes keep milestone names on the right subtasks

`update_epic_plan` SHALL take `milestones`, the full new list, checked against the steps after the change. A call with only `milestones` SHALL rename. Without new names, stored names SHALL be kept only if every step keeps the same subtasks; otherwise the change SHALL be refused with no card, saying to give milestones again and listing the new steps. The card SHALL list the names to be saved. Saving SHALL check the names again.

#### Scenario: Milestone names in plan changes

- **WHEN** a workflow of TASK-1 is stored without milestone names, with TASK-1.1 merged, TASK-1.2 failed, TASK-1.3 waiting on TASK-1.2 and TASK-1.4 waiting on TASK-1.2; and `update_epic_plan` is called in its thread, the user confirming every card, in this order: (1) with only `milestones` ["Base", "Features"]; (2) with `satisfied` TASK-1.2; (3) with `drop` TASK-1.4; (4) with the edges "TASK-1.3 waits on TASK-1.2" and "TASK-1.4 waits on TASK-1.3" and `milestones` ["Base", "Features"]; (5) with the same edges and `milestones` ["Base", "Core", "Extras"]
- **THEN** call 1's card contains "Base: TASK-1.1, TASK-1.2" and "Features: TASK-1.3, TASK-1.4", and afterwards the saved workflow has `milestones` ["Base", "Features"] and the same nodes as before
- **AND** after call 2 the saved workflow has TASK-1.2 merged and still has `milestones` ["Base", "Features"]
- **AND** call 3's reply contains "give milestones again" and "Step 2: TASK-1.3"; call 4's reply contains "Step 3: TASK-1.4"; neither shows a card, and neither changes the saved workflow
- **AND** after call 5 the saved workflow has `milestones` ["Base", "Core", "Extras"] and TASK-1.4 waits on TASK-1.3
- **AND** a change with `drop` TASK-1.4, no milestones and `seen` matching the saved statuses, saved directly through the workflow owner's `changeWorkflow`, returns `saved` false with a reason that contains "give milestones again", and the saved workflow does not change

#### Scenario: A step without a milestone name falls back to its number

- **WHEN** `milestoneName` gets the names ["Base", "Features"] with the step indexes 0 and 1, and no names with the step index 1
- **THEN** it returns "Base", "Features" and "Step 2"

### Requirement: Merged rows fold inside an open step

An open step with both merged rows and rows that are not merged SHALL fold its merged rows behind one button (`workflow-done-fold`) at the top of its rows. The button SHALL read "<K> done", carry `aria-expanded`, and start folded. Clicking it SHALL show or hide the merged rows in their ordinal places. Rows that are not merged SHALL stay shown. Other steps SHALL show no fold button. A row that folds away SHALL leave no highlight.

#### Scenario: Merged rows fold inside an open step

- **WHEN** the workflow from "Board steps" is shown; the user clicks the Step 1 toggle; then the user focuses the Step 2 toggle, presses Tab and moves the pointer over the TASK-1.2 row; then TASK-1.2 merges and TASK-1.3's lead starts; then the pointer moves to the board heading; then the user clicks Step 2's `workflow-done-fold`; then the user clicks it again
- **THEN** after the Step 1 click, Step 1's toggle has `aria-expanded="true"`, Step 1's rows are [TASK-1.1], and the board has no `workflow-done-fold`
- **AND** the TASK-1.2 row has keyboard focus and `data-relation="self"`
- **AND** after the merge and the pointer move, Step 2's toggle has `aria-expanded="true"` and reads "1 of 2 done"; Step 2 holds exactly one `workflow-done-fold`, with `aria-expanded="false"` and the text "1 done", placed above the TASK-1.4 row; Step 2's rows are [TASK-1.4]; no row has `data-relation`, and the board has no `data-highlighting`
- **AND** after the first click, the fold has `aria-expanded="true"`, Step 2's rows are [TASK-1.2, TASK-1.4], and the TASK-1.2 row reads "Done"
- **AND** after the second click, the fold has `aria-expanded="false"` and Step 2's rows are [TASK-1.4]

### Requirement: Workflow messages show as rows from the epic workflow

A lead's brief SHALL show in the lead thread as a thread-message row from the epic workflow, with the workflow thread behind it. A lead's question and a subtask-ended notice SHALL show in the workflow thread as a row from the epic workflow and the subtask, with the subtask's lead thread behind it when the subtask has a lead. None of them SHALL show as a user bubble or in the queued message list.

Why: the user never wrote these messages, and must not see or edit them as their own.

#### Scenario: Workflow messages show as rows from the epic workflow

- **WHEN** in the desktop app the workflow of TASK-1 starts TASK-1.2's lead, the user opens that lead thread, and then TASK-1.2's lead ends with outcome closed and the runner runs
- **THEN** the lead's transcript has exactly one `thread-message-row` element, its `message-project-origin` element reads "From epic workflow TASK-1", its `thread-message-preview` element starts with "Work on backlog task TASK-1.2", and no `.timeline-item__bubble` element contains "Work on backlog task"
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is the workflow thread
- **AND** the workflow thread's transcript then has a `thread-message-row` element whose `message-project-origin` element reads "From epic workflow TASK-1, subtask TASK-1.2" and whose `thread-message-preview` element contains "ended without a merge", no `.timeline-item__bubble` element contains "ended without a merge", and the view has no `queued-composer-message` row
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is TASK-1.2's lead thread

### Requirement: A lead started by a thread message leads its task

When a thread in a task worktree has no role yet, carries the app flag `pi-gui-workflow-lead` or `pi-gui-started-by`, and starts a run on a `pi-gui.thread-message` message, the lifecycle SHALL assign its role from it as from a typed first message. A thread that is not a child and whose message has no role header SHALL become the task lead. Without either flag, a thread message SHALL give no role.

Why: a lead's brief is a thread message, which raises no input event.

#### Scenario: A thread started by a thread message becomes the lead

- **WHEN** the lifecycle extension runs in a task worktree that has OpenSpec and no task state, the thread has no saved role, no parent and no user message, it carries the flag `pi-gui-workflow-lead` set to a workflow thread's session id, and a run starts on a custom message of type `pi-gui.thread-message` with the text "Work on backlog task TASK-9.1: Parser. It is a subtask of TASK-9."
- **THEN** the system prompt the extension returns for that run contains "# Your role: task lead"
- **AND** the worktree's task state is at stage "discuss"

#### Scenario: A thread message does not make a thread without either flag the lead

- **WHEN** the lifecycle extension runs in a task worktree that has OpenSpec and no task state, the thread has no saved role, no parent, no user message, and neither the flag `pi-gui-workflow-lead` nor the flag `pi-gui-started-by`, and a run starts on a custom message of type `pi-gui.thread-message` with the text "FYI: the other thread is done."
- **THEN** the system prompt the extension returns for that run does not contain "# Your role: task lead", and the message it returns, if any, does not contain "role Lead"
- **AND** the worktree has no task state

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

#### Scenario: A saved Workflow tab is kept for workflow threads only and cannot be closed

- **WHEN** `decodeTaskWorkbenchTemplate` gets a saved layout with the tools `changes` and `workflow` and the selection `workflow`; `withPinnedTabs` gets that layout with `workflowThread` true, and then false; `effectiveWorkbenchView` gets the default layout from `initialWorkbenchView` three times: with `workflowThread` true and `hasSavedLayout` false, with `workflowThread` true and `hasSavedLayout` true, and with `workflowThread` false and `hasSavedLayout` false; `reduceWorkbench` gets a `close-tool` action for `workflow` on the decoded layout, and an `activate-tool` action for `workflow` on the default layout
- **THEN** the decoded layout has the tools [changes, workflow] and the selection `workflow`
- **AND** with true the tools are [intent, workflow, changes] and the selection is still `workflow`; with false the tools are [intent, changes] and the selection is `changes`
- **AND** `effectiveWorkbenchView` returns, in order: a hidden layout with the tools [intent, workflow, changes] and the selection `workflow`; a hidden layout with the tools [intent, workflow, changes] and the selection `changes`; and a hidden layout with the tools [intent, changes] and the selection `intent`
- **AND** the `close-tool` action returns the same layout object
- **AND** the `activate-tool` action returns a visible layout with the tools [changes, workflow] and the selection `workflow`

### Requirement: A workflow thread's sidebar row shows the epic's progress

A workflow thread's sidebar row SHALL show the subtitle "<merged> of <total> merged", then " - <n> needs you", " - <n> failed", " - <n> running" for each n above zero, counted like the board summary. It SHALL update live, end in an ellipsis instead of wrapping, and give its full text as tooltip and accessible description. No other row SHALL show it.

#### Scenario: Progress counts and subtitle text

- **WHEN** `workflowCounts` and `workflowProgressText` get a workflow with seven subtasks: two merged, one running whose lead has an open confirm card, one running whose lead has no open card, one failed and two waiting; and then a workflow with three waiting subtasks
- **THEN** the first counts are total 7, merged 2, needs you 1, failed 1 and running 1, and the text is "2 of 7 merged - 1 needs you - 1 failed - 1 running"
- **AND** the second text is "0 of 3 merged"

#### Scenario: The sidebar row shows workflow progress and updates live

- **WHEN** the workflow from "The board shows in the Workflow tab, not above the transcript" has started the leads of TASK-1.2 and TASK-1.3, and TASK-1.2's card is open; the user selects the "Epic workflow" row and clicks "Toggle side panel"; then creates and selects the Local thread "Plain thread"; then TASK-1.3's lead state becomes stage done and the runner runs; then the user selects the "Epic workflow" row again
- **THEN** in the Workflow tab, `workflow-summary` first reads "1 of 4 done", "1 needs you" and "1 running", and contains no "failed"
- **AND** the sidebar holds exactly one `workflow-progress` element, inside the "Epic workflow" row, and it reads "1 of 4 merged - 1 needs you - 1 running"
- **AND** its `title` attribute is that text, and the row's `.session-row__select` button has that text as its accessible description
- **AND** at the default sidebar width its `scrollWidth` is greater than its `clientWidth`, its computed `text-overflow` is "ellipsis", and its height is less than twice its computed font size
- **AND** after the runner runs, while "Plain thread" is still selected, it reads "2 of 4 merged - 1 needs you - 1 running"
- **AND** after the user selects the "Epic workflow" row again, the Workflow tab is selected and `workflow-summary` reads "2 of 4 done", "1 needs you" and "1 running", and contains no "failed"

### Requirement: An approved plan's tool result says so

The result of `propose_epic_plan` SHALL carry `details.workflowApproved` set to `true` only when the user approved the plan and pi-gui stored the workflow. Every other result SHALL carry no `workflowApproved`.

#### Scenario: Only a stored plan marks its result

- **WHEN** the tool runs with a fake Backlog.md list and a fake card: a valid plan the user approves in thread "a"; the same plan again in thread "a"; an edge waiting on TASK-9 in thread "b"; the valid plan that the user approves in thread "lost-race", where storing the workflow fails because another call stored one first; and the valid plan that the user declines in thread "b"
- **THEN** only the first result has `details.workflowApproved` equal to `true`, and the other four have no `workflowApproved`

### Requirement: The read-only rule lives in one shared function

`readOnlyEntryOf` in `apps/desktop/contracts/task-threads.ts` SHALL say whether a thread is read-only and which thread the user chats with instead. It SHALL return the workflow thread (kind "workflow") when the thread's top thread leads a node of a workflow, whatever its status. Else it SHALL return the task lead (kind "lead") for a task thread other than its lead. Else it SHALL return undefined. The composer SHALL take its task and workflow read-only decisions from it.

#### Scenario: Each kind of thread gets its read-only entry

- **WHEN** `readOnlyEntryOf` gets a state with a workflow thread W in a primary workspace; a workflow node with status "merged" whose lead L lives in a workspace with `kind: "worktree"` and `usesOpenSpec: true`; in L's workspace an implementer I (link from L with `role: "implementer"`), a helper H (link from L with no `role`) and a helper HH of I (link from I with no `role`); a task lead T in a second workspace with `kind: "worktree"` and `usesOpenSpec: true`, in no workflow, with an implementer TI (link from T with `role: "implementer"`); and a plain thread P in the primary workspace with a child PC (link from P with no `role`)
- **THEN** for L, I, H and HH it returns `{ kind: "workflow", thread: W }`
- **AND** for TI it returns `{ kind: "lead", thread: T }`
- **AND** for W, T, P and PC it returns undefined

### Requirement: Workflow subtasks are read-only

When a workflow subtask lead, or one of its workers or helpers, is selected, the app SHALL show the read-only box instead of the message box. The box SHALL show the workflow notice, the disabled model chip, the context meter and a "Chat with Workflow" button that selects the workflow thread. It SHALL have no "Chat with Lead" button and no control that could send or unlock. This overrides Chat with Lead from `task-thread-pills` for these threads.

#### Scenario: A subtask lead and its worker are read-only, and Chat with Workflow returns

- **WHEN** in the desktop app the workflow of TASK-1 runs and TASK-1.2 has its lead, the lead starts a child thread with the prompt "Role: implementer | Effort: low | Task: Second", the user expands the workflow in the sidebar and clicks the lead's row, then clicks "Chat with Workflow", then clicks the lead's row again, then clicks the "Implementer" tab, then clicks "Chat with Workflow"
- **THEN** while the lead is shown, and again while the implementer is shown, `[data-testid="composer-read-only"]` holds exactly one `.composer__read-only-notice` element, whose whole text is "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.", and it holds at least one `.model-selector__badge` with every `.model-selector__badge` disabled, a `.context-meter` element and a button named "Chat with Workflow"
- **AND** in those two states the "Task threads" tablist holds the tabs "Lead" and "Implementer", the page has no button named "Chat with Lead", no `[data-testid="composer"]` and no `[data-testid="send"]`, the `footer.composer` element has no `textarea`, no `input` and no element with a `contenteditable` attribute whose value is not "false", and the page has no button named "Attach files", "Send message" or "Stop run"
- **AND** in those two states every enabled `button` inside `[data-testid="composer-read-only"]` is either the "Chat with Workflow" button or a `.context-meter__ring`
- **AND** after each of the two clicks on "Chat with Workflow", `window.piApp.getState().selectedSessionId` is the workflow thread's session id, `[data-testid="composer-read-only"]` is gone, and `[data-testid="composer"]` is visible and editable

### Requirement: Finished leads of every outcome are archived with their workers

When the runner finds a subtask merged or failed and its lead's task state at done, with any outcome, it SHALL archive the lead's workers and then the lead, as the sidebar's Archive does, without a card, and save that it did. It SHALL archive the lead only while it is idle and never stop it. A failed archive SHALL be tried again on a later run. Each lead is archived at most once. A failed subtask whose lead never reached done SHALL NOT be archived.

#### Scenario: A lead archive that fails or finds the lead busy is tried again later

- **WHEN** the runner runs twice over a workflow with TASK-1.2 and TASK-1.3 merged, each lead at done with no outcome and with one worker, through the real workspace owner over a fake store whose guarded idle archive fails once with "write failed" for TASK-1.2's lead, and whose TASK-1.3 lead starts a run while TASK-1.3's worker is being archived in the first run
- **THEN** after the first run TASK-1.2's lead is not archived and its subtask is not marked; after the second run it is archived and marked
- **AND** TASK-1.3's lead was never stopped, is not archived and is not marked, and its worker is archived

### Requirement: An archived closed subtask stays actionable

The archive SHALL NOT change a subtask's status. A closed subtask SHALL stay "Failed" on the board, its "ended without a merge" message SHALL still reach the workflow thread, and `update_epic_plan` SHALL still accept it in `satisfied`. The workflow lead instructions SHALL say that pi-gui archives the lead and its workers when the task ends, whatever the outcome.

#### Scenario: Finished leads of any outcome are archived with their workers

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges, the leads of TASK-1.2 and TASK-1.4 each start a worker thread, the lead task states become: TASK-1.2 done with no outcome, TASK-1.3 done with outcome completed, TASK-1.4 done with outcome closed, every lead is idle, and the runner runs twice
- **THEN** the archived threads are exactly the three leads and the two workers, the workflow thread is still the selected thread, and the worktree folders of the three leads are removed
- **AND** the workflow thread's transcript holds a message that starts with "Subtask TASK-1.4 (" and contains "ended without a merge: its lead closed it.", and the board rows read TASK-1.2 "Done", TASK-1.3 "Done" and TASK-1.4 "Failed"

#### Scenario: The workflow lead instructions say every ending archives

- **WHEN** the lifecycle prompt `plugins/lifecycle/prompts/workflow-lead.md` is read
- **THEN** it contains "pi-gui archives this thread and its workers when the task ends, whatever the outcome." and does not contain "ends merged or completed"

### Requirement: A lifecycle thread confirms an understanding before the plan card

Where the task lifecycle is active, the lifecycle plugin SHALL block `propose_epic_plan` while the task state has no `understanding`. The reason SHALL say to confirm one first with `set_stage` and `stage: "discuss"`. A blocked call shows no card and stores nothing. Outside the lifecycle, or with an `understanding`, the call SHALL NOT be blocked.

#### Scenario: The plan tool is blocked until the understanding is confirmed

- **WHEN** the lifecycle plugin's `tool_call` handlers get a `propose_epic_plan` call from a lead in a task worktree whose task state is stage discuss with no `understanding`, then the same call after the task state gains an `understanding`, then the same call in a git checkout that is not a task worktree
- **THEN** the first call gets `block: true` with a reason that contains `set_stage`, `"discuss"` and `understanding`; the second and third calls are not blocked

### Requirement: Only a workflow thread that is no subtask lead decides its plan changes

A thread SHALL decide its plan changes only when its `design` value is "lead" and it is not a workflow subtask lead, also when that lead runs a workflow of its own. For every other thread the card SHALL show and `lead_decisions` SHALL be ignored. A change saved with no card SHALL be checked against this rule again in the step that saves it. `propose_epic_plan` SHALL always show its card.

#### Scenario: Only a workflow thread that is no subtask lead decides its plan changes

- **WHEN** an app state has a workflow thread W whose subtask TASK-1.2 has the lead L, and L runs a workflow of its own; and the shared rule is asked for W and for L, first with every type at "ask", then with W and L each pinning `design` to "lead", then with no pins and the project default of `design` at "lead"
- **THEN** W decides in the second and the third case only, and L decides in none
- **AND** with L calling `update_epic_plan` for a valid change with a complete `lead_decisions.design` in the third case, the card "Change the TASK-1.2 workflow?" is shown, its options carry the `decisionType` `design`, and after the user confirms no decision entry is posted and the reply says the user approved the change

#### Scenario: A switch to Ask me before the save stops a change with no card

- **WHEN** the thread decides its plan changes, `update_epic_plan` is called with `drop` TASK-1.6 and a complete `lead_decisions.design`, and the thread stops deciding after the tool read the rule and before the save
- **THEN** the reply says that the user must approve the change on a card and that nothing was changed, no card is shown, no entry is posted, and the saved workflow is exactly as before the call
- **AND** the same call made again shows the card "Change the TASK-1 workflow?"

### Requirement: A saved plan decision always reaches the thread

The decision entry SHALL be saved in one write with the plan it belongs to. It SHALL stay saved until the thread's session file has it. Until then pi-gui SHALL try again on each pass of the runner, also after a restart of the app or of the thread's runtime. The thread SHALL get each entry once.

#### Scenario: A decision entry that was lost after the save is posted later, once

- **WHEN** the thread decides its plan changes; `update_epic_plan` is called with `drop` TASK-1.6 and a complete `lead_decisions.design`, and posting the entry fails with "The pi runtime process exited"; then a new workflow owner over the saved records runs three passes, where the thread answers "not in the session file yet" to the first and "in the session file" to the second
- **THEN** after the call the saved workflow has no TASK-1.6 and holds the one entry, and the workflow the window gets does not have it
- **AND** the first two passes post that entry with the same id, the saved workflow holds no entry after the second, and the third pass posts nothing

#### Scenario: A note posted by id is in the thread once and is reported only when it is saved

- **WHEN** a real pi session with a scripted model is in a run, and the driver is asked twice to add the note "n1"; the run ends and it is asked again; and the session is closed and opened and it is asked once more
- **THEN** both calls during the run answer false, and the transcript does not have the note yet; both later calls answer true; and the transcript has the note exactly once

### Requirement: A plan change the workflow lead decides shows no card and posts a decision entry

A thread that decides its plan changes SHALL pass `lead_decisions.design` with why, cost and impact to `update_epic_plan`. A missing or empty field SHALL be refused with nothing changed. After the change is saved, and only then, one `pi-gui.decision` entry of type `design`, decided by the workflow lead, SHALL say what changed. No card SHALL show.

#### Scenario: On Lead decides a plan change is saved with no card and one decision entry

- **WHEN** the workflow of TASK-1 is as in the scenario "An approved plan change is saved", the backlog also has TASK-1.8, the thread decides its plan changes, and `update_epic_plan` is called with `satisfied` TASK-1.2, `drop` TASK-1.6, `add` TASK-1.8, the edges "TASK-1.4 waits on TASK-1.2" and "TASK-1.5 waits on TASK-1.3", and `lead_decisions.design` with the why "A.", the cost "None." and the impact "B."
- **THEN** no card is shown, and the saved workflow has TASK-1.2 merged, no TASK-1.6, TASK-1.8 waiting on nothing, TASK-1.4 waiting on TASK-1.2 only and TASK-1.5 waiting on TASK-1.3 only
- **AND** exactly one `pi-gui.decision` entry is posted, with type `design`, `decidedBy` "workflow-lead", the why "A.", the cost "None.", the impact "B." and the what "Changed the TASK-1 workflow. Count as done: TASK-1.2. Drop: TASK-1.6. Add: TASK-1.8. TASK-1.5 waits on TASK-1.3. TASK-1.8 waits on nothing."
- **AND** the reply says "You changed the plan" and does not say that the user approved

#### Scenario: On Lead decides a refused or out of date plan change saves nothing and posts no entry

- **WHEN** the thread decides its plan changes, and `update_epic_plan` is called, once each, with: a valid change and no `lead_decisions`; the same change with a `lead_decisions.design` whose cost is " "; `drop` naming a running subtask with a complete `lead_decisions.design`; and `drop` TASK-1.6 with a complete `lead_decisions.design`, where TASK-1.4 starts running after the tool read the workflow and before the save
- **THEN** the first two replies name `lead_decisions.design` and the missing fields: "why", "cost" and "impact" in the first, only "cost" in the second; the third says that only a waiting subtask can be dropped; the fourth says that nothing was changed and to decide again
- **AND** no call shows a card or posts an entry, and the saved workflow is as before the first call, apart from TASK-1.4 being running

#### Scenario: On Lead decides a plan change shows a decision entry and no card in the app

- **WHEN** the Electron app runs a workflow of TASK-1 that the user approved on the plan card, the user sets "Design and plan approval" to "Lead decides" in the thread's Decisions control, TASK-1.4 "Late" is then filed under TASK-1 in the backlog, and the workflow thread calls `update_epic_plan` with `add` TASK-1.4, the edges "TASK-1.3 waits on TASK-1.2" and "TASK-1.4 waits on TASK-1.2", and `lead_decisions.design` with the why "TASK-1.4 is in the epic.", the cost "One more lead." and the impact "TASK-1.4 joins the epic."
- **THEN** the transcript has one `[data-testid="timeline-decision"]` element with `data-decided-by` "workflow-lead" that contains "Decided by the workflow lead", "Design and plan approval", "Add: TASK-1.4.", and the why, the cost and the impact
- **AND** the thread shows no `[data-question-card]`, the board shows a row for TASK-1.4, and the saved workflow has TASK-1.4 waiting on TASK-1.2

### Requirement: The workflow agent's instructions say who decides plan changes

When the thread decides its plan changes, the workflow agent's instructions SHALL say so and name `lead_decisions.design`. Otherwise they SHALL say that a new task joins the running workflow only when the user agrees.

#### Scenario: The workflow agent is told who decides plan changes

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once for a thread that decides its plan changes and once for a thread that does not
- **THEN** the first contain "It joins the running workflow only when you add it with update_epic_plan." and "Changes to this workflow's plan are yours to decide.", name `lead_decisions.design`, and do not contain "only when the user agrees"
- **AND** the second contain "It joins the running workflow only when the user agrees and you add it with update_epic_plan." and do not contain "Changes to this workflow's plan are yours to decide."

### Requirement: The workflow thread skips a subtask as a plan change

`update_epic_plan` SHALL take `skip`, a list of subtask IDs to leave out of this run. Only a waiting or failed subtask SHALL be skipped. A skip SHALL follow the approval rules of every other plan change. A skipped subtask SHALL stay in the workflow with status skipped, keep its lead and its dependencies, and lose its error. pi-gui SHALL NOT change its backlog task or its lead thread. A refused, declined or out of date change SHALL change nothing.

#### Scenario: An approved skip is saved

- **WHEN** a workflow of TASK-1 has TASK-1.2 failed with a lead and an error, TASK-1.4 waiting on TASK-1.2, TASK-1.5 waiting on TASK-1.4, and TASK-1.6 waiting; and `update_epic_plan` is called with skip TASK-1.2 and TASK-1.6, and the user confirms
- **THEN** exactly one card was shown, and it contains "Skip: TASK-1.2, TASK-1.6."
- **AND** the saved workflow has TASK-1.2 skipped with its lead kept and no error, and TASK-1.6 skipped
- **AND** every other subtask is unchanged, and TASK-1.4 still waits on TASK-1.2
- **AND** the description of `update_epic_plan` names skipping a waiting or failed subtask
- **WHEN** the same call, with `lead_decisions.design`, is made over the same first workflow in a thread that decides its plan changes
- **THEN** no card is shown, the same workflow is saved, and the saved decision entry contains "Skip: TASK-1.2, TASK-1.6."

#### Scenario: Skips that are refused, declined or out of date change nothing

- **WHEN** `update_epic_plan` is called with skip for a running subtask; for a merged subtask; for an ID that is not in the workflow; for a failed subtask that is also in satisfied; and for a waiting subtask that is also in drop
- **THEN** each reply names the subtask and the reason, no card is shown, and the workflow is unchanged
- **WHEN** a valid skip is declined; and another valid skip is confirmed after the subtask's status changed while the card was open
- **THEN** neither skip is saved

#### Scenario: A skipped subtask stays skipped over later runs and its dependents start

- **WHEN** TASK-1.2 is failed with a lead whose task state is at done with outcome closed, and TASK-1.3 waits on TASK-1.2; a skip of TASK-1.2 is saved through the workflow owner's `changeWorkflow`; the runner runs; the lead's task state changes to outcome completed; and a new runner over the saved workflow runs
- **THEN** after each run TASK-1.2 is saved skipped with the same lead, and TASK-1.3 has a lead
- **AND** TASK-1.2's lead was not archived, and the workflow thread got no message about TASK-1.2

### Requirement: A skipped subtask shows as skipped, not as done or failed

A skipped subtask's board row SHALL read "Skipped" with its own status icon. It SHALL count as neither merged nor failed, and SHALL get no banner entry. The board summary SHALL show "<n> skipped" and the sidebar subtitle SHALL end with " - <n> skipped" when n is above zero. A step SHALL be complete when each of its subtasks is merged or skipped. A subtask SHALL NOT read as blocked by, or waiting on, a skipped one.

#### Scenario: A skipped subtask is settled but neither done nor failed

- **WHEN** the board and progress functions get a workflow with TASK-1.1 merged, TASK-1.2 skipped, TASK-1.3 failed, TASK-1.4 waiting on TASK-1.2, and TASK-1.5 waiting on TASK-1.2 and TASK-1.4
- **THEN** the counts are total 5, merged 1, failed 1, skipped 1, needs you 0 and running 0, and the progress text is "1 of 5 merged - 1 failed - 1 skipped"
- **AND** TASK-1.2 reads "Skipped", TASK-1.4 reads "Ready - queued", and TASK-1.5 waits on TASK-1.4 only
- **AND** the only attention entry is TASK-1.3
- **AND** step 1 is not complete; when TASK-1.3 is skipped too, step 1 is complete with 1 done

#### Scenario: A skipped subtask shows on the board

- **WHEN** in the app TASK-1.1 is merged, TASK-1.2's lead closed its task so its row reads "Failed", and TASK-1.3 waits on TASK-1.2; and the workflow thread calls `update_epic_plan` with skip TASK-1.2 and the user confirms the card
- **THEN** `workflow-summary` contains "1 of 3 done" and "1 skipped" and no "failed", and no banner entry is shown
- **AND** step 1 shows a check; after the user expands it, the TASK-1.2 row reads "Skipped", has `data-status="skipped"`, and has a visible `workflow-status-icon` with `data-icon="skipped"`
- **AND** TASK-1.3 gets a lead

#### Scenario: A skipped subtask reaches the phone as a waiting row that reads Skipped

- **WHEN** the open workflow thread's board is projected for the phone with one merged and one skipped subtask
- **THEN** the skipped subtask's row has kind `waiting` and label "Skipped", and the board has `merged` 1 and `failed` 0

### Requirement: The workflow thread is told that it can skip a subtask

The message about a failed subtask and the workflow agent's instructions SHALL name `skip` as an option next to counting the subtask as done. When the user decides plan changes, both SHALL say to ask with `ask_user` first.

#### Scenario: The workflow thread is told that it can skip a subtask

- **WHEN** the runner saves a subtask as failed because its lead closed it, once in a thread where the user decides plan changes and once in a thread that decides them itself; and the workflow agent's instructions are built for the first thread
- **THEN** both messages contain "satisfied" and "skip"; the first contains "ask_user" and the second does not
- **AND** the instructions have one line that contains "skip", "update_epic_plan" and "ask_user"

### Requirement: A card shown again after a launch is sent and recorded once

A card of a lead, a worker or a helper that is shown again after a launch SHALL be sent to its entry point's agent only once every card that was open is shown again, and only when the entry point shows no card of its own about it. A card the entry point's agent wrote for the user that is shown again SHALL keep the card it is about and the answer of each option, SHALL NOT be closed as stale, and its pick SHALL go on to that card with no message to the agent. `answer_subtask_question` SHALL answer a card shown again as before.

#### Scenario: A lead's card shown again after a launch is not sent or recorded again

- **WHEN** the workflow owner runs over a fake host where workflow W1's `question` setting is "lead" and its lead L1 has an open `select` card marked `askUser` and `restored` (id q1) and an open confirmation "Approve design: A" with `decisionType` "design", marked `restored` (id d1); W1's thread shows a `restored` choice card of its own that passes its pick on to d1, with the options "Approve (recommended)" (answer "Confirm") and "Send it back" (answer "Decline"); and the relay runs twice
- **THEN** W1's thread got no message
- **AND** after the owner is told that the cards are shown again, and the relay runs once more, W1's thread got exactly one message, for q1, and a check for stale cards closes nothing
- **AND** answering q1 from W1's thread with "Postgres" answers exactly L1's card q1 with the value "Postgres"
- **AND** after the pick "Approve (recommended)" on W1's own card is settled, L1's card d1 is answered with confirmed true, and W1's thread still got one message only
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "a lead's card shown again after a launch is sent only when its entry point shows no card about it"`

#### Scenario: A card that passes its pick on is shown again with its link

- **WHEN** an extension opens a choice card with the options "Keep Postgres" and "Move to SQLite" that names the thread it is about and passes its pick on to the card "q1" with the answers "Postgres" and "SQLite", the session is closed while the card is open, and a new driver shows the card again
- **THEN** the card shown again has the same title, options, `askUser`, `decisionType`, thread and answers to pass on, and is marked `restored`
- **AND** after the option "Move to SQLite" is picked, the card's record has that outcome, the catalog marks no question open for the thread, the thread's queue is empty, and no model request was made
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a card that passes its pick on is shown again with its link, and its pick sends its thread no message" packages/pi-sdk-driver/test/restored-questions.test.mts'`

### Requirement: Every choice and confirmation of a lead goes to the workflow lead

pi-gui SHALL send every open choice and confirmation of a subtask lead to the workflow lead, as one message, once, and SHALL NOT show it to the user. The setting of the card's type in the workflow thread SHALL say who decides. A card's type is the one the `lead-decisions` capability gives every card: its `decisionType`, else `question`. On "lead" the workflow lead answers the card. On "ask" pi-gui SHALL refuse the workflow lead's own answer, and SHALL refuse an answer passed on as the user's until the workflow lead put the card to the user and that card closed with no pick. The board SHALL still count a card the user decides as waiting for the user. A text prompt SHALL go to no agent.

#### Scenario: Every choice and confirmation of a lead goes to the workflow lead, which decides only the types set to Lead decides

- **WHEN** the workflow owner runs over a fake host where workflow W1 of EPIC-W1 has the settings `design` "lead", `backlog` "lead" and `question` "ask", its lead L1 of TASK-1.2 has an open confirm card "Approve design: A" with `decisionType` `design` (id d1), an open `select` card "Which database?" marked `askUser` with `decisionType` `question` (id q1), an open `select` card marked `askUser` with `decisionType` `backlog` (id o1), an open `select` card "Mark done" with `decisionType` `done` (id m1), an open confirm card "Approve design: B" with no `decisionType` (id x1), an open `select` card marked `askUser` with no `decisionType` (id n1), an open `select` card "Allow a forced git command?" with the options "Allow once" and "Refuse" and no `decisionType` (id g1) and an open text prompt (id i1), and the relay runs twice
- **THEN** W1's thread got exactly seven messages, one for each card but i1; the messages for d1 and o1 say that the type is set to Lead decides and that the agent decides, and end with "Only when the answer is the user's own to give, put it to them with put_subtask_question_to_user and ask_reason."; the messages for q1, m1, x1, n1 and g1 contain "so the user decides and you do not." and do not contain "decided_by workflow"; the message for q1 contains "asks this with ask_user", and the one for g1 "shows this card. Its lead waits for the answer."
- **AND** the cards of L1 that the board counts as waiting for the user are exactly q1, m1, x1, n1, g1 and i1
- **AND** answering q1, m1, x1, n1, g1 or i1 from W1's thread returns a refusal and answers no card, with no decision, with `decided_by` "workflow" and with `decided_by` "user"; the refusal of the workflow lead's own answer to q1 reads "Other questions is set to Ask me for this thread, so the user decides. Put the question to the user with put_subtask_question_to_user first. Nothing was answered."; and answering d1 with `decided_by` "workflow" and an empty cost returns a refusal and answers no card
- **AND** answering d1 with "Confirm", `decided_by` "workflow", a reason, a cost and an impact answers L1's card d1 with confirmed true and notes L1's thread with a decision entry that contains "Decided by the workflow lead"
- **AND** putting a card to the user is refused, with "Nothing was shown.", for an unknown id, for i1, with one option, with an option that has no answer, with two labels that differ only in case, with an empty context, for the confirmation x1 with an answer that is not "Confirm" or "Decline", and for o1 with no `ask_reason`
- **AND** putting q1 to the user with the question "Which database do we keep?", the context "Postgres is what the epic names." and the options "Keep Postgres (recommended)" (answer "Postgres") and "Move to SQLite" (answer "SQLite. Remove the Postgres code.") gives the card title: that question; that context; "---"; `Asked for subtask TASK-1.2 (Title TASK-1.2) of the epic workflow for EPIC-W1. Its own question: "Which database?"`; and "Your pick sends this answer there:" with one line per option; with the decision type `question`, the subtask of TASK-1.2, L1 as the thread it is about, and the card q1 with the two answers to pass on
- **AND** while that card is open, putting q1 again is refused and so is answering q1 with `decided_by` "user"; settling the pick "Move to SQLite" answers L1's card q1 with the value "SQLite. Remove the Postgres code." notes L1's thread with "Decided by the user, passed on by the workflow thread: SQLite. Remove the Postgres code.", and notes W1's thread with "Answered a question from TASK-1.2 (Title TASK-1.2): Which database?", that answer, "Decided by: the user" and "Reason: The user picked it on your card."
- **AND** after n1 is put to the user and its card is settled with no pick, W1's thread gets one more message, which contains "The user closed your card about question n1 without a pick."; answering n1 with `decided_by` "workflow" is still refused; and answering n1 with "MySQL" and `decided_by` "user" answers L1's card n1
- **AND** x1 put to the user with the options "Approve (recommended)" (answer "Confirm") and "Send it back" (answer "Decline"), and settled with "Send it back", answers L1's card x1 with confirmed false; and o1 put to the user with an `ask_reason` gives a card whose context starts with "**Why you are asked:**", the reason on one line and "(Backlog and out-of-scope findings is set to Lead decides.)"
- **AND** after g1 is put to the user and W1's thread shows that card, a check for stale cards closes nothing while L1's card g1 is open, and it leaves a card of W1 marked `restored` whose own card is not open; once g1 is answered elsewhere, the check closes W1's card about g1, as cancelled, and W1's thread gets no message
- **AND** after W1's `design` setting changes to "ask", a new confirm card of L1 with `decisionType` `design` is sent once, with "Design and plan approval is set to Ask me", and is among the cards the board counts
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "every choice and confirmation of a lead goes to the workflow lead, which decides only the types set to Lead decides"`

### Requirement: A lead's cards reach the user through the workflow lead

A workflow lead's choice or confirmation SHALL reach the user only as a card the workflow thread's agent wrote about it, labelled with the subtask's ID and title. Several such cards MAY be open at once; the workflow thread SHALL show them one at a time. A lead's text prompt SHALL show in the workflow thread as it is, after the thread's own cards, labelled with the subtask. The user's answers there SHALL reach the lead's cards. The lead SHALL keep the record of its own card, with its tabs; the workflow thread SHALL hold the record of the card its agent wrote.

#### Scenario: A lead's cards reach the user through the workflow lead, and its text prompt shows as it is

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges and a project extension that makes TASK-1.2's lead open a confirm card "Approve design: A" with the tabs "Proposal" and "Design", TASK-1.3's lead open a pick card "Which store?" with the options "Disk" and "Memory", and TASK-1.4's lead open a text prompt "Which region?"; the scripted model of the workflow thread puts each card it must not decide to the user with `put_subtask_question_to_user`, as the question "About: <the card's heading>" with the context "The lead needs this from you." and one option "Pick <option>" for each option of a choice, or the options "Approve" (answer "Confirm") and "Send back" (answer "Decline") for a confirmation, and then replies "I put it to you."; and the user selects the workflow thread once all three are open
- **THEN** the workflow thread's transcript has, both open at the same time, a question record "About: Approve design: A" whose `[data-testid="question-record-subtask"]` reads "TASK-1.2 Second" and a question record "About: Which store?" labelled "TASK-1.3 Third", and no question record "Which region?"
- **AND** the workflow thread shows one `[data-question-card]` at a time and no dialog; the card "About: Approve design: A" is labelled "TASK-1.2 Second" and the card "About: Which store?" is labelled "TASK-1.3 Third"; the user ticks "Approve" on the first and "Pick Disk" on the second, each followed by the send button, in the order the cards show
- **AND** then the workflow thread shows no question card and one dialog "Which region?" labelled "TASK-1.4 Fourth"; after the user types "eu" and submits, the extension's log shows that TASK-1.2's lead got confirmed, TASK-1.3's lead got "Disk" and TASK-1.4's lead got "eu"
- **AND** the workflow thread's transcript then has exactly two question records with a subtask label, with the outcomes "Approve" and "Pick Disk", and no question record there shows a tab
- **AND** after the user selects TASK-1.2's lead thread, its transcript has one question record, "Approve design: A", with the outcome "Confirm" and no subtask label, which expanded shows the tabs "Proposal" and "Design"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's cards reach the user through the workflow lead, and its text prompt shows as it is"`

### Requirement: A workflow thread's system prompt says how the agent stands between the user and the leads

pi-gui SHALL add a "workflow agent" section to the system prompt of every run of a thread that runs a workflow, and to no other thread. It SHALL say that the agent stands between the user and the leads: that every choice and confirmation of a lead, a worker or a helper comes to it as a message, that the user sees none of them, and that a lead's card never goes to the user as it is. It SHALL name the decision types the agent decides now, which it answers with a reason, a cost and an impact, and the types the user decides, which it always puts to the user with `put_subtask_question_to_user` and never answers itself. It SHALL say how to put a card to the user: in its own words, checked against the epic, with what each option gives and costs, with one recommended option first, and with the answer each option sends. It SHALL say that a reply in text is answered first and then passed on, and that a question is never put in reply text. It SHALL cover scope discipline, the smallest change that solves the subtask's problem, with the subtask's acceptance criteria as a proposal, and one small mergeable pull request per subtask. It SHALL say that a card with no type of its own has the type "Other questions".

#### Scenario: The workflow agent instructions load only in workflow threads

- **WHEN** the workflow runtime extension's `before_agent_start` handler runs once for a thread whose `workflowOf` returns the workflow of TASK-1 and whose `design` setting is "lead", and once for a thread whose `workflowOf` returns null
- **THEN** the first returns a system prompt that keeps the original prompt and adds the heading "You run an epic workflow" with the texts "TASK-1", "backlog task", "smallest change that solves the subtask's problem", "acceptance criteria are a proposal", "small pull request", "ask_user", "answer_subtask_question", "put_subtask_question_to_user", "Design and plan approval" and "cost"
- **AND** the second returns no change to the system prompt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent instructions load only in workflow threads"`

#### Scenario: The workflow agent is told that it stands between the user and the leads, and which types it decides

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once with every type at "ask", once with `question` at "lead" and once with every type at "lead"
- **THEN** the first contain "The user sees none of these cards: the user reads only what you put to them.", "So a lead's card never goes to the user as it is.", "- You decide no card yourself.", the line that starts "- The user decides these types: Other questions, Backlog and out-of-scope findings, Intent and scope," and ends "Put such a card to the user with put_subtask_question_to_user, always. You may not answer it yourself, also when you are sure of the answer: recommend that answer on your card.", "- Do not copy the lead's card.", "when the work it asks about is not needed for the epic's goal, say so on your card and recommend that answer.", "Recommend one option, put it first and end its label with (recommended).", "The card stays open, and pi-gui passes the user's pick on by itself.", "Never put a question to the user in your reply text" and "- For a question of your own, about the epic or its plan, use ask_user."; and contain neither "ask_reason" nor "decided_by workflow"
- **AND** the second contain "- You decide these types: Other questions. Answer such a card with answer_subtask_question", "pick the narrower option that can be undone, and say so in the cost and the impact.", "Then call put_subtask_question_to_user with ask_reason, one sentence on why the user must answer.", "- The user decides these types: Backlog and out-of-scope findings, Intent and scope," and "- Other questions are yours to decide in this thread: for a question of your own, ask_user shows no card and takes your own decision."; and do not contain "You decide no card yourself."
- **AND** the third contain "- The user set every type to Lead decides." and not "The user decides these types"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told that it stands between the user and the leads, and which types it decides"`

### Requirement: A subtask lead asks the workflow thread before it merges

A subtask lead at monitor with a ready pull request SHALL offer the same merge card as any other task lead. The card SHALL go to the workflow thread like every other card of a lead. The "Merge" setting of the workflow thread SHALL say who decides: the user on "Ask me", the workflow lead on "Lead decides". Before a Merge answer the task SHALL NOT join the merge queue.

#### Scenario: A subtask lead's merge card goes through the workflow thread, and the answer comes back

- **WHEN** in the desktop app the lead of TASK-1.2 is idle at monitor with a ready PR #21, and "Merge" is "Ask me" for the workflow thread
- **THEN** the workflow lead gets the card as a message, and the workflow thread shows the workflow lead's own card about "PR #21 is ready. Merge it?"; until the user answers, TASK-1.2 has no merge approval and is not in the merge queue
- **AND** after the user picks the option whose answer is "Merge, keep open", TASK-1.2's task state records the merge approval `{ pr: 21, archive: false }` and TASK-1.2 is in the merge queue
- **AND** in a second run with "Merge" on "Lead decides", the user gets no card, the workflow thread shows one decision entry decided by the workflow lead, TASK-1.2's task state records `{ pr: 21, archive: false, by: "agent" }`, and TASK-1.2 is in the merge queue

#### Scenario: The workflow thread's instructions treat a merge card like any other card

- **WHEN** the workflow agent's instructions are built with every decision type on "Ask me", and again with "Merge" on "Lead decides"
- **THEN** both contain "A lead's merge card follows the Merge setting, like any other card." and "A merge approval puts the pull request in the merge queue, which merges it once every required check passed on a commit that holds the latest base."
- **AND** both contain "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words."
- **AND** neither contains "You never approve a merge" or "merges a lead's pull request by itself"

### Requirement: A merge approval says when an agent gave it

A Merge answer that an agent decided SHALL be recorded as an agent's approval, on a live card and on a card shown again after a restart. An answer SHALL count as the user's only when the user picked it on the agent's card about it, or closed that card with no pick and the agent then passes it on as the user's. An answer that is not one of the card's options SHALL approve nothing, and SHALL reach the lead as a message that starts its turn.

#### Scenario: The merge card records an agent's answer, and other text reaches the lead

- **WHEN** the lifecycle plugin runs a lead at monitor with a ready PR #21, and the merge card is answered "Merge, keep open" by an agent; in fresh worktrees the same answer comes from the user, the same answer by an agent comes as the restored answer of a card shown again, and the card is answered "Wait for TASK-1.3 first."
- **THEN** the first and third record `{ pr: 21, archive: false, by: "agent" }`, emit one join each and send one `merge-queued` message each that contains "The workflow lead approved merging PR #21"
- **AND** the second records `{ pr: 21, archive: false }`, and its message contains "The user approved merging PR #21"
- **AND** the fourth records no approval and emits no join, and the lead gets one displayed message that starts a turn and contains "Wait for TASK-1.3 first." and "the merge is not approved"

#### Scenario: An answer counts as the user's only after the user answered or closed a card about it

- **WHEN** "Merge" is "Lead decides" for a workflow thread, and its agent answers three merge cards of its leads with "Merge, keep open" and `decided_by` "user": the first with no card put to the user, the second after the user closed the agent's card about it with no pick, and the third is answered by the user's pick on the agent's card
- **THEN** the first lead's card gets the answer with `byAgent: true`, and the second and the third get it with no `byAgent`
- **AND** the message that tells the agent about the closed card contains "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words."

### Requirement: The workflow thread is told when no subtask is left to run

pi-gui SHALL send the workflow thread one message when no subtask of its workflow is running or waiting: each one is merged, skipped, or ended without a merge. The message SHALL give the counts of merged and skipped subtasks, SHALL say that this says nothing about the epic's goal, and SHALL tell the thread to check the epic's backlog task. When subtasks ended without a merge, the message SHALL also give their count and their task ids, and SHALL tell the thread to find out whether their work is still wanted, to ask the user about a subtask the user put off and did not drop, and to skip a subtask only when its work is not wanted. In that case the message SHALL wait one pass of the workflow owner. In every case it SHALL wait until the workflow thread is not running. The message SHALL be sent once for the plan as it is, also across a restart; a plan change that brings a subtask back SHALL make the next such moment count again. An archived workflow thread, a thread whose own task is at stage done, and a workflow with no subtask SHALL get no message.

#### Scenario: The workflow thread is told once when no subtask is left to run

- **WHEN** the workflow owner runs over a fake host where the workflow of TASK-1 has TASK-1.2 merged, TASK-1.3 skipped, TASK-1.4 ended without a merge and TASK-1.5 running with its lead in build; then TASK-1.5's lead reaches stage done and the owner runs; then it runs while the workflow thread is running; then it runs with the thread idle; then the workflow thread skips TASK-1.4 and the owner runs twice; then a new owner runs twice over a copy of the saved workflows; then TASK-1.4 is brought back as running and its lead reaches stage done
- **THEN** the workflow thread gets no message while TASK-1.5 runs, none in the first run after it merged, and none while the thread is running, and the workflow is not marked as told
- **AND** in the run with the thread idle it gets exactly one message, from the epic workflow TASK-1, whose lines are "No subtask of the epic workflow for TASK-1 is left to run: 2 merged, 1 skipped, 1 ended without a merge (TASK-1.4).", "A subtask that ended without a merge is still open in the plan. Find out for each one whether its work is still wanted. When the user put it off and did not drop it, ask them. Skip it with update_epic_plan only when its work is not wanted.", "This says nothing about the epic's goal. Read the epic's backlog task and check its goal and its acceptance criteria against what was merged." and "When the goal is met, finish the epic as your instructions say. When it is not, tell the user what is missing and which subtasks would close the gap, and leave this thread open."; the saved workflow is marked as told, and the workflow as the window sees it has no such mark
- **AND** the skip, the later runs and the new owner send nothing more
- **AND** while TASK-1.4 runs again the mark is gone and nothing is sent; in the first run after its lead reaches stage done the thread gets a second message whose lines are "No subtask of the epic workflow for TASK-1 is left to run: 3 merged, 1 skipped." and the last two lines of the first message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "the workflow thread is told once when no subtask is left to run"`

#### Scenario: An archived or ended workflow thread is not told that nothing is left to run

- **WHEN** the workflow owner runs over a fake host with a workflow whose only subtask is merged: once with the workflow thread archived, once with the thread's own task at stage done, and once with a workflow that has no subtask
- **THEN** no message is sent in any of the three
- **AND** the archived thread's workflow is not marked as told, the ended thread's workflow is marked as told, and the workflow with no subtask is not marked
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "an archived or ended workflow thread is not told that nothing is left to run"`

#### Scenario: A finished epic ends its own thread on the Done card

- **WHEN** in the desktop app, in a project where `gh` reports no pull request for a branch, the user starts a Worktree thread with the prompt "Run TASK-1 as a workflow", confirms the understanding card and the plan card, TASK-1.2's lead reaches stage done, a workflow tick starts TASK-1.3's lead, that lead reaches stage done, and a workflow tick runs; and the scripted model of the workflow thread answers the message that no subtask is left to run by calling `set_stage` with stage "done", the outcome "completed", a reason and a summary
- **THEN** after TASK-1.2 merged, no model request holds a message that no subtask is left to run, and the thread shows no question card
- **AND** after TASK-1.3 merged, the thread shows the card "End The epic as completed?", and after one more tick the model requests hold that message with one text only: "No subtask of the epic workflow for TASK-1 is left to run: 3 merged, 0 skipped." and its two following lines
- **AND** after the user picks "Done and archive", the workflow thread is archived
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a finished epic ends its own thread on the Done card"`

### Requirement: The workflow agent's instructions say how to finish the epic

The "workflow agent" section SHALL have a part "Finishing the epic". It SHALL say that pi-gui tells the thread when no subtask is running or waiting any more and cannot tell whether the goal is met; that the epic is over when its goal is met and no subtask is left to run, or when the user says to close it; that the thread then brings the backlog up to date and calls `set_stage` with stage "done", a reason, a summary and the outcome "completed" or "closed"; that each waiting subtask is skipped and each running one ended first; that for a subtask that ended without a merge the thread finds out whether its work is still wanted, asks the user when they put it off and did not drop it, and skips it only when it is not wanted; that the thread never tells the user that the epic is done without that call; that it leaves the thread open and says what is missing when the goal is not met; and what to do when the task lifecycle is not active in the thread's folder.

#### Scenario: The workflow agent is told how to finish the epic

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1 with every type at "ask"
- **THEN** they hold the heading "## Finishing the epic" and, each as a whole line, the bullets that start "- pi-gui tells you when no subtask is running or waiting any more: each one is merged, skipped, or ended without a merge.", "- The epic is over when its goal is met and no subtask is left to run, or when the user says to close it.", "- A subtask that is not finished stops the call from being true. First skip each waiting subtask with update_epic_plan, and have each running lead end its task. For a subtask that ended without a merge, find out whether its work is still wanted: ask the user when they put it off and did not drop it, and skip it only when it is not wanted.", "- Never tell the user that the epic is done, closed or finished without that set_stage call.", "- When the goal is not met, do not end the thread." and "- When set_stage says that the task lifecycle is not active in this folder, this thread has no stage to end."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told how to finish the epic"`

#### Scenario: A thread that runs an epic workflow ends from discuss on the Done card

- **WHEN** a lead whose host says that its thread runs an epic workflow, in a task worktree whose task state is stage discuss with the name "Faster app", with a `gh` that reports no pull request for the branch, calls `set_stage` with stage "done", the outcome "completed", the reason "Every subtask is merged and the goal is met." and the summary "The epic is finished.", and the user approves the card
- **THEN** one card is shown, titled "End Faster app as completed?", with the options "Done and archive" and "Done, keep open"
- **AND** the task state is stage done with that outcome, reason and summary, the thread is named "[Done] Faster app", and the plugin signals once that the task is done
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a thread that runs an epic workflow ends from discuss on the Done card"`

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
