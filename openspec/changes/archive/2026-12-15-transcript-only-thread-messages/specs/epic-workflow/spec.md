## ADDED Requirements

### Requirement: Workflow messages show as rows from the epic workflow

A lead's brief SHALL show in the lead thread as a thread-message row from the epic workflow, with the workflow thread behind it. A lead's question and a subtask-ended notice SHALL show in the workflow thread as a row from the epic workflow and the subtask, with the subtask's lead thread behind it when the subtask has a lead. None of them SHALL show as a user bubble or in the queued message list.

Why: the user never wrote these messages, and must not see or edit them as their own.

#### Scenario: Workflow messages show as rows from the epic workflow

- **WHEN** in the desktop app the workflow of TASK-1 starts TASK-1.2's lead, the user opens that lead thread, and then TASK-1.2's lead ends with outcome closed and the runner runs
- **THEN** the lead's transcript has exactly one `thread-message-row` element, its `message-project-origin` element reads "From epic workflow TASK-1", its `thread-message-preview` element starts with "Work on backlog task TASK-1.2", and no `.timeline-item__bubble` element contains "Work on backlog task"
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is the workflow thread
- **AND** the workflow thread's transcript then has a `thread-message-row` element whose `message-project-origin` element reads "From epic workflow TASK-1, subtask TASK-1.2" and whose `thread-message-preview` element contains "ended without a merge", no `.timeline-item__bubble` element contains "ended without a merge", and the view has no `queued-composer-message` row
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is TASK-1.2's lead thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "workflow messages show as rows from the epic workflow"`

### Requirement: A lead started by a thread message leads its task

When a thread in a task worktree has no role yet and starts a run on a `pi-gui.thread-message` custom message, the lifecycle SHALL assign its role from that message, as it does from a typed first message. A thread that is not a child and whose message has no role header SHALL become the task lead.

Why: the brief a new subtask lead gets is now a thread message, not a user message, and pi raises no input event for it.

#### Scenario: A thread started by a thread message becomes the lead

- **WHEN** the lifecycle extension runs in a task worktree that has OpenSpec and no task state, the thread has no saved role, no parent and no user message, and a run starts on a custom message of type `pi-gui.thread-message` with the text "Work on backlog task TASK-9.1: Parser. It is a subtask of TASK-9."
- **THEN** the system prompt the extension returns for that run contains "# Your role: task lead"
- **AND** the worktree's task state is at stage "discuss"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-thread-message-lead.test.ts "a thread started by a thread message becomes the lead"`

## MODIFIED Requirements

### Requirement: The workflow thread is told when a subtask ends without a merge

When the runner saves a subtask as failed, or as merged because its lead ended with outcome completed, it SHALL send the workflow thread one message. It names the subtask, how it ended, the reason or error, and the subtasks waiting on it. For a failed subtask it says they stay blocked, to ask the user with `ask_user` first, and names `update_epic_plan`. Each ending SHALL send one message, also across restarts. Messages to one thread SHALL go one at a time, none waiting for a run to end.

#### Scenario: A failed subtask wakes the workflow thread once

- **WHEN** a workflow with concurrency 3 has: TASK-1.2 saved running, whose lead's task state is at done with outcome closed and reason "fixed elsewhere"; TASK-1.3 saved running with no lead, as after a restart during its start; TASK-1.4 waiting, whose lead start throws "no worktree"; TASK-1.5 waiting, whose lead starts but whose first message fails with "session closed"; and TASK-1.6 waiting on TASK-1.2; the fake workflow thread takes each message 20 ms after it is sent; and the runner runs once, then once more, then a new runner over the saved records runs once
- **THEN** after the first run TASK-1.2, TASK-1.3, TASK-1.4 and TASK-1.5 are saved failed, TASK-1.5 keeps its lead, and TASK-1.6 has no lead
- **AND** after all three runs the workflow thread got exactly four messages, and none was sent before the one before it was taken; the one about TASK-1.2 contains "without a merge", "closed", "fixed elsewhere", "TASK-1.6", "ask_user" and "update_epic_plan"; the one about TASK-1.3 contains "pi-gui stopped while starting this lead"; the one about TASK-1.4 contains "no worktree"; the one about TASK-1.5 contains "could not start" and "session closed"
- **AND** each of the four was sent with the app sender epic workflow "TASK-1" and its own subtask; the ones about TASK-1.2 and TASK-1.5 name that subtask's lead thread as the thread behind them, and the ones about TASK-1.3 and TASK-1.4 name no thread
- **AND** the first message to TASK-1.5's lead was sent with the app sender epic workflow "TASK-1" and no subtask, and names the workflow thread as the thread behind it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a failed subtask wakes the workflow thread once"`

