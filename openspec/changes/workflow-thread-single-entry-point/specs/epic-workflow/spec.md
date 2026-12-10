## ADDED Requirements

### Requirement: A lead's question goes to the workflow thread

When the lead of a workflow subtask calls `ask_user`, pi-gui SHALL NOT show the question to the user. It SHALL send the workflow thread one message per question, with the subtask's ID and title, the question, its context, its options and a question id. The workflow agent's answer SHALL become the result of the lead's `ask_user` call, and SHALL be shown in the workflow thread with the subtask, the question, the answer, who decided and a one-line reason.

#### Scenario: A lead's question is answered through the workflow thread

- **WHEN** in the desktop app the workflow of TASK-1 runs, the scripted model of TASK-1.2's lead calls `ask_user` with the question "Which database?", the context "Both work." and the options "Postgres" and "SQLite", and the scripted model of the workflow thread, once the test lets it, answers the message it got by calling `answer_subtask_question` with the question id from that message, the answer "Postgres", `decided_by` "workflow" and the reason "The epic names Postgres."
- **THEN** while the question is open, the TASK-1.2 lead thread, when selected, shows no `[data-question-card]` and no dialog, its sidebar row does not have `data-sidebar-indicator` "waiting", and the board row of TASK-1.2 reads "Running"
- **AND** the workflow thread's transcript has a user message that contains "TASK-1.2", "Second", "Which database?", "Both work.", "Postgres", "SQLite" and "answer_subtask_question"
- **AND** the workflow thread's transcript then shows a `workflow-answer` message that contains "TASK-1.2", "Second", "Which database?", "Postgres", "the workflow agent" and "The epic names Postgres."
- **AND** the next model request of TASK-1.2's lead holds a tool result that contains `The workflow thread answered "Which database?" with: Postgres` and "counts as the user's answer"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's question is answered through the workflow thread"`

### Requirement: The workflow agent answers only its own leads' questions

pi-gui SHALL offer threads the tool `answer_subtask_question` (question id, answer, who decided, reason). It SHALL answer an open `ask_user` question of a lead of the calling thread's workflow with the given text. It SHALL refuse, and answer nothing, for any other card. Each question SHALL be sent to the workflow thread once.

#### Scenario: Only the workflow's own lead questions are relayed and answered, once each

- **WHEN** the workflow owner runs over a fake host where workflow W1 has leads L1 and L2 and workflow W2 has lead L3; L1 has an open `select` card marked `askUser` (id q1) and an open confirm card "Approve design: A" (id d1); L2 has an open `select` card "PR #7 is ready. Merge it?" without the mark (id m1); L3 has an open `select` card marked `askUser` (id q3); and a thread in no workflow has an open `select` card marked `askUser` (id q9); and the relay runs twice
- **THEN** W1's thread got exactly one message, and it contains q1; W2's thread got exactly one message, and it contains q3; no message contains d1, m1 or q9
- **AND** answering from W1's thread with the ids d1, m1, q3 and q9 each returns a refusal and answers no card, and answering q1 with "Postgres" answers exactly L1's card q1 with the value "Postgres"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "only the workflow's own lead questions are relayed and answered, once each"`

### Requirement: The workflow thread gets the workflow agent's instructions

pi-gui SHALL add a "workflow agent" section to the system prompt of every run of a thread that runs a workflow, and to no other thread. The section SHALL cover: scope discipline, the smallest change that meets the subtask's acceptance criteria, one small mergeable pull request per subtask, when to ask the user instead of answering, and that every answer is recorded in the thread.

#### Scenario: The workflow agent instructions load only in workflow threads

- **WHEN** the workflow runtime extension's `before_agent_start` handler runs once for a thread whose `workflowOf` returns the workflow of TASK-1, and once for a thread whose `workflowOf` returns null
- **THEN** the first returns a system prompt that keeps the original prompt and adds the heading "You run an epic workflow" with the texts "TASK-1", "backlog task", "acceptance criteria", "small pull request", "ask_user" and "answer_subtask_question"
- **AND** the second returns no change to the system prompt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent instructions load only in workflow threads"`

### Requirement: The workflow thread shows its leads' cards to the user

