## ADDED Requirements

### Requirement: A sub-thread's choice or confirmation goes to its entry point's agent

A sub-thread is a thread under a task lead, at any depth, other than a subtask lead. Its entry point is the workflow thread in an epic, else the task lead. pi-gui SHALL send every open choice and confirmation of a sub-thread to its entry point's agent as one message, once, with the card, the sub-thread's label, the subtask in an epic and a question id, and SHALL show no copy of it in the entry point. A text prompt of a sub-thread SHALL show in its entry point, with the sub-thread's label and, in an epic, the subtask, because an agent cannot answer it. The sub-thread SHALL keep its own cards. Threads outside a task or workflow SHALL keep theirs in place.

#### Scenario: A sub-thread's choice or confirmation goes to its entry point's agent, and its text prompt shows there

- **WHEN** an app state has every decision type at its default and holds: a task lead T in a task worktree with an open confirm card t1; T's reviewer R (link from T with `role: "reviewer"`) with an open `select` card r1 "Allow a forced git command?" and an open text prompt r2; a helper H of R (link from R with no `role`, thread title "Check the log") with an open `select` card h1; a plain thread P in the primary workspace whose child PC has an open `select` card p1; and a workflow thread W whose lead L of TASK-1.2 "Second" has an open confirm card l1, an implementer I (link from L with `role: "implementer"`) and a helper IH of I (thread title "Read the docs") with an open `select` card ih1
- **THEN** the cards shown in T are, in order, t1 owned by T with no label and r2 owned by R with the label "Reviewer"; and T's sidebar entry is waiting
- **AND** the cards shown in R are exactly r1 and r2, and in H exactly h1, each with no label
- **AND** the cards shown in P are none, and in PC exactly p1
- **AND** W shows no card and its sidebar entry is not waiting; the cards shown in L and I are none; the cards shown in IH are exactly ih1
- **AND** t1 and p1 have no route; r1 goes to T's agent, which does not decide it, with the label "Reviewer" and no subtask; r2 goes to T and to no agent; h1 goes to T's agent with the label "Check the log"; l1 goes to W's agent, which does not decide it, with the subtask TASK-1.2 "Second" and no label; and ih1 goes to W's agent with that subtask and the label "Read the docs"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts -g "a sub-thread's choice or confirmation goes to its entry point's agent, and its text prompt shows there"`

### Requirement: The entry point's agent puts a card to the user in its own words

pi-gui SHALL offer threads the tool `put_subtask_question_to_user` (question id, question, context, 2 to 4 options that each have a label and an answer, and an optional `ask_reason`). It SHALL act only on an open choice or confirmation that goes to the caller's agent. The call SHALL open a choice card in the caller's thread and SHALL return at once, while the card stays open, so the caller goes on with other cards and messages. The card SHALL hold the caller's question and context, then the thread the card is about with that thread's own question, then the answer each option sends. It SHALL carry the decision type of the card it is about, and the subtask and the sub-thread's label as its labels. When the user picks an option, pi-gui SHALL send that option's answer to the card it is about, once, and SHALL record it in both threads as decided by the user. The answer of each option for a confirmation SHALL be "Confirm" or "Decline". When the card's type is "lead" for the caller, the tool SHALL act only with an `ask_reason`, and the card SHALL start with it. When the card it is about is no longer open, pi-gui SHALL close the caller's card and SHALL tell nobody.

#### Scenario: A task lead puts its worker's forced git card to the user in its own words

- **WHEN** in the desktop app with every decision type at its default a task lead T has a reviewer R, R's scripted model runs the bash command `git add -f notes.md && echo staged-notes` in its task worktree and later `git add -f other.md && echo staged-other`, T's scripted model answers each message that holds "Question id:" by calling `put_subtask_question_to_user` with that id, the question "May the reviewer commit a file that git ignores?", a context that ends "The reviewer wants to commit it." and the options "Allow it once (recommended)" (answer "Allow once") and "Do not allow it" (answer "Refuse"), then replies "I put the reviewer's request to you.", and the user selects T
- **THEN** T shows one `[data-question-card]` that contains T's question, T's context, `Its own question: "Allow a forced git command?"` and `Allow it once (recommended): "Allow once"`, whose `[data-testid="question-card-from"]` reads "Reviewer", and that has no `[data-testid="question-card-subtask"]`
- **AND** T's transcript has exactly one `thread-message-row` element for the card, and that message contains "This card is shown by the Reviewer thread of this task.", "Options: Allow once | Refuse", "Other questions is set to Ask me for this thread, so the user decides and you do not." and "put_subtask_question_to_user"
- **AND** while the card is open, T's last reply reads "I put the reviewer's request to you.", T's transcript has one open question record of T's question whose `[data-testid="question-record-from"]` reads "Reviewer" and no question record "Allow a forced git command?", T's sidebar row has `data-sidebar-indicator` "waiting", and `git diff --cached --name-only` in R's worktree does not list notes.md
- **AND** after the user ticks "Allow it once (recommended)" and clicks the send button in T, T shows no `[data-question-card]`, R's pending dialogs are empty, `git diff --cached --name-only` lists notes.md, T's record has the outcome "Allow it once (recommended)", and T's transcript contains "Answered a card from the Reviewer thread: Allow a forced git command?", "Answer: Allow once" and "Decided by: the user"
- **AND** after the user clicks the "Reviewer" tab, R shows no `[data-question-card]`, R's question record "Allow a forced git command?" has the outcome "Allow once" and no `[data-testid="question-record-from"]`, and R's transcript contains "staged-notes" and "Decided by the user, passed on by the task lead: Allow once"
- **WHEN** R's scripted model then runs the second command, R shows its own card "Allow a forced git command?", T has one pending card for it, and the user, still on R, ticks "Refuse" on R's card
- **THEN** R's transcript gets a tool result that contains "The user refused this forced git command", `git diff --cached --name-only` does not list other.md, and T's pending cards become empty
- **AND** after the user selects T, T shows no `[data-question-card]`, T's sidebar row does not have `data-sidebar-indicator` "waiting", and T's second question record has the outcome "Not answered"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sub-thread-cards.spec.ts -g "a task lead puts its worker's forced git card to the user in its own words"`

