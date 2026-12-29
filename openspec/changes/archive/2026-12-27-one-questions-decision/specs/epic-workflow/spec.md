## MODIFIED Requirements

### Requirement: A lead's question goes to the workflow thread

A subtask lead's `ask_user` question SHALL show to the user as a card in the workflow thread, unless its type is "lead" in the workflow thread's settings. With the default settings it shows to the user. When the question goes to the workflow lead, pi-gui SHALL send the workflow thread one message with the question, the subtask's ID and title, the context, the options and a question id. The workflow agent's answer SHALL become the lead's `ask_user` result. A self-made answer SHALL need a reason, a cost and an impact and SHALL show as a decision entry. A passed-on answer SHALL show as a `workflow-answer` message. The lead's thread SHALL get a note that says who decided.

#### Scenario: A lead's question is answered through the workflow thread

- **WHEN** in the desktop app the project's default for `question` is "lead", the workflow of TASK-1 runs, the scripted model of TASK-1.2's lead calls `ask_user` with the question "Which database?", the context "Both work." and the options "Postgres" and "SQLite", and the scripted model of the workflow thread, once the test lets it, answers the message it got by calling `answer_subtask_question` with the question id from that message, the answer "Postgres", `decided_by` "workflow", the reason "The epic names Postgres.", the cost "None." and the impact "TASK-1.2 uses Postgres."; then the lead calls `ask_user` with the question "Which region?" and the options "eu" and "us", and the workflow thread's model answers it with "eu", `decided_by` "user" and the reason "The user picked eu."
- **THEN** while the first question is open, the TASK-1.2 lead thread, when selected, shows no `[data-question-card]` and no dialog, its sidebar row does not have `data-sidebar-indicator` "waiting", and the board row of TASK-1.2 reads "Running"
- **AND** the workflow thread's transcript has exactly one `thread-message-row` element for the first question, its `message-project-origin` element reads "From epic workflow TASK-1, subtask TASK-1.2", its `thread-message-preview` element reads "Question: Which database?", no `.timeline-item__bubble` element contains "Which database?", the view has no `queued-composer-message` row, and the transcript item's text contains "TASK-1.2", "Second", "Which database?", "Both work.", "Postgres", "SQLite", "Question id:" and "answer_subtask_question"
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is TASK-1.2's lead thread
- **AND** the workflow thread's transcript then has one `[data-testid="timeline-decision"]` element with `data-decided-by` "workflow-lead" that contains "Decided by the workflow lead", "TASK-1.2", "Which database?", "Postgres", "The epic names Postgres.", "None." and "TASK-1.2 uses Postgres.", and one `workflow-answer` message that contains "TASK-1.2", "Which region?", "eu", "the user" and "The user picked eu." and is not a `timeline-decision` element
- **AND** TASK-1.2's lead thread then has one `[data-testid="timeline-decision"]` element with `data-decided-by` "workflow-lead" that contains "Decided by the workflow lead" and "Postgres", and one custom message that contains "Decided by the user" and "eu"
- **AND** the next model request of TASK-1.2's lead holds a tool result that contains `The workflow thread answered "Which database?" with: Postgres` and "counts as the user's answer"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's question is answered through the workflow thread"`

#### Scenario: A lead's question shows to the user in the workflow thread by default

- **WHEN** in the desktop app the workflow of TASK-1 runs with the default settings, the scripted model of TASK-1.2's lead calls `ask_user` with the question "Which database?", the context "Both work." and the options "Postgres" and "SQLite", and the user picks "Postgres" on the card in the workflow thread
- **THEN** before the answer the workflow thread shows one `[data-question-card]` whose `question-card-subtask` element reads "TASK-1.2 Second" and that contains "Which database?", and no model request holds a user message that contains "Question id:"
- **AND** after the answer a model request of TASK-1.2's lead holds a tool result that contains "Postgres", the workflow thread shows no `[data-question-card]` and no `[data-testid="timeline-decision"]` element, and still no model request holds a user message that contains "Question id:"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's question shows to the user in the workflow thread by default"`

### Requirement: A lead's card goes to the workflow lead only when the workflow thread lets it decide

pi-gui SHALL send a subtask lead's open card to the workflow lead, as one message, once, only when the card's type is "lead" in the workflow thread's settings, and SHALL NOT show it to the user. Every other card SHALL show to the user in the workflow thread. A card's type is its `decisionType`; an `ask_user` card that carries none has the type `question`; any other card without one has no type and never goes to the workflow lead. One shared function SHALL make this choice for the relay, the drawn cards and the notifications.

#### Scenario: A lead's card goes to the workflow lead only when the workflow thread lets it decide