Every open card of a workflow lead other than an `ask_user` question (confirm, pick and text prompts, including the design approval and the plan approval) SHALL show in the workflow thread, after the workflow thread's own cards, one at a time, labelled with the subtask's ID and title. The user's answer there SHALL answer the lead's own card.

#### Scenario: A lead's cards are answered in the workflow thread

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges and a project extension that makes TASK-1.2's lead open a confirm card "Approve design: A" and TASK-1.3's lead open a pick card "Which store?" with the options "Disk" and "Memory", and the user selects the workflow thread once both cards are open
- **THEN** the workflow thread shows a `[data-question-card]` whose `[data-testid="question-card-subtask"]` reads "TASK-1.2 Second" and that contains "Approve design: A"
- **AND** after the user clicks Confirm on it, the card shows "TASK-1.3 Third" and "Which store?", and after the user clicks "Disk", TASK-1.2's lead got the answer confirmed and TASK-1.3's lead got the answer "Disk"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's cards are answered in the workflow thread"`

### Requirement: A lead thread asks the user nothing

A workflow lead's thread SHALL show no card and SHALL NOT have the waiting mark. The workflow thread's row SHALL have the waiting mark while one of its leads has a card for the user. A desktop notification for a lead's card SHALL name and open the workflow thread, and a lead's `ask_user` question SHALL send none. A thread that is not a workflow lead SHALL keep its own cards, waiting mark and notifications.

#### Scenario: A lead thread shows no card and no waiting mark

- **WHEN** in the desktop app with notifications logged the workflow of TASK-1 runs and TASK-1.2 has its lead, the user selects another thread, TASK-1.2's lead gets an open confirm card "Approve design: A", and then the user selects the TASK-1.2 lead thread
- **THEN** the notification log has an entry that contains "Approve design: A" whose `sessionRef` is the workflow thread and whose title is the workflow thread's title, and no entry whose `sessionRef` is the lead
- **AND** the lead thread shows no `[data-question-card]` and no dialog, the lead's sidebar row does not have `data-sidebar-indicator` "waiting", and the workflow thread's row has `data-sidebar-indicator` "waiting"
- **AND** after the user confirms the card in the workflow thread, the workflow thread's row no longer has `data-sidebar-indicator` "waiting"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead thread shows no card and no waiting mark"`

#### Scenario: A thread outside a workflow keeps its own cards and waiting mark

- **WHEN** an app state has a thread T that is in no workflow, with an open `select` card marked `askUser` and an open confirm card, and a workflow thread W whose lead L of TASK-1.2 has an open confirm card and an open `select` card marked `askUser`
- **THEN** the cards shown in T are exactly T's two cards, each owned by T and with no subtask label, T's sidebar entry is waiting, and the notification target of each of T's cards is T
- **AND** the cards shown in L are none and L's sidebar entry is not waiting; the cards shown in W are exactly L's confirm card, owned by L and labelled TASK-1.2, and W's sidebar entry is waiting; the notification target of L's confirm card is W, and L's `askUser` card has no notification target
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-cards.spec.ts -g "a thread outside a workflow keeps its own cards and waiting mark"`

### Requirement: A workflow lead follows the workflow's rules

pi-gui SHALL start each lead with the app-owned flag `pi-gui-workflow-lead` set to the workflow thread's session id, keeping the project's remembered flags. With it, the lifecycle plugin SHALL give the lead a "workflow lead" section and the workflow thread's id: every decision goes to `ask_user`; the workflow's answer counts as the user's; the user approves designs on their cards; merges run on a standing approval; a blocked merge is reported to the workflow.

#### Scenario: A workflow lead gets the workflow rules, and other leads do not

- **WHEN** the lifecycle plugin runs a lead at stage discuss once with the flag `pi-gui-workflow-lead` set to "wf-1" and once without it, and in each run the lead's run starts and the lead calls `ask_user` with the question "Which way?" and a fake card that answers "Lazy picker"
- **THEN** with the flag, the system prompt contains the heading "You lead a subtask of an epic workflow", the texts "counts as the user's answer", "standing approval to merge", "merge-approved" and "send_message_to_thread", and the line "- Workflow thread: session id wf-1"; and the `ask_user` reply is `The workflow thread answered "Which way?" with: Lazy picker. For this task this counts as the user's answer.`
- **AND** without the flag, the system prompt contains none of "You lead a subtask of an epic workflow" and "Workflow thread: session id", and the reply is `The user answered "Which way?" with: Lazy picker`
- **AND** in both runs the card's options include `askUser: true`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/workflow-lead.test.ts "a workflow lead gets the workflow rules, and other leads do not"`