#### Scenario: A helper's forced git card in an epic reaches the user as the workflow lead's own card

- **WHEN** in the desktop app the workflow of TASK-1 runs with the default settings, the scripted model of the workflow thread puts each card it must not decide to the user with `put_subtask_question_to_user`, as the question "About: <the card's heading>" with the context "The lead needs this from you." and one option "Pick <option>" for each option of a choice, or the options "Approve" (answer "Confirm") and "Send back" (answer "Decline") for a confirmation, and then replies "I put it to you.", TASK-1.2's lead L starts an implementer I, I starts a helper IH with a brief that has no role header, IH's scripted model runs the bash command `git add -f notes.md && echo staged-notes` in TASK-1.2's worktree, and the user selects the workflow thread
- **THEN** the workflow thread shows one `[data-question-card]` that contains "About: Allow a forced git command?" and "Asked for the <IH's thread title> thread of subtask TASK-1.2 (Second) of the epic workflow for TASK-1.", whose `[data-testid="question-card-subtask"]` reads "TASK-1.2 Second" and whose `[data-testid="question-card-from"]` reads IH's thread title as the sidebar shows it
- **AND** while the card is open, L's thread, when selected, shows no `[data-question-card]`, and the workflow thread's sidebar row has `data-sidebar-indicator` "waiting"
- **AND** after the user selects the workflow thread again, ticks "Pick Allow once" and clicks the send button, IH's pending dialogs are empty, IH's transcript gets a reply that contains "staged-notes", `git diff --cached --name-only` in TASK-1.2's worktree lists notes.md, and the workflow thread's question record "About: Allow a forced git command?" has the outcome "Pick Allow once", the subtask label "TASK-1.2 Second" and the label of IH
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a helper's forced git card in an epic reaches the user as the workflow lead's own card"`

#### Scenario: The put tool shows the lead's own card, returns at once and records the pick that was passed on

