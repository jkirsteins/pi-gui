## ADDED Requirements

### Requirement: A lead's card goes to the workflow lead only when the workflow thread lets it decide

pi-gui SHALL send a subtask lead's open card to the workflow lead, as one message, once, only when the card's type is "lead" in the workflow thread's settings, and SHALL NOT show it to the user. Every other card SHALL show to the user in the workflow thread. An `ask_user` card has the type `subtask_question`; any other card has its `decisionType`, or no type. One shared function SHALL make this choice for the relay, the drawn cards and the notifications.

#### Scenario: A lead's card goes to the workflow lead only when the workflow thread lets it decide

- **WHEN** the workflow owner runs over a fake host where workflow W1 has the settings `design` "lead", `backlog` "lead" and `subtask_question` "ask", its lead L1 has an open confirm card "Approve design: A" with `decisionType` `design` (id d1), an open `select` card marked `askUser` with `decisionType` `question` (id q1), an open `select` card marked `askUser` with `decisionType` `backlog` (id o1), an open `select` card "Mark done" with `decisionType` `done` (id m1) and an open confirm card "Approve design: B" with no `decisionType` (id x1), and the relay runs twice
- **THEN** W1's thread got exactly one message; it contains d1, "Approve design: A", "Confirm" and "Decline", and no message contains q1, o1, m1 or x1
- **AND** the cards for the user of L1 are exactly q1, o1, m1 and x1
- **AND** answering q1, o1, m1 or x1 from W1's thread returns a refusal and answers no card, and answering d1 with `decided_by` "workflow" and an empty cost returns a refusal and answers no card
- **AND** answering d1 with "Confirm", `decided_by` "workflow", a reason, a cost and an impact answers L1's card d1 with confirmed true
- **AND** after W1's `design` setting changes to "ask", a new confirm card of L1 with `decisionType` `design` is not relayed and is among the cards for the user
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "a lead's card goes to the workflow lead only when the workflow thread lets it decide"`

## MODIFIED Requirements

### Requirement: A lead's question goes to the workflow thread

When a subtask lead's `ask_user` question goes to the workflow lead, pi-gui SHALL send the workflow thread one message with the question, the subtask's ID and title, the context, the options and a question id. The workflow agent's answer SHALL become the lead's `ask_user` result. A self-made answer SHALL need a reason, a cost and an impact and SHALL show as a decision entry. A passed-on answer SHALL show as a `workflow-answer` message. The lead's thread SHALL get a note that says who decided.

#### Scenario: A lead's question is answered through the workflow thread

- **WHEN** in the desktop app the workflow of TASK-1 runs with the default settings, the scripted model of TASK-1.2's lead calls `ask_user` with the question "Which database?", the context "Both work." and the options "Postgres" and "SQLite", and the scripted model of the workflow thread, once the test lets it, answers the message it got by calling `answer_subtask_question` with the question id from that message, the answer "Postgres", `decided_by` "workflow", the reason "The epic names Postgres.", the cost "None." and the impact "TASK-1.2 uses Postgres."; then the lead calls `ask_user` with the question "Which region?" and the options "eu" and "us", and the workflow thread's model answers it with "eu", `decided_by` "user" and the reason "The user picked eu."
- **THEN** while the first question is open, the TASK-1.2 lead thread, when selected, shows no `[data-question-card]` and no dialog, its sidebar row does not have `data-sidebar-indicator` "waiting", and the board row of TASK-1.2 reads "Running"
- **AND** the workflow thread's transcript has exactly one `thread-message-row` element for the first question, its `message-project-origin` element reads "From epic workflow TASK-1, subtask TASK-1.2", its `thread-message-preview` element reads "Question: Which database?", no `.timeline-item__bubble` element contains "Which database?", the view has no `queued-composer-message` row, and the transcript item's text contains "TASK-1.2", "Second", "Which database?", "Both work.", "Postgres", "SQLite", "Question id:" and "answer_subtask_question"
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is TASK-1.2's lead thread
- **AND** the workflow thread's transcript then has one `[data-testid="timeline-decision"]` element with `data-decided-by` "workflow-lead" that contains "Decided by the workflow lead", "TASK-1.2", "Which database?", "Postgres", "The epic names Postgres.", "None." and "TASK-1.2 uses Postgres.", and one `workflow-answer` message that contains "TASK-1.2", "Which region?", "eu", "the user" and "The user picked eu." and is not a `timeline-decision` element
- **AND** TASK-1.2's lead thread then has one `[data-testid="timeline-decision"]` element with `data-decided-by` "workflow-lead" that contains "Decided by the workflow lead" and "Postgres", and one custom message that contains "Decided by the user" and "eu"
- **AND** the next model request of TASK-1.2's lead holds a tool result that contains `The workflow thread answered "Which database?" with: Postgres` and "counts as the user's answer"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's question is answered through the workflow thread"`

