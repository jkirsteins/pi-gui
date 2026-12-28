# sub-thread-cards Specification

## Purpose

TBD - created by archiving change sub-thread-cards-reach-entry-point. Update Purpose after archive.

## Requirements

### Requirement: A sub-thread card shows at its entry point

Every open card of a sub-thread SHALL also show in its entry point. A sub-thread is a thread under a task lead, at any depth, other than a subtask lead. Its entry point is the workflow thread in an epic, else the task lead. The copy SHALL carry the sub-thread's label and, in an epic, the subtask. A choice or confirmation that goes to the entry point's agent SHALL NOT show there; the `lead-decisions` capability says which card does. The sub-thread SHALL keep its own cards. Threads outside a task or workflow SHALL keep theirs in place.

#### Scenario: A sub-thread card shows at its entry point

- **WHEN** an app state has every decision type at its default and holds: a task lead T in a task worktree with an open confirm card t1; T's reviewer R (link from T with `role: "reviewer"`) with an open `select` card r1 "Allow a forced git command?" and an open text prompt r2; a helper H of R (link from R with no `role`, thread title "Check the log") with an open `select` card h1; a plain thread P in the primary workspace whose child PC has an open `select` card p1; and a workflow thread W whose lead L of TASK-1.2 "Second" has an open confirm card l1, an implementer I (link from L with `role: "implementer"`) and a helper IH of I (thread title "Read the docs") with an open `select` card ih1
- **THEN** the cards shown in T are, in order, t1 owned by T with no label, r1 and r2 owned by R with the label "Reviewer" and no subtask, and h1 owned by H with the label "Check the log"; and T's sidebar entry is waiting
- **AND** the cards shown in R are exactly r1 and r2, and in H exactly h1, each with no label
- **AND** the cards shown in P are none, and in PC exactly p1
- **AND** the cards shown in W are l1 owned by L with the subtask "TASK-1.2 Second" and no label, then ih1 owned by IH with the subtask "TASK-1.2 Second" and the label "Read the docs"; the cards shown in L and I are none; the cards shown in IH are exactly ih1
- **AND** after T pins `question` to "lead", the cards shown in T are t1 and r2 only, and R still shows r1 and r2
- **AND** after W pins `question` to "lead" and L pins `question` to "ask", W shows no card, and IH still shows ih1
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts -g "a sub-thread card shows at its entry point"`

### Requirement: An answer at the entry point answers the sub-thread's card once

The user's answer to a copy in the entry point SHALL answer the sub-thread's card, once, and the copy and the sub-thread's own card SHALL then close. A choice or a confirmation for the user SHALL also be recorded in the entry point's transcript when it opens, with the same labels as the copy. That record and the sub-thread's own record SHALL show the outcome.

#### Scenario: A worker's forced git card is answered in the lead thread

- **WHEN** in the desktop app a task lead T has a reviewer R, and R's scripted model runs the bash command `git add -f notes.md && echo staged-notes` in its task worktree, and the user selects T
- **THEN** T shows one `[data-question-card]` that contains "Allow a forced git command?", whose `[data-testid="question-card-from"]` reads "Reviewer", and that has no `[data-testid="question-card-subtask"]`
- **AND** T's transcript has one open question record "Allow a forced git command?" whose `[data-testid="question-record-from"]` reads "Reviewer"; T's sidebar row has `data-sidebar-indicator` "waiting"; and `git diff --cached --name-only` in R's worktree does not list notes.md
- **AND** after the user ticks "Allow once" and clicks the send button in T, T shows no `[data-question-card]`, R's pending dialogs are empty, R's transcript gets a reply that contains "staged-notes", and `git diff --cached --name-only` lists notes.md
- **AND** T's question record "Allow a forced git command?" then has the outcome "Allow once" and the label "Reviewer"
- **AND** after the user clicks the "Reviewer" tab, R shows no `[data-question-card]`, and R's question record "Allow a forced git command?" has the outcome "Allow once" and no `[data-testid="question-record-from"]`
- **WHEN** R's scripted model then runs the bash command `git add -f other.md && echo staged-other`, R shows the card "Allow a forced git command?" for it, and the user, still on R, ticks "Refuse" on R's card, which answers it at once because R is read-only and has no send button
- **THEN** R's transcript gets a tool result that contains "The user refused this forced git command", and `git diff --cached --name-only` does not list other.md
- **AND** after the user selects T, T shows no `[data-question-card]`, T's sidebar row does not have `data-sidebar-indicator` "waiting", and T's second question record "Allow a forced git command?" has the outcome "Refuse" and the label "Reviewer"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sub-thread-cards.spec.ts -g "a worker's forced git card is answered in the lead thread"`

