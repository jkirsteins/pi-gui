## REMOVED Requirements

### Requirement: The workflow thread gets the workflow agent's instructions

**Reason**: The row "Questions" is now "Other questions", so the scenario "The workflow agent is told to ask the user only while Questions is Ask me" gets a new name. The new requirement "A workflow thread's system prompt has the workflow agent's instructions" replaces this one and keeps its three scenarios, reworded for the new label and for cards of workers and helpers.
**Migration**: None. The tests change in the same commits.

## MODIFIED Requirements

### Requirement: The workflow agent answers only its own leads' questions

pi-gui SHALL offer threads the tool `answer_subtask_question` (question id, answer, who decided, reason, and a cost and an impact for a self-made answer). It SHALL answer only an open card that goes to the caller's agent: a lead card of the caller's workflow, or a sub-thread card whose entry point is the caller. A choice takes the given text, a confirmation "Confirm" or "Decline". It SHALL refuse every other card and answer nothing. Each such card SHALL be sent once.

#### Scenario: Only the workflow's own lead questions are relayed and answered, once each

- **WHEN** the workflow owner runs over a fake host where every workflow thread's `question` setting is "lead", workflow W1 has leads L1 and L2 and workflow W2 has lead L3; L1 has an open `select` card marked `askUser` (id q1) and an open confirm card "Approve design: A" with `decisionType` `design` (id d1); L2 has an open `select` card "PR #7 is ready. Merge it?" without the mark and with `decisionType` `merge` (id m1); L3 has an open `select` card marked `askUser` (id q3); and a thread in no workflow has an open `select` card marked `askUser` (id q9); and the relay runs twice
- **THEN** W1's thread got exactly one message, and it contains q1; W2's thread got exactly one message, and it contains q3; no message contains d1, m1 or q9
- **AND** answering from W1's thread with the ids d1, m1, q3 and q9 each returns a refusal and answers no card, and answering q1 with "Postgres" answers exactly L1's card q1 with the value "Postgres"
- **AND** when L1's runtime rejects the answer, answering q1 returns a refusal that contains the runtime's error, and q1 stays open
- **AND** when two answers to q1, "Postgres" and "SQLite", are started at the same time, exactly one is accepted, the other returns a refusal, L1's card q1 is answered once, and that answer is the accepted one
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "only the workflow's own lead questions are relayed and answered, once each"`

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
- **AND** with the default settings the cards shown in L are none and L's sidebar entry is not waiting; the cards shown in W are exactly L's confirm card and L's `askUser` card, each owned by L and labelled TASK-1.2, and W's sidebar entry is waiting; the notification target of each of L's two cards is W
- **AND** with the project's default for `question` at "lead", W shows no card, neither of L's two cards has a notification target, and the notification target of a confirm card of L with `decisionType` `design` is W
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-cards.spec.ts -g "a thread outside a workflow keeps its own cards and waiting mark"`

### Requirement: A lead's card goes to the workflow lead only when the workflow thread lets it decide

pi-gui SHALL send a subtask lead's open choice or confirmation to the workflow lead, as one message, once, only when the card's type is "lead" in the workflow thread's settings, and SHALL NOT show it to the user. Every other card SHALL show to the user in the workflow thread. A card's type is the one the `lead-decisions` capability gives every card: its `decisionType`, else `question`. So a choice or a confirmation with no `decisionType` follows `question`, also when it is not an `ask_user` card. A text prompt SHALL always show to the user. One shared function SHALL make this choice for the relay, the drawn cards and the notifications.

#### Scenario: A lead's card goes to the workflow lead only when the workflow thread lets it decide

- **WHEN** the workflow owner runs over a fake host where workflow W1 has the settings `design` "lead", `backlog` "lead" and `question` "ask", its lead L1 has an open confirm card "Approve design: A" with `decisionType` `design` (id d1), an open `select` card marked `askUser` with `decisionType` `question` (id q1), an open `select` card marked `askUser` with `decisionType` `backlog` (id o1), an open `select` card "Mark done" with `decisionType` `done` (id m1), an open confirm card "Approve design: B" with no `decisionType` (id x1), an open `select` card marked `askUser` with no `decisionType` (id n1), an open `select` card "Allow a forced git command?" with the options "Allow once" and "Refuse", no mark and no `decisionType` (id g1) and an open text prompt (id i1), and the relay runs twice
- **THEN** W1's thread got exactly two messages: one contains d1, "Approve design: A", "Confirm" and "Decline", the other is the question with the id o1, and no message has the question id q1, m1, x1, n1, g1 or i1
- **AND** the cards for the user of L1 are exactly q1, m1, x1, n1, g1 and i1
- **AND** answering q1, m1, x1, n1, g1 or i1 from W1's thread returns a refusal and answers no card, and answering d1 with `decided_by` "workflow" and an empty cost returns a refusal and answers no card
- **AND** answering d1 with "Confirm", `decided_by` "workflow", a reason, a cost and an impact answers L1's card d1 with confirmed true
- **AND** after W1's `design` setting changes to "ask", a new confirm card of L1 with `decisionType` `design` is not relayed and is among the cards for the user
- **AND** after W1's `question` setting changes to "lead" and the relay runs twice, q1, n1, x1 and g1 were each sent to W1's thread exactly once, so W1's thread got six messages in all; the message for q1 contains "asks this with ask_user" and "Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact. The answer can be one of the options or your own text."; the message for x1 contains "Answers: Confirm | Decline"; the message for g1 contains "Options: Allow once | Refuse" and "shows this card. Its lead waits for the answer." and does not contain "ask_user"; the cards for the user are then exactly m1, i1 and the new design card, and answering i1 from W1's thread is still refused
- **AND** answering q1 with "Postgres", `decided_by` "workflow", a reason, a cost and an impact answers L1's card q1 with the value "Postgres" and returns a decision entry of type `question` with the label "Other questions", and a second answer to q1 is refused
- **AND** answering x1 with "Confirm" the same way answers L1's card x1 with confirmed true and returns a decision entry of type `question` decided by "workflow-lead"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "a lead's card goes to the workflow lead only when the workflow thread lets it decide"`

## ADDED Requirements

### Requirement: A workflow thread's system prompt has the workflow agent's instructions

pi-gui SHALL add a "workflow agent" section to the system prompt of every run of a thread that runs a workflow, and to no other thread. It SHALL cover scope discipline, the smallest change that meets the acceptance criteria, one small mergeable pull request per subtask, when to ask the user (only while the thread's `question` setting is "ask"; on "lead" the agent decides and cannot ask), that every answer is recorded, and the decision types the thread decides now, which the agent answers with a reason, a cost and an impact. It SHALL say that a card of such a type goes to the agent whether a lead, a worker or a helper raised it, and that a card with no type of its own has the type "Other questions".

#### Scenario: The workflow agent instructions load only in workflow threads

- **WHEN** the workflow runtime extension's `before_agent_start` handler runs once for a thread whose `workflowOf` returns the workflow of TASK-1 and whose `design` setting is "lead", and once for a thread whose `workflowOf` returns null
- **THEN** the first returns a system prompt that keeps the original prompt and adds the heading "You run an epic workflow" with the texts "TASK-1", "backlog task", "acceptance criteria", "small pull request", "ask_user", "answer_subtask_question", "Design and plan approval" and "cost"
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