### Requirement: The workflow agent answers only its own leads' questions

pi-gui SHALL offer threads the tool `answer_subtask_question` (question id, answer, who decided, reason, and a cost and an impact for a self-made answer). It SHALL answer only an open card of a lead of the caller's workflow that goes to the workflow lead: a choice with the given text, a confirmation with "Confirm" or "Decline". It SHALL refuse every other card and answer nothing. Each such card SHALL be sent to the workflow thread once.

#### Scenario: Only the workflow's own lead questions are relayed and answered, once each

- **WHEN** the workflow owner runs over a fake host where workflow W1 has leads L1 and L2 and workflow W2 has lead L3; L1 has an open `select` card marked `askUser` (id q1) and an open confirm card "Approve design: A" (id d1); L2 has an open `select` card "PR #7 is ready. Merge it?" without the mark (id m1); L3 has an open `select` card marked `askUser` (id q3); and a thread in no workflow has an open `select` card marked `askUser` (id q9); and the relay runs twice
- **THEN** W1's thread got exactly one message, and it contains q1; W2's thread got exactly one message, and it contains q3; no message contains d1, m1 or q9
- **AND** answering from W1's thread with the ids d1, m1, q3 and q9 each returns a refusal and answers no card, and answering q1 with "Postgres" answers exactly L1's card q1 with the value "Postgres"
- **AND** when L1's runtime rejects the answer, answering q1 returns a refusal that contains the runtime's error, and q1 stays open
- **AND** when two answers to q1, "Postgres" and "SQLite", are started at the same time, exactly one is accepted, the other returns a refusal, L1's card q1 is answered once, and that answer is the accepted one
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "only the workflow's own lead questions are relayed and answered, once each"`

### Requirement: The workflow thread gets the workflow agent's instructions

pi-gui SHALL add a "workflow agent" section to the system prompt of every run of a thread that runs a workflow, and to no other thread. It SHALL cover scope discipline, the smallest change that meets the acceptance criteria, one small mergeable pull request per subtask, when to ask the user, that every answer is recorded, and the decision types the thread decides now, which the agent answers with a reason, a cost and an impact.

#### Scenario: The workflow agent instructions load only in workflow threads

- **WHEN** the workflow runtime extension's `before_agent_start` handler runs once for a thread whose `workflowOf` returns the workflow of TASK-1 and whose `design` setting is "lead", and once for a thread whose `workflowOf` returns null
- **THEN** the first returns a system prompt that keeps the original prompt and adds the heading "You run an epic workflow" with the texts "TASK-1", "backlog task", "acceptance criteria", "small pull request", "ask_user", "answer_subtask_question", "Design and plan approval" and "cost"
- **AND** the second returns no change to the system prompt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent instructions load only in workflow threads"`

### Requirement: The workflow thread shows its leads' cards to the user

Every open card of a workflow lead that does not go to the workflow lead (confirmations, choices and text prompts, approvals included) SHALL show in the workflow thread, after its own cards, one at a time, labelled with the subtask's ID and title. The user's answer there SHALL answer the lead's card. A lead's confirmation or choice SHALL also be recorded in the workflow thread's transcript when it opens, with the subtask, and drawn like the thread's own questions. The lead keeps its own record.

#### Scenario: A lead's cards are answered in the workflow thread

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges and a project extension that makes TASK-1.2's lead open a confirm card "Approve design: A" with the tabs "Proposal" and "Design", TASK-1.3's lead open a pick card "Which store?" with the options "Disk" and "Memory", and TASK-1.4's lead open a text prompt "Which region?", and the user selects the workflow thread once all three are open
- **THEN** the workflow thread shows one `[data-question-card]`, whose `[data-testid="question-card-subtask"]` reads "TASK-1.2 Second" and that contains "Approve design: A", and no dialog
- **AND** the workflow thread's transcript has an open question record "Approve design: A" whose `[data-testid="question-record-subtask"]` reads "TASK-1.2 Second" and that shows the tabs "Proposal" and "Design", and an open question record "Which store?" labelled "TASK-1.3 Third"
- **AND** after the user ticks "Confirm" and clicks the send button, it shows only the card labelled "TASK-1.3 Third" with "Which store?"; after the user ticks "Disk" and clicks the send button, it shows no question card and one dialog "Which region?" labelled "TASK-1.4 Fourth"; after the user types "eu" and submits, the extension's log shows that TASK-1.2's lead got confirmed, TASK-1.3's lead got "Disk" and TASK-1.4's lead got "eu"
- **AND** the workflow thread's transcript then has exactly two question records with a subtask label, both collapsed: "Approve design: A" with the outcome "Confirm" and the label "TASK-1.2 Second", which expanded shows the tabs "Proposal" and "Design", and "Which store?" with the outcome "Disk" and the label "TASK-1.3 Third"
- **AND** after the user selects TASK-1.2's lead thread, its transcript has a question record "Approve design: A" with the outcome "Confirm" and no subtask label
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's cards are answered in the workflow thread"`