#### Scenario: A helper's forced git card in an epic is answered in the workflow thread

- **WHEN** in the desktop app the workflow of TASK-1 runs with the default settings, TASK-1.2's lead L starts an implementer I, I starts a helper IH with a brief that has no role header, IH's scripted model runs the bash command `git add -f notes.md && echo staged-notes` in TASK-1.2's worktree, and the user selects the workflow thread
- **THEN** the workflow thread shows one `[data-question-card]` that contains "Allow a forced git command?", whose `[data-testid="question-card-subtask"]` reads "TASK-1.2 Second" and whose `[data-testid="question-card-from"]` reads IH's thread title as the sidebar shows it
- **AND** while the card is open, L's thread, when selected, shows no `[data-question-card]`, and the workflow thread's sidebar row has `data-sidebar-indicator` "waiting"
- **AND** after the user selects the workflow thread again, ticks "Allow once" and clicks the send button, IH's pending dialogs are empty, IH's transcript gets a reply that contains "staged-notes", `git diff --cached --name-only` in TASK-1.2's worktree lists notes.md, and the workflow thread's question record "Allow a forced git command?" has the outcome "Allow once", the subtask label "TASK-1.2 Second" and the label of IH
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a helper's forced git card in an epic is answered in the workflow thread"`

### Requirement: On Lead decides the entry point's agent answers sub-thread cards

A sub-thread card SHALL have the decision type the `lead-decisions` capability gives every card: its own type, else `question`. That type SHALL be read at the entry point only. When it is "lead" there, pi-gui SHALL send each sub-thread choice or confirmation to the entry point as one message, once, with the card, the sub-thread's label, the subtask in an epic and a question id, and SHALL show no copy there. Only the entry point SHALL answer it with `answer_subtask_question`. A self-made answer SHALL need a reason, a cost and an impact, and SHALL post a decision entry of the card's type there and in the sub-thread. The message SHALL tell the agent to ask the user first when the answer is not clear only while the entry point's `question` setting is "ask"; on "lead" it SHALL say that the agent decides, and that it asks the user first with `ask_user` and `ask_reason` only when the answer is the user's own to give.

#### Scenario: On Lead decides the task lead answers a worker's forced git card