### Requirement: The runner does not wait for a lead's first run

The runner SHALL put each message to a lead or the workflow thread on that thread's queue as a thread message, also when it is idle, and wait only until it is queued, never for a run; an idle thread starts it. The lead SHALL be saved on the subtask only after its first message is queued. If that fails, the subtask SHALL be saved failed with its lead and the workflow thread told. A subtask cut off by a restart before its lead was saved SHALL fail as a cut-off start, with no second lead.

#### Scenario: A workflow message is queued, also on an idle thread

- **WHEN** the conversation owner delivers a message with `alwaysQueue` and thread-message details D to an idle fake thread whose `sendUserMessage` never resolves; and once more to an idle fake thread whose `replaceQueuedMessages` fails with "session closed"
- **THEN** the first delivery resolves, `replaceQueuedMessages` got a list whose last entry has that text, mode steer and the thread-message details D, and `sendUserMessage` was never called
- **AND** the second delivery rejects with an error that contains "session closed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-delivery.spec.ts -g "a workflow message is queued, also on an idle thread"`

#### Scenario: A lead cut off before it has its first message fails after a restart

- **WHEN** a runner starts TASK-1.2's lead and the first message to that lead never returns, and while it waits a new runner over the saved records runs once
- **THEN** while the message waits, TASK-1.2 is saved running with no lead
- **AND** the new runner saves TASK-1.2 failed with an error that contains "pi-gui stopped while starting this lead", the lead was started exactly once, and the workflow thread got exactly one message, about TASK-1.2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-runner.spec.ts -g "a lead cut off before it has its first message fails after a restart"`

### Requirement: A lead's question goes to the workflow thread

When the lead of a workflow subtask calls `ask_user`, pi-gui SHALL NOT show the question to the user. It SHALL send the workflow thread one message per question that starts with the question and holds the subtask's ID and title, the context, the options and a question id. The workflow agent's answer SHALL become the result of the lead's `ask_user` call, and SHALL be shown in the workflow thread with the subtask, the question, the answer, who decided and a one-line reason.

#### Scenario: A lead's question is answered through the workflow thread

- **WHEN** in the desktop app the workflow of TASK-1 runs, the scripted model of TASK-1.2's lead calls `ask_user` with the question "Which database?", the context "Both work." and the options "Postgres" and "SQLite", and the scripted model of the workflow thread, once the test lets it, answers the message it got by calling `answer_subtask_question` with the question id from that message, the answer "Postgres", `decided_by` "workflow" and the reason "The epic names Postgres."
- **THEN** while the question is open, the TASK-1.2 lead thread, when selected, shows no `[data-question-card]` and no dialog, its sidebar row does not have `data-sidebar-indicator` "waiting", and the board row of TASK-1.2 reads "Running"
- **AND** the workflow thread's transcript has exactly one `thread-message-row` element for the question, its `message-project-origin` element reads "From epic workflow TASK-1, subtask TASK-1.2", its `thread-message-preview` element reads "Question: Which database?", no `.timeline-item__bubble` element contains "Which database?", the view has no `queued-composer-message` row, and the transcript item's text contains "TASK-1.2", "Second", "Which database?", "Both work.", "Postgres", "SQLite", "Question id:" and "answer_subtask_question"
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is TASK-1.2's lead thread
- **AND** the workflow thread's transcript then shows a `workflow-answer` message that contains "TASK-1.2", "Second", "Which database?", "Postgres", "the workflow agent" and "The epic names Postgres."
- **AND** the next model request of TASK-1.2's lead holds a tool result that contains `The workflow thread answered "Which database?" with: Postgres` and "counts as the user's answer"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's question is answered through the workflow thread"`
