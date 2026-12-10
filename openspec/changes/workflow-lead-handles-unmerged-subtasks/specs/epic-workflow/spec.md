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

### Requirement: Each started subtask runs as a normal task lead

The runner SHALL start each subtask as a parentless thread in a new project worktree at the newest `origin` base commit, so it becomes the lead. Its first message SHALL name the backlog ID; it SHALL nest under the workflow thread. A subtask SHALL have at most one active lead at any time, also across restarts. A new lead SHALL start only after the previous lead has ended and the user approved a retry with `update_epic_plan`; the runner SHALL never start a replacement lead on its own.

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

The workflow thread's view SHALL show one row per subtask with its backlog ID, title and status: "Done" when merged, "Failed" when failed, "Needs you" when started and its lead has an open card or question, and "Running" when started otherwise. A subtask not started SHALL read "Blocked: <IDs> ended without a merge" when dependencies failed, else "Waiting on <IDs>". Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open question; then the question is answered, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.1 "Done", TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed", TASK-1.3 reads "Blocked: TASK-1.2 ended without a merge" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`

## ADDED Requirements

### Requirement: The workflow thread is told when a subtask ends without a merge

When the runner saves a subtask as failed, or as merged because its lead ended with outcome completed, it SHALL send the workflow thread one message. It names the subtask, how it ended, the reason or error, and the subtasks waiting on it. For a failed subtask it says they stay blocked, to ask the user with `ask_user` first, and names `update_epic_plan`. Each ending SHALL send one message, also across restarts. Messages to one thread SHALL go one at a time, none waiting for a run to end.

#### Scenario: A failed subtask wakes the workflow thread once

- **WHEN** a fake workflow thread that takes each message at once has a workflow with concurrency 3 in which: TASK-1.2 is saved running and its lead's task state is at done with outcome closed and reason "fixed elsewhere"; TASK-1.3 is saved running with no lead, as after a restart during its start; TASK-1.4 is waiting with no dependencies and its lead start throws "no worktree"; TASK-1.5 waits on TASK-1.2; and the runner runs once, then once more, then a new runner over the saved records runs once
- **THEN** after the first run TASK-1.2, TASK-1.3 and TASK-1.4 are saved failed, and TASK-1.5 has no lead
- **AND** after all three runs the workflow thread got exactly three messages; the one about TASK-1.2 contains "without a merge", "closed", "fixed elsewhere", "TASK-1.5", "ask_user" and "update_epic_plan"; the one about TASK-1.3 contains "pi-gui stopped while starting this lead"; the one about TASK-1.4 contains "no worktree"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a failed subtask wakes the workflow thread once"`

#### Scenario: Messages to the workflow thread go one at a time

- **WHEN** the runner runs once over a workflow in which TASK-1.2 and TASK-1.3 are saved running and both leads' task states are at done with outcome closed, and the fake workflow thread holds each message until the test releases it
- **THEN** the run returns while the first message is held, and the workflow thread has been sent exactly one message
- **AND** after the test releases each held message, the thread has been sent exactly two messages, each once: the first about TASK-1.2 and the second about TASK-1.3
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "messages to the workflow thread go one at a time"`

### Requirement: A result is decided on the subtask as it is saved now

The runner SHALL run at app start, after a plan approval and every 60 seconds. In each pass it SHALL decide and save each subtask's result from the subtask as it is saved at that moment, not from a copy read earlier in the pass. A change saved meanwhile, such as a retry or a failed first message to a lead, SHALL NOT be overwritten, and each ending SHALL be told once.

#### Scenario: A change saved during a pass is not overwritten

- **WHEN** a pass of the runner waits on saving the result of TASK-1.2, whose lead is at done with outcome closed, and during that wait two changes are saved: `update_epic_plan` with `retry` TASK-1.3, which was saved failed and whose old lead is at done with outcome completed; and the failure "runtime disconnected" of the first message to TASK-1.4's lead, which an earlier pass started and which is also at done with outcome closed
- **THEN** after the pass TASK-1.3 is running with a new lead, and TASK-1.4 is saved failed with an error that contains "runtime disconnected"; one more pass leaves TASK-1.3 running with that new lead
- **AND** the workflow thread got exactly one message about TASK-1.4, which contains "could not start", and no message about TASK-1.3
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a change saved during a pass is not overwritten"`

### Requirement: A retry waits until the old lead has ended

A lead has ended when its task state is at done, or when its thread is archived or gone. `update_epic_plan` SHALL refuse to retry a failed subtask whose lead has not ended, and say to end that lead's task or archive its thread first. A first message to a lead SHALL count as failed only when the send itself failed. The old lead's result SHALL never be applied to the retried subtask.