### Requirement: A workflow lead's safe pull request is merged without a card

For a lead with the flag `pi-gui-workflow-lead`, starting the workflow SHALL count as the user's standing approval to merge. When its run settles at monitor, its pull request is open, ready, without conflicts or failing or pending checks, and the review log has no open blocking finding, the lifecycle plugin SHALL send it one displayed `merge-approved` message that starts a turn, and no card. Otherwise it SHALL send nothing. A lead without the flag SHALL get the merge card.

#### Scenario: A workflow lead's ready, green pull request is merged with no card, and a blocked one is not

- **WHEN** the lifecycle plugin runs leads at stage monitor whose fake `gh` reports PR #21: a lead with the flag `pi-gui-workflow-lead`, the pull request open, not a draft, mergeable, with one passed check, and a review log whose only finding is closed, whose run settles twice; the same with one failed check; the same with one check still in progress; the same with an open `- [ ] BLOCKING:` finding in the review log; and a lead without the flag with the ready pull request
- **THEN** the first lead got exactly one `merge-approved` message, displayed, starting a turn and containing "PR #21", and no card
- **AND** the leads with the failed check, the check in progress and the open finding got no message and no card
- **AND** the lead without the flag got the card "PR #21 is ready. Merge it?" and no message
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a workflow lead's ready, green pull request is merged with no card, and a blocked one is not"`

### Requirement: Finished leads are archived with their workers

When the runner finds a subtask merged and its lead's task state at done with no outcome or with outcome completed, and the lead's thread is not running, it SHALL archive the lead thread and every thread it started, as the sidebar's Archive does, without a card, and SHALL save that it did. It SHALL archive each lead at most once, so a restored lead stays restored. A lead that ended closed or failed SHALL NOT be archived. Nothing SHALL be deleted.

#### Scenario: Finished leads are archived with their workers, closed ones are not

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges, the leads of TASK-1.2 and TASK-1.4 each start a worker thread, the lead task states become: TASK-1.2 done with no outcome, TASK-1.3 done with outcome completed, TASK-1.4 done with outcome closed, every lead is idle, and the runner runs; then the user restores TASK-1.2's lead and the runner runs again
- **THEN** after the first run the archived threads are exactly TASK-1.2's lead, its worker and TASK-1.3's lead, the workflow thread is still the selected thread, and the worktree folders of all three leads still exist
- **AND** after the restore and the second run TASK-1.2's lead is not archived, and the board rows read TASK-1.2 "Done", TASK-1.3 "Done" and TASK-1.4 "Failed"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "finished leads are archived with their workers, closed ones are not"`

## MODIFIED Requirements

### Requirement: The workflow board shows each subtask's state

The workflow thread's view SHALL show one row per subtask with its backlog ID, title and status: "Done" when merged, "Failed" when failed, "Needs you" when started and its lead has an open card for the user (any open card other than an `ask_user` question), and "Running" when started otherwise. A subtask not started SHALL read "Blocked: <IDs> ended without a merge" when dependencies failed, else "Waiting on <IDs>". Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: Board statuses

- **WHEN** the workflow from "Leads start in their own worktrees and nest under the workflow" is shown; then TASK-1.2's lead gets an open text prompt "Which one?"; then the user answers it with "The first" in the workflow thread, TASK-1.2's lead state becomes stage done with outcome closed, and the runner runs; then the user clicks the TASK-1.2 row
- **THEN** the rows first read TASK-1.1 "Done", TASK-1.2 "Running" and TASK-1.3 "Waiting on TASK-1.2"; then TASK-1.2 reads "Needs you"; then TASK-1.2 reads "Failed", TASK-1.3 reads "Blocked: TASK-1.2 ended without a merge" and has no lead; then TASK-1.2's lead thread is the selected thread
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "board statuses"`
