## MODIFIED Requirements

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

### Requirement: On Lead decides the entry point's agent answers sub-thread cards

A sub-thread card SHALL have the decision type the `lead-decisions` capability gives every card: its own type, else `question`. That type SHALL be read at the entry point only. When it is "lead" there, pi-gui SHALL send each sub-thread choice or confirmation to the entry point as one message, once, with the card, the sub-thread's label, the subtask in an epic and a question id, and SHALL show no copy there. Only the entry point SHALL answer it with `answer_subtask_question`. A self-made answer SHALL need a reason, a cost and an impact, and SHALL post a decision entry of the card's type there and in the sub-thread. The message SHALL tell the agent to ask the user first when the answer is not clear only while the entry point's `question` setting is "ask"; on "lead" it SHALL say that the agent cannot ask the user.

#### Scenario: On Lead decides the task lead answers a worker's forced git card

- **WHEN** in the desktop app the project's default for "Other questions" is "Lead decides", a task lead T has a reviewer R, R's scripted model runs the bash command `git add -f notes.md && echo staged-notes`, and T's scripted model answers the message it gets by calling `answer_subtask_question` with the question id from that message, the answer "Allow once", `decided_by` "workflow", the reason "The review log must be staged.", the cost "None." and the impact "The log is committed."
- **THEN** T's transcript has exactly one `thread-message-row` element whose `thread-message-preview` reads "Card: Allow a forced git command?", and that transcript item's text contains "Reviewer", "Options: Allow once | Refuse", "Question id:" and "answer_subtask_question"
- **AND** R's transcript gets a reply that contains "staged-notes", and `git diff --cached --name-only` in R's worktree lists notes.md
- **AND** T's transcript has one `[data-testid="timeline-decision"]` element with `data-decided-by` "lead" that contains "Decided by the lead", "Other questions", "Allow a forced git command?", "Allow once", "Reviewer", "The review log must be staged.", "None." and "The log is committed."
- **AND** T's transcript has no `[data-testid="question-record"]` element, T shows no `[data-question-card]`, and R's transcript has a `[data-testid="timeline-decision"]` element that contains "Decided by the lead" and "Allow once"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sub-thread-cards.spec.ts -g "on lead decides the task lead answers a worker's forced git card"`

#### Scenario: Sub-thread cards are relayed once and answered only from their entry point

- **WHEN** the workflow owner runs over a fake host where every type but `question` is at its default: workflow W of TASK-1 resolves `question` to "lead" and its lead L of TASK-1.2 "Second" resolves it to "ask"; L's implementer I has an open `select` card s1 "Allow a forced git command?" with the options "Allow once" and "Refuse", an open confirm card c1 "Drop the branch?" and an open text prompt i1, none with a `decisionType`; a task lead T resolves `question` to "lead" and its reviewer R has an open `select` card s2 with no `decisionType`; a task lead U resolves it to "ask" and its reviewer RU has an open `select` card s3 with no `decisionType` and an open `select` card m3 "Merge the pull request?" with `decisionType` `merge`; and the relay and the record pass each run twice
- **THEN** W got exactly two messages: one contains s1, "Implementer", "TASK-1.2" and "Options: Allow once | Refuse", the other contains c1 and "Answers: Confirm | Decline"; T got exactly one message, and it contains s2 and "Reviewer"; no message contains i1, s3 or m3; L, I, R, U and RU got no message; each of the three messages contains "You cannot ask the user" and does not contain "ask_user"
- **AND** s3 and m3 were each recorded exactly once, into U, with the label "Reviewer" and no subtask; s1, s2, c1 and i1 were recorded nowhere
- **AND** answering s2 from W, s1 from T, s3 from U, i1 from W and m3 from U each returns a refusal and answers no card, and answering s1 from W with `decided_by` "workflow", a reason, a cost and an empty impact returns a refusal and answers no card
- **AND** answering s1 from W with "Allow once", `decided_by` "workflow", a reason, a cost and an impact answers I's card s1 with the value "Allow once", returns a decision entry of type `question` with the label "Other questions", decided by "workflow-lead", with the subtask TASK-1.2 and a what that contains "Implementer", and notes I's thread with that entry
- **AND** answering s2 from T the same way answers R's card s2 and returns an entry of type `question` decided by "lead" with no subtask; answering c1 from W with "Confirm" answers I's card c1 with confirmed true
- **AND** after U pins `merge` to "lead" and the relay runs twice, U got exactly one message, it contains m3 and "Otherwise ask the user with ask_user first", and four messages were sent in all; answering m3 from U the same way returns a decision entry of type `merge` with the label "Merge", decided by "lead", whose text contains "Reviewer"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts -g "sub-thread cards are relayed once and answered only from their entry point"`