- **WHEN** in the desktop app the project's default for "Other questions" is "Lead decides", a task lead T has a reviewer R, R's scripted model runs the bash command `git add -f notes.md && echo staged-notes`, and T's scripted model answers the message it gets by calling `answer_subtask_question` with the question id from that message, the answer "Allow once", `decided_by` "workflow", the reason "The review log must be staged.", the cost "None." and the impact "The log is committed."
- **THEN** T's transcript has exactly one `thread-message-row` element whose `thread-message-preview` reads "Card: Allow a forced git command?", and that transcript item's text contains "Reviewer", "Options: Allow once | Refuse", "Question id:" and "answer_subtask_question"
- **AND** R's transcript gets a reply that contains "staged-notes", and `git diff --cached --name-only` in R's worktree lists notes.md
- **AND** T's transcript has one `[data-testid="timeline-decision"]` element with `data-decided-by` "lead" that contains "Decided by the lead", "Other questions", "Allow a forced git command?", "Allow once", "Reviewer", "The review log must be staged.", "None." and "The log is committed."
- **AND** T's transcript has no `[data-testid="question-record"]` element, T shows no `[data-question-card]`, and R's transcript has a `[data-testid="timeline-decision"]` element that contains "Decided by the lead" and "Allow once"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sub-thread-cards.spec.ts -g "on lead decides the task lead answers a worker's forced git card"`

#### Scenario: Sub-thread cards are relayed once and answered only from their entry point

- **WHEN** the workflow owner runs over a fake host where every type but `question` is at its default: workflow W of TASK-1 resolves `question` to "lead" and its lead L of TASK-1.2 "Second" resolves it to "ask"; L's implementer I has an open `select` card s1 "Allow a forced git command?" with the options "Allow once" and "Refuse", an open confirm card c1 "Drop the branch?" and an open text prompt i1, none with a `decisionType`; a task lead T resolves `question` to "lead" and its reviewer R has an open `select` card s2 with no `decisionType`; a task lead U resolves it to "ask" and its reviewer RU has an open `select` card s3 with no `decisionType` and an open `select` card m3 "Merge the pull request?" with `decisionType` `merge`; and the relay and the record pass each run twice
- **THEN** W got exactly two messages: one contains s1, "Implementer", "TASK-1.2" and "Options: Allow once | Refuse", the other contains c1 and "Answers: Confirm | Decline"; T got exactly one message, and it contains s2 and "Reviewer"; no message contains i1, s3 or m3; L, I, R, U and RU got no message; each of the three messages contains "Other questions is set to Lead decides for this thread, so you decide." and "Only when the answer is the user's own to give, ask them first with ask_user and ask_reason, then pass on their answer with decided_by user."
- **AND** s3 and m3 were each recorded exactly once, into U, with the label "Reviewer" and no subtask; s1, s2, c1 and i1 were recorded nowhere
- **AND** answering s2 from W, s1 from T, s3 from U, i1 from W and m3 from U each returns a refusal and answers no card, and answering s1 from W with `decided_by` "workflow", a reason, a cost and an empty impact returns a refusal and answers no card
- **AND** answering s1 from W with "Allow once", `decided_by` "workflow", a reason, a cost and an impact answers I's card s1 with the value "Allow once", returns a decision entry of type `question` with the label "Other questions", decided by "workflow-lead", with the subtask TASK-1.2 and a what that contains "Implementer", and notes I's thread with that entry
- **AND** answering s2 from T the same way answers R's card s2 and returns an entry of type `question` decided by "lead" with no subtask; answering c1 from W with "Confirm" answers I's card c1 with confirmed true
- **AND** after U pins `merge` to "lead" and the relay runs twice, U got exactly one message, it contains m3 and "Otherwise ask the user with ask_user first", and four messages were sent in all; answering m3 from U the same way returns a decision entry of type `merge` with the label "Merge", decided by "lead", whose text contains "Reviewer"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts -g "sub-thread cards are relayed once and answered only from their entry point"`

### Requirement: A sub-thread card open at a restart reaches the entry point again

When pi-gui stops while a sub-thread's choice or confirmation is open, after the next start the sub-thread SHALL be asked to ask again, and the card it opens SHALL show at its entry point like any new card. The copy recorded before the restart SHALL read "Not answered".

#### Scenario: A worker's card open at a restart shows in the lead again

- **WHEN** in the desktop app a task lead T has a reviewer R, R's scripted model runs the bash command `git add -f notes.md && echo staged-notes` on its brief and runs it again when it gets the note that the app stopped while it waited, T shows the card "Allow a forced git command?", and then the app quits and starts again with the same user data
- **THEN** after the restart, when the user selects T, T shows one `[data-question-card]` that contains "Allow a forced git command?" and whose `[data-testid="question-card-from"]` reads "Reviewer"
- **AND** T's transcript has two question records "Allow a forced git command?": the first has the outcome "Not answered", the second is open
- **AND** after the user ticks "Allow once" and clicks the send button in T, R's transcript gets a reply that contains "staged-notes", and `git diff --cached --name-only` in R's worktree lists notes.md
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sub-thread-cards.spec.ts -g "a worker's card open at a restart shows in the lead again"`
