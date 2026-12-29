## MODIFIED Requirements

### Requirement: A workflow thread's system prompt has the workflow agent's instructions

pi-gui SHALL add a "workflow agent" section to the system prompt of every run of a thread that runs a workflow, and to no other thread. It SHALL cover scope discipline, the smallest change that solves the subtask's problem, with the subtask's acceptance criteria as a proposal, one small mergeable pull request per subtask, when to ask the user (only while the thread's `question` setting is "ask"; on "lead" the agent decides and cannot ask), that every answer is recorded, and the decision types the thread decides now, which the agent answers with a reason, a cost and an impact. It SHALL say that a card of such a type goes to the agent whether a lead, a worker or a helper raised it, and that a card with no type of its own has the type "Other questions".

#### Scenario: The workflow agent instructions load only in workflow threads

- **WHEN** the workflow runtime extension's `before_agent_start` handler runs once for a thread whose `workflowOf` returns the workflow of TASK-1 and whose `design` setting is "lead", and once for a thread whose `workflowOf` returns null
- **THEN** the first returns a system prompt that keeps the original prompt and adds the heading "You run an epic workflow" with the texts "TASK-1", "backlog task", "smallest change that solves the subtask's problem", "acceptance criteria are a proposal", "small pull request", "ask_user", "answer_subtask_question", "Design and plan approval" and "cost"
- **AND** the second returns no change to the system prompt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent instructions load only in workflow threads"`

#### Scenario: The workflow agent is told that the user decides every type, or which types it decides

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once with every type at "ask" and once with `question` at "lead"
- **THEN** the first contain "The user decides every type. Every card of a lead shows to the user in this thread." and do not contain "except subtask questions"
- **AND** the second contain "to Lead decides for this thread: Other questions.", "A card of such a type, from a lead or from a worker or helper thread under a lead, goes to you as a message" and "A card with no type of its own has the type Other questions.", and do not contain "The user decides every type."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told that the user decides every type, or which types it decides"`

#### Scenario: The workflow agent is told to ask the user only while Other questions is Ask me

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once with every type at "ask" and once with `question` at "lead"
- **THEN** the first contain "Ask the user with ask_user instead of answering when" and "pick the narrower one, or ask the user."
- **AND** the second contain neither "Ask the user with ask_user" nor "or ask the user", and contain "Other questions are yours to decide in this thread, so you cannot ask the user: ask_user shows no card and takes your own decision." and "pick the narrower option that can be undone"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told to ask the user only while Other questions is Ask me"`

### Requirement: A lead's question goes to the workflow thread

A subtask lead's `ask_user` question SHALL show to the user as a card in the workflow thread, unless its type is "lead" in the workflow thread's settings. With the default settings it shows to the user. When the question goes to the workflow lead, pi-gui SHALL send the workflow thread one message with the question, the subtask's ID and title, the context, the options and a question id. The workflow agent's answer SHALL become the lead's `ask_user` result. A self-made answer SHALL need a reason, a cost and an impact and SHALL show as a decision entry. A passed-on answer SHALL show as a `workflow-answer` message. The lead's thread SHALL get a note that says who decided.

#### Scenario: A lead's question is answered through the workflow thread

- **WHEN** in the desktop app the project's default for `understanding` ("Intent and scope") is "lead", the workflow of TASK-1 runs, the scripted model of TASK-1.2's lead, in the discuss stage, calls `ask_user` with the question "Which database?", the context "Both work." and the options "Postgres" and "SQLite", and the scripted model of the workflow thread, once the test lets it, answers the message it got by calling `answer_subtask_question` with the question id from that message, the answer "Postgres", `decided_by` "workflow", the reason "The epic names Postgres.", the cost "None." and the impact "TASK-1.2 uses Postgres."; then the lead calls `ask_user` with the question "Which region?" and the options "eu" and "us", and the workflow thread's model answers it with "eu", `decided_by` "user" and the reason "The user picked eu."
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