- **WHEN** the workflow owner runs over a fake host where workflow W1 has the settings `design` "lead", `backlog` "lead" and `question` "ask", its lead L1 has an open confirm card "Approve design: A" with `decisionType` `design` (id d1), an open `select` card marked `askUser` with `decisionType` `question` (id q1), an open `select` card marked `askUser` with `decisionType` `backlog` (id o1), an open `select` card "Mark done" with `decisionType` `done` (id m1) an open confirm card "Approve design: B" with no `decisionType` (id x1) and an open `select` card marked `askUser` with no `decisionType` (id n1), and the relay runs twice
- **THEN** W1's thread got exactly two messages: one contains d1, "Approve design: A", "Confirm" and "Decline", the other is the question with the id o1, and no message has the question id q1, m1, x1 or n1
- **AND** the cards for the user of L1 are exactly q1, m1, x1 and n1
- **AND** answering q1, m1, x1 or n1 from W1's thread returns a refusal and answers no card, and answering d1 with `decided_by` "workflow" and an empty cost returns a refusal and answers no card
- **AND** answering d1 with "Confirm", `decided_by` "workflow", a reason, a cost and an impact answers L1's card d1 with confirmed true
- **AND** after W1's `design` setting changes to "ask", a new confirm card of L1 with `decisionType` `design` is not relayed and is among the cards for the user
- **AND** after W1's `question` setting changes to "lead" and the relay runs twice, q1 and n1 were each sent to W1's thread exactly once; the message for q1 ends with "Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. The answer can be one of the options or your own text."; the cards for the user are then exactly m1, x1 and the new design card
- **AND** answering q1 with "Postgres", `decided_by` "workflow", a reason, a cost and an impact answers L1's card q1 with the value "Postgres" and returns a decision entry of type `question` with the label "Questions", and a second answer to q1 is refused
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "a lead's card goes to the workflow lead only when the workflow thread lets it decide"`

### Requirement: The workflow board shows each subtask's state

The board SHALL show one row per subtask: a status icon, backlog ID, title and status text. The text SHALL be "Done" (merged), "Failed", "Needs you" (its lead has an open card for the user: any open card that does not go to the workflow lead by the workflow thread's saved settings), "Running", "Ready - queued" (not started, every dependency merged), or "Waiting on <IDs>" naming only direct unmerged blockers not named in its step header ("Waiting" when none remain). A subtask not started whose dependencies failed SHALL read "Blocked: <IDs> ended without a merge". Rows and icons SHALL carry the status. Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open text prompt "Which one?"; then the user answers it with "The first" in the workflow thread, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed", TASK-1.3 reads "Blocked: TASK-1.2 ended without a merge" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`

#### Scenario: A card the workflow lead decides does not count as needs you

- **WHEN** the board model and the progress counts are built for a workflow with one running subtask whose lead has an open confirm card "Approve design: A" with `decisionType` `design`, once with no saved settings and once with the project's default for `design` at "lead"
- **THEN** with no saved settings the counts have 1 needs you and 0 running, and the board lists one design approval
- **AND** with `design` at "lead" the counts have 0 needs you and 1 running, and the board lists no design approval and no attention row
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-progress.spec.ts -g "a card the workflow lead decides does not count as needs you"`

### Requirement: The workflow thread gets the workflow agent's instructions

pi-gui SHALL add a "workflow agent" section to the system prompt of every run of a thread that runs a workflow, and to no other thread. It SHALL cover scope discipline, the smallest change that meets the acceptance criteria, one small mergeable pull request per subtask, when to ask the user, that every answer is recorded, and the decision types the thread decides now, which the agent answers with a reason, a cost and an impact.

#### Scenario: The workflow agent instructions load only in workflow threads

- **WHEN** the workflow runtime extension's `before_agent_start` handler runs once for a thread whose `workflowOf` returns the workflow of TASK-1 and whose `design` setting is "lead", and once for a thread whose `workflowOf` returns null
- **THEN** the first returns a system prompt that keeps the original prompt and adds the heading "You run an epic workflow" with the texts "TASK-1", "backlog task", "acceptance criteria", "small pull request", "ask_user", "answer_subtask_question", "Design and plan approval" and "cost"
- **AND** the second returns no change to the system prompt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent instructions load only in workflow threads"`

#### Scenario: The workflow agent is told that the user decides every type, or which types it decides

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once with every type at "ask" and once with `question` at "lead"
- **THEN** the first contain "The user decides every type. Every card of a lead shows to the user in this thread." and do not contain "except subtask questions"
- **AND** the second contain "to Lead decides for this thread: Questions." and do not contain "The user decides every type."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told that the user decides every type, or which types it decides"`