- **WHEN** the tool runs over a fake main process that accepts the card with the title "Which database do we keep?", a blank line and "Body", the labels "Keep Postgres (recommended)" and "Move to SQLite", the decision type `question`, the subtask TASK-1.2 "Second" and the label "Implementer", and over a fake card that stays open until the test answers it; and the tool is called with the question id "q1", that question, the context "Body" and those labels with the answers "Postgres" and "SQLite", the second label with blanks around it
- **THEN** a call with a blank question id, and a call in a thread that cannot show a card, each reply "Nothing was shown" and ask main for nothing
- **AND** the good call returns "The card is open for the user. It is about subtask TASK-1.2 (Second). Do not wait for the answer: pi-gui sends the user's pick to that thread by itself and records it here. Go on with other work or end your turn." while the card is still open; main got the question id, the question, the context and the options with trimmed labels; and the card was opened with that title, those labels and the options `askUser`, the decision type `question`, the subtask and the label "Implementer"
- **AND** after the test picks "Move to SQLite", main is asked to settle "q1" with that pick, and one `workflow-answer` message is recorded: "Answered a question from TASK-1.2 (Second): Which database?", "Answer: SQLite", "Decided by: the user" and "Reason: The user picked it on your card."
- **AND** a second call with an `ask_reason` passes it to main, and after the test closes that card with no pick, main is asked to settle "q1" with no pick and no further message is recorded
- **AND** when main refuses the card with "No open card. Nothing was shown.", the call returns that text and opens no card
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "the put tool shows the lead's own card, returns at once and records the pick that was passed on"`

### Requirement: A reply in text to the agent's card goes to the agent

When the user closes a card an entry point's agent wrote without a pick, pi-gui SHALL tell that agent with one message that names the question id and says what it can do next. A reply the user typed SHALL show in the agent's thread as the user's message, and the record of the agent's card SHALL read "Answered in text". The agent SHALL then be able to answer the card it wrote about with `answer_subtask_question` and `decided_by` user.

#### Scenario: A reply in text to the lead's card reaches the lead, which passes the user's decision on

- **WHEN** in the desktop app with every decision type at its default a task lead T has a reviewer R, R's scripted model runs the bash command `git add -f notes.md && echo staged-notes`, T's scripted model puts the card to the user as "May the reviewer commit a file that git ignores?", and, once it has a message that contains "without a pick", calls `answer_subtask_question` with the question id from that message, the answer "Refuse", `decided_by` "user" and the reason "The user said: keep that file out of git."; and the user selects T, types "Keep that file out of git." in the message box and sends it
- **THEN** T shows no `[data-question-card]`, T's transcript has one user message "Keep that file out of git.", and the question record of T's card has the outcome "Answered in text"
- **AND** R's pending dialogs become empty, T's transcript contains "The user said: keep that file out of git.", and `git diff --cached --name-only` in R's worktree does not list notes.md
- **AND** after the user clicks the "Reviewer" tab, R's transcript contains "The user refused this forced git command"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sub-thread-cards.spec.ts -g "a reply in text to the lead's card reaches the lead, which passes the user's decision on"`

## MODIFIED Requirements

### Requirement: On Lead decides the entry point's agent answers sub-thread cards

A sub-thread card SHALL have the decision type the `lead-decisions` capability gives every card: its own type, else `question`. That type SHALL be read at the entry point only. The message that sends a choice or confirmation to the entry point SHALL say who decides. When the type is "lead" there, it SHALL say that the agent decides and answers with `answer_subtask_question`, and that the agent puts the card to the user with `put_subtask_question_to_user` and `ask_reason` only when the answer is the user's own to give. When the type is "ask" there, it SHALL say that the user decides and the agent does not, that the agent puts the card to the user with `put_subtask_question_to_user`, and that it does not copy the card. Only the entry point SHALL answer a card with `answer_subtask_question`. A self-made answer SHALL need a reason, a cost and an impact, and SHALL post a decision entry of the card's type there and in the sub-thread. pi-gui SHALL refuse a self-made answer to a card whose type is "ask", and an answer passed on as the user's before the agent put the card to the user.

#### Scenario: On Lead decides the task lead answers a worker's forced git card

