## ADDED Requirements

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

## MODIFIED Requirements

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

### Requirement: Only pi-gui makes a thread a workflow lead

pi-gui SHALL treat a thread as a workflow lead, for its cards, its notifications and its flag, exactly when a workflow names it as a subtask's lead, from before its first run. Only pi-gui SHALL set the flag `pi-gui-workflow-lead`: a thread started with it in its requested flags, and a fork of a lead, SHALL NOT get it.

#### Scenario: A lead belongs to its workflow before its first run

- **WHEN** a runner starts TASK-1.2's lead and the brief to that lead never finishes queueing
- **THEN** while it waits, the saved record of TASK-1.2 has no lead, and the board state published before the brief was sent names that lead on TASK-1.2
- **AND** in that published state the lead's cards are shown in no thread, a confirm card of the lead goes to the workflow thread's agent, which does not decide it, with the subtask TASK-1.2, and that card has no notification target

#### Scenario: Only a real workflow lead gets the workflow lead flag

- **WHEN** flags are resolved for a new thread that asks for `pi-gui-workflow-lead` "wf-1", flags are copied for a fork of a thread whose saved flags hold it, and flags for opening are made for a thread whose saved flags hold it but that no workflow names as a lead, for a lead that a workflow with thread "wf-1" names, and for that lead with the lifecycle built-in turned off
- **THEN** only the flags for opening the named lead with the lifecycle on hold `pi-gui-workflow-lead`, with the value "wf-1"

### Requirement: The board summarises progress and calls out what needs the user

The board SHALL show a summary: "<merged> of <total> done" with a progress bar, "<n> needs you", "<n> running" and "<n> failed" when n is not zero, and "<r> of <concurrency> slots in use" (r counts running subtasks). It SHALL show a banner entry "<ID> failed - <title>" per failed subtask and "<ID> needs you - <title>" per needs-you subtask. Clicking an entry SHALL open that subtask's lead thread.

#### Scenario: Board summary and attention banner

- **WHEN** the workflow from "Board steps", in a Local thread started from New thread, is shown; then TASK-1.2's lead gets an open question; then the user clicks the banner entry for TASK-1.2 and goes back to the workflow thread, which shows its scripted model's own card "About: Which one?" with the label "TASK-1.2 Second", and picks its first option; then TASK-1.2's lead state becomes stage done with outcome closed and the runner runs
- **THEN** the summary first reads "1 of 6 done", "1 running" and "1 of 1 slots in use", contains neither "needs you" nor "failed", and no banner entry is shown
- **AND** the summary holds one `progressbar` role element with `aria-valuenow="1"` and `aria-valuemax="6"`
- **AND** then the summary reads "1 needs you" and not "running", and the only banner entry reads "TASK-1.2 needs you - Second"; the TASK-1.2 row has `data-status="needs-you"` and a visible `workflow-status-icon` with `data-icon="needs-you"`
- **AND** the click makes TASK-1.2's lead thread the selected thread
- **AND** finally the summary reads "1 failed", and the only banner entry reads "TASK-1.2 failed - Second"; the TASK-1.2 row has `data-status="failed"` and a visible `workflow-status-icon` with `data-icon="failed"`

### Requirement: A thread in a task worktree runs its project's epic

When `propose_epic_plan` runs in a thread whose workspace is a worktree of a project, pi-gui SHALL read the backlog of the project's primary checkout. The workflow's project SHALL be that primary checkout: each lead SHALL start in a new worktree of the project, next to the project's other worktrees, branched from the newest commit of the base branch on `origin`. The calling thread SHALL be the workflow thread.

#### Scenario: A task worktree thread runs its project's epic as a workflow

- **WHEN** in the project from "The plan card makes the thread a workflow thread", the primary checkout has an uncommitted change that renames TASK-1.2 to "Second in the primary checkout", the user starts a Worktree thread with the prompt "Run TASK-1 as a workflow", the scripted model, told to confirm its understanding of the epic first, calls `set_stage` with the stage discuss and an understanding, the user picks "Yes, that's right" on the card "Does this capture what you want?", the scripted model then calls `propose_epic_plan` with the plan from that scenario, and the user confirms the card
- **THEN** the new worktree's backlog still names TASK-1.2 "Second", and the card "Run TASK-1 as a workflow?" shows two table rows and lists "TASK-1.2: Second in the primary checkout" and "TASK-1.3: Third"; after the confirm and after the user opens the side panel's Workflow tab, it shows the heading "Workflow: TASK-1"
- **AND** the app state holds exactly one workflow, and its thread is the Worktree thread
- **AND** TASK-1.2's lead runs in a new worktree whose root workspace is the project's primary checkout, whose folder sits in the same parent folder as the calling thread's worktree, and whose `HEAD` equals the newest commit on the origin's base branch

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

## REMOVED Requirements

### Requirement: The workflow thread shows its leads' cards to the user

**Reason**: A lead's choice or confirmation is no longer copied into the workflow thread. The workflow lead puts it to the user in its own words.

**Migration**: See "A lead's cards reach the user through the workflow lead".

### Requirement: A lead question's outcome is recorded in the workflow thread once

**Reason**: No copy of a lead's question is recorded in the workflow thread any more, so there is no outcome to copy. Copies saved before still show with their outcome.

**Migration**: The workflow thread holds the record of the card its own agent wrote, like any of its questions.

### Requirement: A workflow thread's system prompt has the workflow agent's instructions

**Reason**: The instructions no longer tell the agent to ask the user with ask_user about a lead's card, and no longer say that a card of a type the user decides shows to the user.

**Migration**: See "A workflow thread's system prompt says how the agent stands between the user and the leads".

### Requirement: A lead's card goes to the workflow lead only when the workflow thread lets it decide

**Reason**: Every choice and confirmation of a lead now goes to the workflow lead. The setting says who decides, not whether the workflow lead sees the card.

**Migration**: See "Every choice and confirmation of a lead goes to the workflow lead".