#### Scenario: A first message counts as not sent only when its send failed

- **WHEN** the workflow host's delivery sends a message to an idle fake thread whose start check fails at once with a run-failed event, while the send itself is still pending and then succeeds; and once more where the send itself fails with "session closed"
- **THEN** the first delivery does not reject before the send settles, and then resolves; the second rejects with "session closed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/deliver-without-waiting.spec.ts -g "a first message counts as not sent only when its send failed"`

### Requirement: The runner does not wait for a lead's first run

The runner SHALL send each new lead its first message without waiting for the lead's run to end, so it starts the next subtask at once. When that message cannot be sent, the runner SHALL save the subtask as failed with the send error and tell the workflow thread as for any lead that could not start. The runner SHALL save that a lead has not yet got its first message. A runner that finds such a lead and is not sending to it, as after a restart, SHALL send the message again.

#### Scenario: A lead's brief does not hold up the next start

- **WHEN** the runner runs once over a workflow with concurrency 2 in which TASK-1.2 and TASK-1.3 wait on nothing, the fake lead start gives each a new thread, the first message to TASK-1.2's lead never resolves, and the first message to TASK-1.3's lead fails with "session closed"
- **THEN** the run returns, and TASK-1.2 and TASK-1.3 each have a lead
- **AND** TASK-1.2 is saved running, TASK-1.3 is saved failed with an error that contains "session closed", and the workflow thread got exactly one message, which contains "TASK-1.3", "could not start" and "session closed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a lead's brief does not hold up the next start"`

#### Scenario: A lead cut off before its first message gets it after a restart

- **WHEN** a runner starts TASK-1.2's lead and the first message to it never resolves, that runner runs again, then a new runner over the saved records runs and the lead takes its message at once, and the new runner runs once more
- **THEN** the lead was sent its first message exactly twice: once by the first runner and once by the new runner
- **AND** TASK-1.2 is saved running with the same lead, the saved lead is no longer marked as waiting for its first message, and the workflow thread got no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a lead cut off before its first message gets it after a restart"`

### Requirement: The workflow thread changes its plan after the user approves

pi-gui SHALL offer the tool `update_epic_plan`. Its description SHALL say to ask the user with `ask_user` first. After the user confirms one card, it SHALL change the calling thread's workflow: count failed subtasks as done, start failed ones again, drop waiting ones, and replace the edges of subtasks not started. Merged and running subtasks SHALL keep their state. A refused or declined change, or one where a subtask's status changed while the card was open, SHALL change nothing.

#### Scenario: An approved plan change is saved

- **WHEN** a workflow of TASK-1 has TASK-1.1 merged, TASK-1.2 failed with a lead, TASK-1.3 failed with an error, TASK-1.4 waiting on TASK-1.2, TASK-1.5 waiting on TASK-1.4, TASK-1.6 waiting, and TASK-1.7 running; and `update_epic_plan` is called in its thread with `satisfied` TASK-1.2, `retry` TASK-1.3, `drop` TASK-1.6 and the edges "TASK-1.4 waits on TASK-1.2" and "TASK-1.5 waits on TASK-1.3", and the user confirms the card
- **THEN** the tool's description contains "ask_user", the card is titled "Change the TASK-1 workflow?" and contains "Count as done: TASK-1.2", "Start again: TASK-1.3" and "Drop: TASK-1.6", and the reply says the user approved the change
- **AND** the saved workflow has TASK-1.2 merged with its lead kept, TASK-1.3 waiting with no lead and no error, no TASK-1.6, TASK-1.4 waiting on TASK-1.2 only, TASK-1.5 waiting on TASK-1.3 only, and TASK-1.1 and TASK-1.7 unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "an approved plan change is saved"`

#### Scenario: Plan changes that are refused, declined or out of date change nothing

- **WHEN** `update_epic_plan` runs with a fake card, once each with: a thread that has no workflow; `satisfied` naming a waiting subtask; `retry` naming a running subtask; `retry` naming a failed subtask whose lead thread is open and whose task state is not at done; `drop` naming a running subtask; an edge whose waiting subtask is running; edges that form a cycle; a valid change the user declines; and a change with an empty list of edges, so the card shows no dependency for TASK-1.4 and TASK-1.5, where TASK-1.5 starts running while the card is open and the user then confirms
- **THEN** the first seven replies name the subtask, where there is one, and the problem, and show no card; the eighth says the user did not approve; the ninth says that nothing was changed
- **AND** afterwards the saved workflow is exactly as it was before the first call, apart from TASK-1.5 being running, so TASK-1.4 still waits on TASK-1.2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-plan.spec.ts -g "plan changes that are refused, declined or out of date change nothing"`