- **WHEN** in the desktop app the project's default for "Other questions" is "Lead decides", a task lead T has a reviewer R, R's scripted model runs the bash command `git add -f notes.md && echo staged-notes`, and T's scripted model answers the message it gets by calling `answer_subtask_question` with the question id from that message, the answer "Allow once", `decided_by` "workflow", the reason "The review log must be staged.", the cost "None." and the impact "The log is committed."
- **THEN** T's transcript has exactly one `thread-message-row` element whose `thread-message-preview` reads "Card: Allow a forced git command?", and that transcript item's text contains "Reviewer", "Options: Allow once | Refuse", "Question id:" and "answer_subtask_question"
- **AND** R's transcript gets a reply that contains "staged-notes", and `git diff --cached --name-only` in R's worktree lists notes.md
- **AND** T's transcript has one `[data-testid="timeline-decision"]` element with `data-decided-by` "lead" that contains "Decided by the lead", "Other questions", "Allow a forced git command?", "Allow once", "Reviewer", "The review log must be staged.", "None." and "The log is committed."
- **AND** T's transcript has no `[data-testid="question-record"]` element, T shows no `[data-question-card]`, and R's transcript has a `[data-testid="timeline-decision"]` element that contains "Decided by the lead" and "Allow once"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sub-thread-cards.spec.ts -g "on lead decides the task lead answers a worker's forced git card"`

#### Scenario: Sub-thread cards are relayed once and answered only from their entry point

- **WHEN** the workflow owner runs over a fake host where every type but `question` is at its default: workflow W of TASK-1 resolves `question` to "lead" and its lead L of TASK-1.2 "Second" resolves it to "ask"; L's implementer I has an open `select` card s1 "Allow a forced git command?" with the options "Allow once" and "Refuse", an open confirm card c1 "Drop the branch?" and an open text prompt i1, none with a `decisionType`; a task lead T resolves `question` to "lead" and its reviewer R has an open `select` card s2 with no `decisionType`; a task lead U resolves it to "ask" and its reviewer RU has an open `select` card s3 with no `decisionType` and an open `select` card m3 "Merge the pull request?" with `decisionType` `merge`; and the relay runs twice
- **THEN** W got exactly two messages: one contains s1, "Implementer", "TASK-1.2", "Options: Allow once | Refuse" and "This card is shown by the Implementer thread of subtask TASK-1.2 (Second) of the epic workflow for TASK-1.", the other contains c1 and "Answers: Confirm | Decline"; T got exactly one message, and it contains s2 and "This card is shown by the Reviewer thread of this task."; each of these three messages contains "Other questions is set to Lead decides for this thread, so you decide. Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact."
- **AND** U got exactly two messages: the one for s3 contains "Other questions is set to Ask me for this thread, so the user decides and you do not. Put it to the user with put_subtask_question_to_user and this question id.", and the one for m3 contains "Merge is set to Ask me for this thread"; five messages were sent in all, and none contains i1; L, I, R and RU got no message
- **AND** answering s2 from W, s1 from T and i1 from W each returns a refusal and answers no card; answering s3 and m3 from U with `decided_by` "workflow", a reason, a cost and an impact each returns a refusal that contains "is set to Ask me"; and answering s1 from W with `decided_by` "workflow", a reason, a cost and an empty impact returns a refusal and answers no card
- **AND** answering s1 from W with "Allow once", `decided_by` "workflow", a reason, a cost and an impact answers I's card s1 with the value "Allow once", returns a decision entry of type `question` with the label "Other questions", decided by "workflow-lead", with the subtask TASK-1.2 and a what that contains "Implementer", and notes I's thread with that entry
- **AND** answering s2 from T the same way answers R's card s2 and returns an entry of type `question` decided by "lead" with no subtask; answering c1 from W with "Confirm" answers I's card c1 with confirmed true
- **AND** when U puts s3 to the user with the options "Allow it once (recommended)" (answer "Allow once") and "Refuse", the card's title contains `Asked for the Reviewer thread of this task. Its own question: "Allow a forced git command?"` and its label is "Reviewer"; and after the user's pick of the first option is settled, RU's card s3 is answered with the value "Allow once" and RU's thread is noted with "Decided by the user, passed on by the task lead: Allow once"
- **AND** after U pins `merge` to "lead", answering m3 from U with `decided_by` "workflow", a reason, a cost and an impact returns a decision entry of type `merge` with the label "Merge", decided by "lead", whose text contains "Reviewer"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts -g "sub-thread cards are relayed once and answered only from their entry point"`

### Requirement: A sub-thread card open at a restart reaches the entry point again

When pi-gui stops while a sub-thread's choice or confirmation is open, after the next start the sub-thread SHALL be asked to ask again, and the card it opens SHALL go to its entry point's agent like any new card. The record of the card that agent wrote before the restart SHALL read "Not answered".

#### Scenario: A worker's card open at a restart shows in the lead again

- **WHEN** in the desktop app a task lead T has a reviewer R, R's scripted model runs the bash command `git add -f notes.md && echo staged-notes` on its brief and runs it again when it gets the note that the app stopped while it waited, T's scripted model puts each card it is sent to the user as "May the reviewer commit a file that git ignores?" with the first option "Allow it once (recommended)" (answer "Allow once"), T shows that card, and then the app quits and starts again with the same user data
- **THEN** after the restart, when the user selects T, T shows one `[data-question-card]` that contains T's question and whose `[data-testid="question-card-from"]` reads "Reviewer"
- **AND** T's first question record of that question has the outcome "Not answered", and its last one is open
- **AND** after the user ticks "Allow it once (recommended)" and clicks the send button in T, `git diff --cached --name-only` in R's worktree lists notes.md, and T shows no `[data-question-card]`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sub-thread-cards.spec.ts -g "a worker's card open at a restart reaches the lead and the user again"`

## REMOVED Requirements

### Requirement: A sub-thread card shows at its entry point

**Reason**: The user no longer gets a copy of a sub-thread's choice or confirmation. Only a text prompt shows at the entry point.

**Migration**: See "A sub-thread's choice or confirmation goes to its entry point's agent".

### Requirement: An answer at the entry point answers the sub-thread's card once

**Reason**: The user answers the card the entry point's agent wrote, not a copy of the sub-thread's card. Records of copies saved before still show.

**Migration**: See "The entry point's agent puts a card to the user in its own words".