### Requirement: A lead thread asks the user nothing

A workflow lead's thread SHALL show no card and SHALL NOT have the waiting mark. The workflow thread's row SHALL have the waiting mark while a lead has a card for the user. A notification for a lead's card for the user SHALL name and open the workflow thread; a card that goes to the workflow lead SHALL send none. Other threads SHALL keep their own cards, waiting mark and notifications. Opening or leaving a lead thread SHALL NOT answer or close its cards.

#### Scenario: A lead thread shows no card and no waiting mark

- **WHEN** in the desktop app with notifications logged the workflow of TASK-1 runs and TASK-1.2 has its lead, the user selects another thread, TASK-1.2's lead gets an open confirm card "Approve design: A" and an open text prompt "Which region?", then the user selects the TASK-1.2 lead thread and selects the workflow thread again
- **THEN** the notification log has entries that contain "Approve design: A" and "Which region?" whose `sessionRef` is the workflow thread and whose title is the workflow thread's title, and no entry whose `sessionRef` is the lead
- **AND** while the lead thread is selected it shows no `[data-question-card]` and no dialog, the lead's sidebar row does not have `data-sidebar-indicator` "waiting", and the workflow thread's row has `data-sidebar-indicator` "waiting"
- **AND** after the lead thread is left, both cards are still open in the lead's pending cards
- **AND** after the user confirms the card and answers the text prompt in the workflow thread, the workflow thread's row no longer has `data-sidebar-indicator` "waiting"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead thread shows no card and no waiting mark"`

#### Scenario: A thread outside a workflow keeps its own cards and waiting mark

- **WHEN** an app state has a thread T that is in no workflow, with an open `select` card marked `askUser` and an open confirm card, and a workflow thread W whose lead L of TASK-1.2 has an open confirm card and an open `select` card marked `askUser`
- **THEN** the cards shown in T are exactly T's two cards, each owned by T and with no subtask label, T's sidebar entry is waiting, and the notification target of each of T's cards is T
- **AND** the cards shown in L are none and L's sidebar entry is not waiting; the cards shown in W are exactly L's confirm card, owned by L and labelled TASK-1.2, and W's sidebar entry is waiting; the notification target of L's confirm card is W, and L's `askUser` card has no notification target
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-cards.spec.ts -g "a thread outside a workflow keeps its own cards and waiting mark"`

### Requirement: A workflow lead follows the workflow's rules

pi-gui SHALL start each lead with the app-owned flag `pi-gui-workflow-lead` set to the workflow thread's session id, keeping the project's remembered flags. With it, the lifecycle plugin SHALL give the lead a "workflow lead" section and, in Task state, the workflow thread's id: every decision goes to `ask_user`; the workflow's answer counts as the user's; its cards are answered in the workflow thread; merges run on a standing approval; a blocked merge is reported to the workflow.

#### Scenario: A workflow lead gets the workflow rules, and other leads do not

- **WHEN** the lifecycle plugin runs a lead at stage discuss once with the flag `pi-gui-workflow-lead` set to "wf-1" and once without it, and in each run the lead's run starts and the lead calls `ask_user` with the question "Which way?" and a fake card that answers "Lazy picker"
- **THEN** with the flag, the system prompt contains the heading "You lead a subtask of an epic workflow", the texts "counts as the user's answer", "standing approval to merge", "merge-approved" and "send_message_to_thread", and the Task state message contains the line "- Workflow thread: session id wf-1"; and the `ask_user` reply is `The workflow thread answered "Which way?" with: Lazy picker. For this task this counts as the user's answer.`
- **AND** without the flag, neither the system prompt nor the Task state message contains "You lead a subtask of an epic workflow" or "Workflow thread: session id", and the reply is `The user answered "Which way?" with: Lazy picker`
- **AND** in both runs the card's options include `askUser: true`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/workflow-lead.test.ts "a workflow lead gets the workflow rules, and other leads do not"`
