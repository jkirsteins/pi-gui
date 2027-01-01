# epic-workflow Specification

## Purpose

Run a Backlog.md parent task (an epic) from one place. One approved plan makes a thread the epic's **workflow thread** (also "workflow lead"). Plain code then starts a **lead**, the task lead of one subtask, once every subtask it waits on is **settled** (merged or skipped), shows each subtask's state on a board, and lets the user approve ready designs as a batch. The thread **decides its plan changes** when "Design and plan approval" is "Lead decides" there and the thread is no subtask lead.

## Requirements

### Requirement: One approval starts an epic workflow

pi-gui SHALL offer threads the tool `propose_epic_plan` (parent task, concurrency, and edges between Backlog.md subtasks). A valid plan SHALL show one confirm card with the graph and the concurrency. On approval the thread SHALL become the epic's workflow thread.

#### Scenario: The plan card

- **WHEN** the tool gets a valid plan
- **THEN** one card "Run <ID> as a workflow?" shows each subtask still to do with what it waits on, the done subtasks and the concurrency

#### Scenario: The user approves

- **WHEN** the user confirms the card
- **THEN** that thread, and no other, has a "Workflow" badge, and its Workflow tab shows the board "Workflow: <ID>"

### Requirement: A plan that is not approved stores nothing

pi-gui SHALL refuse an invalid plan without a card, and name the problem. In a thread that already runs a workflow it SHALL refuse and name `update_epic_plan`. Without approval nothing SHALL be stored.

#### Scenario: A bad graph or concurrency

- **WHEN** an edge names no subtask, edges form a cycle, or the concurrency is 0
- **THEN** the reply names the problem and no card shows

#### Scenario: The thread already runs a workflow

- **WHEN** it proposes a plan again
- **THEN** it is refused and `update_epic_plan` is named

#### Scenario: The user declines

- **WHEN** the user declines the card
- **THEN** the reply says the user did not approve and nothing is stored

### Requirement: A subtask starts when its dependencies are settled

Plain code, not an agent, SHALL decide starts and results. pi-gui SHALL start a lead for a subtask only when it has no lead, every subtask it waits on is settled, and the workflow thread is not archived. A dependency that was already done in the backlog before the run SHALL count as merged.

#### Scenario: Every dependency is settled

- **WHEN** every dependency is merged or skipped
- **THEN** the subtask can start

#### Scenario: A dependency is running or failed

- **WHEN** a dependency is running or failed
- **THEN** the subtask does not start

#### Scenario: The workflow thread is archived

- **WHEN** the workflow thread is archived
- **THEN** no subtask starts

### Requirement: Running subtasks stay within the concurrency

At most `concurrency` subtasks SHALL run at once. Free places SHALL go to the subtasks that can start, in ordinal order.

#### Scenario: More subtasks can start than fit

- **WHEN** there are fewer free places than startable subtasks
- **THEN** the ones with the lowest ordinals start

### Requirement: A subtask's result comes from its lead's task

A started subtask SHALL be merged when its lead's task is done, with or without a merged pull request, and failed when that task was closed. Until then it SHALL be running. A lead that cannot start SHALL make its subtask failed. Results SHALL be saved.

#### Scenario: The lead is still at work

- **WHEN** the lead's task is not at done
- **THEN** the subtask is running

#### Scenario: The task is done

- **WHEN** it is done with no outcome or the outcome completed
- **THEN** the subtask is merged

#### Scenario: The task is closed

- **WHEN** it is done with the outcome closed
- **THEN** the subtask is failed

### Requirement: A saved result stays

A saved merged or skipped result SHALL never change. A saved failed one SHALL become merged when its lead's task is done and not closed, and otherwise stay failed.

#### Scenario: A merged or skipped subtask's task changes

- **WHEN** its lead's task state is gone or changes
- **THEN** the result is the same

#### Scenario: A failed subtask is completed later

- **WHEN** its lead's task is then done and not closed
- **THEN** it is merged and the subtasks that wait on it can start

### Requirement: Each started subtask runs as a normal task lead

The runner SHALL start each subtask as a thread with no parent thread in a new worktree of the project, branched from the newest commit of the base branch on `origin` (the lifecycle base), so the lifecycle makes it the lead. Its first message SHALL name the subtask's backlog ID. A subtask SHALL never get a second lead, also across restarts. The runner SHALL run at app start, after a plan approval and every 60 seconds. Each lead SHALL nest under its workflow thread in the sidebar.

#### Scenario: Leads start in their own worktrees and nest under the workflow

- **WHEN** a plan is approved and a subtask can start
- **THEN** it gets one new lead, at stage discuss, in its own worktree from the newest base commit on `origin`, nested under the workflow thread

#### Scenario: Dependents start after the merge, also after a restart

- **WHEN** a dependency's lead is done and the app is launched again
- **THEN** the dependent gets one lead and the dependency still has exactly one

### Requirement: The workflow board shows each subtask's state

The board SHALL show one row per subtask: a status icon, backlog ID, title and status text, with rows and icons carrying the status. Clicking a started subtask's row SHALL open its lead thread.

#### Scenario: A started row is clicked

- **WHEN** the user clicks it
- **THEN** its lead thread is selected

### Requirement: A row's text names the subtask's state

The text SHALL be "Done" (merged), "Skipped", "Failed", "Needs you", "Running" (or the lead's progress), "Ready - queued" (not started, every dependency settled) or "Waiting on <IDs>". A skipped row SHALL have its own status icon.

#### Scenario: A lead is running

- **WHEN** it has no card for the user and no progress
- **THEN** the row reads "Running"

#### Scenario: A subtask can start but has no free place

- **WHEN** every dependency is settled
- **THEN** it reads "Ready - queued"

#### Scenario: A subtask is skipped

- **WHEN** the user looks at its row
- **THEN** it reads "Skipped" with its own icon

### Requirement: A row needs the user only for the user's cards

A row SHALL read "Needs you" while its lead has an open card for the user: any open card that does not go to the workflow lead by the workflow thread's saved settings.

#### Scenario: The user decides the card

- **WHEN** a lead's card is the user's to decide
- **THEN** the row reads "Needs you" and counts as needs you

#### Scenario: The workflow lead decides the card

- **WHEN** the card's type is "lead" for the workflow thread
- **THEN** the row counts as running, with no design approval and no attention entry

### Requirement: A waiting row names its blockers

"Waiting on <IDs>" SHALL name only direct unsettled blockers that the step header does not name, and read "Waiting" when none remain. A subtask not started whose dependencies failed SHALL read "Blocked: <IDs> ended without a merge". No subtask SHALL read as blocked by or waiting on a skipped one.

#### Scenario: The header names the blocker

- **WHEN** it is the only blocker
- **THEN** the row reads "Waiting"

#### Scenario: A dependency failed

- **WHEN** the subtask has not started
- **THEN** it reads "Blocked: <ID> ended without a merge" and gets no lead

### Requirement: Ready designs are approved as a batch

The board SHALL list, under "Designs ready for approval", every lead of the workflow that has an open confirm card whose title starts with the lifecycle's "Approve design: " prefix, with that card's message. A button "Approve <N> designs" SHALL answer exactly the listed cards as confirmed, each through its own lead's card, and SHALL leave every other card open.

#### Scenario: One click approves the listed designs

- **WHEN** two leads have design cards and a third has another confirm card
- **THEN** the button approves the two, and the third card stays open

### Requirement: A thread gets at most one workflow, also from parallel calls

When `propose_epic_plan` runs twice at once in one thread and the user confirms both cards, pi-gui SHALL save exactly one workflow for that thread, and the other call SHALL reply that the thread already runs one. This SHALL hold when the tool runs in a pi runtime process apart from Electron's main process.

#### Scenario: Two parallel plan calls are confirmed

- **WHEN** both cards are confirmed at once
- **THEN** one result says approved, the other says the thread already runs a workflow, and one workflow exists

### Requirement: A thread in a task worktree runs its project's epic

When `propose_epic_plan` runs in a worktree of a project, pi-gui SHALL read the backlog of the project's primary checkout. The workflow's project SHALL be that checkout: each lead SHALL start in a new worktree of the project, next to its other worktrees, from the newest base commit on `origin`. The calling thread SHALL be the workflow thread.

#### Scenario: The primary checkout's backlog differs

- **WHEN** a worktree thread proposes a plan
- **THEN** the card shows the primary checkout's subtasks, the caller is the workflow thread and leads start next to its worktree

### Requirement: The board groups subtasks into steps by dependency order

The board SHALL group subtasks into numbered steps: Step 1 waits on nothing, any other subtask sits one step after the latest step it waits on. Rows SHALL go in ordinal order.

#### Scenario: A subtask with several blockers

- **WHEN** its blockers are in different steps
- **THEN** it sits one step after the latest of them

### Requirement: A stored graph that is wrong still draws

A stored graph with an unknown blocker or a cycle SHALL be grouped without an error, and such a subtask SHALL NOT read as queued.

#### Scenario: Two subtasks wait on each other

- **WHEN** the board draws them
- **THEN** it shows without an error

### Requirement: A step header shows its progress

Each step header SHALL be a button with `aria-expanded`, the milestone name (else "Step <N>"), "<K> of <M> done", a progress bar of those numbers, and "after <IDs>" for blockers shared by 2 or more waiting rows. The hint SHALL stay visible in a narrow board.

#### Scenario: Two waiting rows share a blocker

- **WHEN** the step shows
- **THEN** the header reads "after <ID>"

### Requirement: Step markers and lines show completion

A step SHALL be complete when each of its subtasks is settled. Its marker SHALL show the step number, or a check when complete, and a complete step SHALL start collapsed. A line SHALL join each step marker to the next, marked complete with its step.

#### Scenario: A step is complete

- **WHEN** the board opens
- **THEN** the step is collapsed with a check marker, and "done" counts only merged subtasks

### Requirement: Step toggles belong to one workflow

Opening or closing a step SHALL change only that workflow's board.

#### Scenario: Two workflows of the same epic

- **WHEN** the user collapses a step in one
- **THEN** the other's step is unchanged

### Requirement: The board summarises progress and calls out what needs the user

The board SHALL show a summary: "<merged> of <total> done" with a progress bar, "<n> needs you", "<n> running", "<n> failed" and "<n> skipped" when n is not zero, and "<r> of <concurrency> slots in use" (r counts running subtasks). A skipped subtask SHALL count as neither merged nor failed.

#### Scenario: Nothing needs the user

- **WHEN** one subtask runs and none needs the user or failed
- **THEN** the summary has no "needs you" or "failed" part

### Requirement: A banner calls out failed and blocked leads

The board SHALL show a banner entry "<ID> failed - <title>" per failed subtask and "<ID> needs you - <title>" per needs-you subtask, and none for a skipped one. Clicking an entry SHALL open that subtask's lead thread.

#### Scenario: A lead needs the user

- **WHEN** the user clicks its entry
- **THEN** its thread is selected

### Requirement: Hover or focus shows a subtask's related rows

While the pointer is over a row or a row has keyboard focus, the board SHALL mark that row, the subtasks it waits on and the ones that wait on it, directly or transitively, and dim every other shown row. With no row hovered or focused, no row SHALL be marked or dimmed. When the pointer leaves and a row has focus, that row's relations SHALL show.

#### Scenario: A row is hovered

- **WHEN** the pointer is over it
- **THEN** unrelated rows are dimmed and related ones are not

#### Scenario: The pointer leaves while a row has focus

- **WHEN** it moves off the rows
- **THEN** the focused row's relations show

#### Scenario: The row's step collapses

- **WHEN** the highlighted row is hidden by a collapse
- **THEN** no row is dimmed, also after the step opens again

### Requirement: The workflow thread is told when a subtask ends without a merge

When the runner saves a subtask as failed, or as merged because its lead ended with outcome completed, it SHALL send the workflow thread one message: the subtask, how it ended, why, and the subtasks waiting on it. For a failed one it says they stay blocked, names `update_epic_plan`, and says to ask the user with `ask_user` first or, when the thread decides its plan changes, to decide with `lead_decisions.design`. Messages SHALL go once, also across restarts, one at a time, none waiting for a run to end.

#### Scenario: A failed subtask wakes the workflow thread once

- **WHEN** a subtask fails because its lead closed its task, could not start or was cut off by a restart
- **THEN** the workflow thread gets one message with the reason, which says to ask the user, or to decide when the thread decides its plan changes

### Requirement: A workflow message says where it came from

Each message of the runner SHALL be sent as from the epic workflow of the parent task. One about a subtask SHALL name it, and its lead thread when there is one. The first message to a lead SHALL name the workflow thread as the thread behind it, and no subtask.

#### Scenario: A message about a subtask with no lead

- **WHEN** the workflow thread gets it
- **THEN** it names the subtask and no thread

### Requirement: The runner does not wait for a lead's first run

The runner SHALL put each message to a lead or the workflow thread on that thread's queue as a thread message, also when it is idle, and wait only until it is queued, never for a run; an idle thread starts it.

#### Scenario: A message to an idle thread

- **WHEN** the runner delivers it
- **THEN** it is queued and the runner goes on

#### Scenario: Queueing fails

- **WHEN** the queue cannot take the message
- **THEN** the delivery fails with that error

### Requirement: A lead is saved after its first message is queued

The lead SHALL be saved on the subtask only after its first message is queued. If that fails, the subtask SHALL be saved failed with its lead and the workflow thread told.

#### Scenario: The first message is still waiting

- **WHEN** it is not yet queued
- **THEN** the subtask is running with no saved lead

### Requirement: A start cut off by a restart fails

A subtask cut off by a restart before its lead was saved SHALL fail as a cut-off start, with no second lead.

#### Scenario: The app stopped while starting a lead

- **WHEN** the runner runs after the restart
- **THEN** the subtask is failed with "The app stopped while starting this lead" and the workflow thread gets one message

### Requirement: The workflow thread changes its plan as Design and plan approval lets it

pi-gui SHALL offer the tool `update_epic_plan`. It SHALL change the calling thread's workflow: count failed subtasks as done (`satisfied`), drop waiting ones (`drop`), replace the edges of subtasks not started (`edges`), add and skip subtasks and rename steps. Its description SHALL say when to ask the user first, with `ask_user`, and when to pass `lead_decisions.design`.

#### Scenario: A thread without a workflow calls it

- **WHEN** the call is made
- **THEN** it is refused

### Requirement: The user approves a plan change unless the thread decides

Unless the thread decides its plan changes, the user SHALL confirm one card, "Change the <ID> workflow?", before anything changes.

#### Scenario: The user decides

- **WHEN** a valid change is proposed
- **THEN** the card shows, and the change is saved only after the confirm

### Requirement: The plan change card lists the change

The card SHALL list what counts as done, is dropped, added and skipped, the dependencies of the subtasks not started, the subtasks done already and the milestone names to be saved.

#### Scenario: A subtask is added and one dropped

- **WHEN** the card shows
- **THEN** it names both and what the added one waits on

### Requirement: A plan change that cannot be saved changes nothing

A refused change, a declined one, or one where a subtask's status changed after the tool read the plan and before the save SHALL change nothing. A refusal SHALL name the subtask, where there is one, and the problem, and show no card.

#### Scenario: The change is refused

- **WHEN** it is not allowed
- **THEN** no card shows

#### Scenario: A subtask starts while the card is open

- **WHEN** the user then confirms
- **THEN** the reply says nothing was changed

### Requirement: A plan change keeps merged and running subtasks

Merged and running subtasks SHALL keep their state.

#### Scenario: A change is saved

- **WHEN** other subtasks change
- **THEN** merged and running ones are as before

### Requirement: Only a failed subtask counts as done

`satisfied` SHALL take failed subtasks only. Each becomes merged, keeps its lead and loses its error.

#### Scenario: A waiting subtask is named

- **WHEN** `satisfied` names it
- **THEN** the call is refused

### Requirement: Only a waiting subtask is dropped

`drop` SHALL take waiting subtasks only. Each leaves the workflow, and subtasks that waited on it stop waiting on it.

#### Scenario: A running subtask is named

- **WHEN** `drop` names it
- **THEN** the call is refused

### Requirement: Edges change only for subtasks not started

`edges` SHALL be the full new list of dependencies of the subtasks not started. An edge for a started subtask, or edges that form a cycle, SHALL be refused.

#### Scenario: Edges are replaced

- **WHEN** a valid list is saved
- **THEN** each subtask not started waits on exactly what the list says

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

### Requirement: A workflow lead follows the workflow's rules

pi-gui SHALL start each lead with the app-owned flag `pi-gui-workflow-lead` set to the workflow thread's session id while the `pi-gui-lifecycle` built-in is enabled, keeping the project's other flags. With it, the lifecycle plugin SHALL give the lead a "workflow lead" section and, in Task state, the workflow thread's id. A lead without it SHALL get neither.

#### Scenario: A workflow lead and another lead

- **WHEN** both start a run
- **THEN** only the workflow lead's prompt has the section and its Task state the workflow thread's id

### Requirement: The workflow lead section says where decisions go

The section SHALL say: decisions go to `ask_user`; all cards, the merge card included, are answered in the workflow thread; answers to `ask_user` count as the user's; blocked merges, the merge queue and ejects go to the workflow, with `send_message_to_thread`. It SHALL NOT speak of a standing merge approval.

#### Scenario: A lead reads the section

- **WHEN** its run starts
- **THEN** it learns these points

### Requirement: A workflow lead's answer says who answered

The result of a workflow lead's `ask_user` SHALL say that the workflow thread answered and that this counts as the user's answer. Another lead's result SHALL say that the user answered. In both, the card SHALL be marked as an `ask_user` card (`askUser`).

#### Scenario: A workflow lead's question is answered

- **WHEN** the answer arrives
- **THEN** the result names the workflow thread and says it counts as the user's

### Requirement: Only pi-gui makes a thread a workflow lead

pi-gui SHALL treat a thread as a workflow lead, for its cards, its notifications and its flag, exactly when a workflow names it as a subtask's lead, from before its first run.

#### Scenario: A lead before its first message is queued

- **WHEN** it opens a confirm card
- **THEN** the board names the lead, the card goes to the workflow thread, no thread shows it and it raises no notification

### Requirement: Only pi-gui sets the workflow lead flag

Only pi-gui SHALL set the flag `pi-gui-workflow-lead`, and only while the `pi-gui-lifecycle` built-in is enabled. A thread started with it in its requested flags, and a fork of a lead, SHALL NOT get it.

#### Scenario: A thread asks for the flag or is a fork

- **WHEN** no workflow names the thread
- **THEN** it does not get the flag

#### Scenario: The lifecycle is off

- **WHEN** a named lead opens with the built-in off
- **THEN** it does not get the flag

### Requirement: The workflow thread adds subtasks of the parent like any plan change

`update_epic_plan` SHALL take `add`, a list of subtask IDs, each a subtask of the workflow's parent task in the backlog and not yet in the workflow. An added one SHALL get its title and ordinal from the backlog, be merged when its backlog status is the final status and waiting otherwise, and count as not started for `edges`.

#### Scenario: A subtask filed later is added

- **WHEN** the change is approved
- **THEN** the board shows it with its dependencies

#### Scenario: The task is no subtask or is already there

- **WHEN** `add` names it
- **THEN** the call is refused

### Requirement: An added subtask starts like any other

The runner SHALL start an added subtask like any other subtask.

#### Scenario: Its dependencies are merged

- **WHEN** the runner runs
- **THEN** it gets a lead

### Requirement: The instructions say how a new subtask joins

The tool's description and the workflow agent's instructions SHALL say that a subtask filed under the parent joins the running workflow only when the user agrees and the thread adds it with `update_epic_plan`.

#### Scenario: A workflow thread reads them

- **WHEN** a run starts
- **THEN** it learns how a new subtask joins

### Requirement: The plan names each step as a milestone

`propose_epic_plan` SHALL take `milestones`: one name per step, in step order. The tool's description SHALL say to name each milestone by its outcome, not by a step number or task IDs. The plan card SHALL list each name with its subtask IDs. Approved names SHALL be stored and survive a restart.

#### Scenario: Names are approved

- **WHEN** the user confirms the plan and restarts the app
- **THEN** each step header on the board shows its name instead of "Step <N>", and the markers still show numbers

### Requirement: Milestone names that do not fit are refused

pi-gui SHALL refuse, with no card and nothing stored, a plan whose names are missing, empty, or not one per step. The refusal SHALL list each step's subtask IDs.

#### Scenario: Too few, too many or blank names

- **WHEN** the names do not fit the steps
- **THEN** the reply lists the steps and says no plan was stored

### Requirement: Plan changes keep milestone names on the right subtasks

`update_epic_plan` SHALL take `milestones`, the full new list, checked against the steps after the change. A call with only `milestones` SHALL rename. Without new names, stored names SHALL be kept only if every step keeps the same subtasks; otherwise the change SHALL be refused with no card, saying to give milestones again and listing the new steps. Saving SHALL check the names again.

#### Scenario: The steps stay as they are

- **WHEN** a subtask counts as done
- **THEN** the names are kept

#### Scenario: A subtask moves or leaves a step

- **WHEN** no new names are given
- **THEN** the change is refused

### Requirement: A step without a name shows its number

A step with no milestone name SHALL be called "Step <N>".

#### Scenario: An old workflow has no names

- **WHEN** the board shows it
- **THEN** its steps read "Step 1", "Step 2"

### Requirement: Merged rows fold inside an open step

An open step with both merged rows and rows that are not merged SHALL fold its merged rows behind one button at the top of its rows. The button SHALL read "<K> done", carry `aria-expanded`, and start folded. Clicking it SHALL show or hide the merged rows in their ordinal places. Rows that are not merged SHALL stay shown. Other steps SHALL show no fold button. A row that folds away SHALL leave no highlight.

#### Scenario: A subtask of an open step merges

- **WHEN** another row of the step is not merged
- **THEN** the merged row folds behind "1 done"

#### Scenario: A step is all merged

- **WHEN** the user opens it
- **THEN** it shows its rows with no fold button

### Requirement: Workflow messages show as rows from the epic workflow

A lead's brief SHALL show in the lead thread as a thread-message row from the epic workflow, with the workflow thread behind it. A lead's question and a subtask-ended notice SHALL show in the workflow thread as a row from the epic workflow and the subtask, with the subtask's lead thread behind it when the subtask has a lead. None of them SHALL show as a user bubble or in the queued message list.

Why: the user never wrote these messages, and must not see or edit them as their own.

#### Scenario: Workflow messages show as rows from the epic workflow

- **WHEN** in the desktop app the workflow of TASK-1 starts TASK-1.2's lead, the user opens that lead thread, and then TASK-1.2's lead ends with outcome closed and the runner runs
- **THEN** the lead's transcript has exactly one `thread-message-row` element, its `message-project-origin` element reads "From epic workflow TASK-1", its `thread-message-preview` element starts with "Work on backlog task TASK-1.2", and no `.timeline-item__bubble` element contains "Work on backlog task"
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is the workflow thread
- **AND** the workflow thread's transcript then has a `thread-message-row` element whose `message-project-origin` element reads "From epic workflow TASK-1, subtask TASK-1.2" and whose `thread-message-preview` element contains "ended without a merge", no `.timeline-item__bubble` element contains "ended without a merge", and the view has no `queued-composer-message` row
- **AND** after the user expands that row and clicks its `thread-message-open` button, the selected thread is TASK-1.2's lead thread

### Requirement: A lead started by a thread message leads its task

When a thread in a task worktree has no role yet, carries the app flag `pi-gui-workflow-lead` or `pi-gui-started-by`, and starts a run on a `pi-gui.thread-message` message, the lifecycle SHALL assign its role from it as from a typed first message. A thread that is not a child and whose message has no role header SHALL become the task lead. Without either flag, a thread message SHALL give no role.

#### Scenario: A flagged thread gets its brief

- **WHEN** a thread with one of the flags starts on a thread message
- **THEN** it is the task lead at stage discuss

#### Scenario: A thread without either flag

- **WHEN** it starts on a thread message
- **THEN** it gets no role and no task state

### Requirement: The board lives in a Workflow tab of the side panel

A workflow thread's main pane SHALL show no board. The side panel SHALL show the full board in a "Workflow" tab: second, right after the Intent tab, not closable, only in workflow threads, not in the "Add tab" chooser. Board summary items SHALL stay on one line.

#### Scenario: A workflow thread and another thread

- **WHEN** the user opens each one's side panel
- **THEN** only the workflow thread has the tab, and its transcript fills the main pane

### Requirement: The side panel remembers the selected tab

Selecting a workflow thread SHALL NOT open the panel. With no saved layout the first open SHALL select the Workflow tab; otherwise the saved selection SHALL win. In a thread that is no workflow thread a saved Workflow tab SHALL be dropped and another tab selected.

#### Scenario: The user chose another tab

- **WHEN** the panel is opened again
- **THEN** that tab is selected

### Requirement: A workflow thread's sidebar row shows the epic's progress

A workflow thread's sidebar row SHALL show the subtitle "<merged> of <total> merged", then " - <n> needs you", " - <n> failed", " - <n> running" and " - <n> skipped" for each n above zero, counted like the board summary. It SHALL update live, also while another thread is selected. No other row SHALL show it.

#### Scenario: Subtasks in several states

- **WHEN** two of seven are merged, and one needs the user, one failed and one runs
- **THEN** it reads "2 of 7 merged - 1 needs you - 1 failed - 1 running"

### Requirement: A long subtitle is cut with an ellipsis

The subtitle SHALL end in an ellipsis instead of wrapping, and give its full text as tooltip and accessible description.

#### Scenario: The sidebar is narrow

- **WHEN** the text does not fit
- **THEN** it is one line, and hovering shows all of it

### Requirement: An approved plan's tool result says so

The result of `propose_epic_plan` SHALL carry `details.workflowApproved` set to `true` only when the user approved the plan and pi-gui stored the workflow. Every other result SHALL carry no `workflowApproved`.

#### Scenario: A stored plan

- **WHEN** the user approves and the workflow is stored
- **THEN** the result has `details.workflowApproved` true

#### Scenario: No stored plan

- **WHEN** the plan is declined, invalid, or another call stored a workflow first
- **THEN** the result has no `workflowApproved`

### Requirement: The read-only rule lives in one shared function

`readOnlyEntryOf` in `apps/desktop/contracts/task-threads.ts` SHALL say whether a thread is read-only and which thread the user chats with instead. It SHALL return the workflow thread (kind "workflow") when the thread's top thread leads a node of a workflow, whatever its status. Else it SHALL return the task lead (kind "lead") for a task thread other than its lead. Else it SHALL return undefined. The composer SHALL take its task and workflow read-only decisions from it.

#### Scenario: Each kind of thread gets its read-only entry

- **WHEN** `readOnlyEntryOf` gets a state with a workflow thread W in a primary workspace; a workflow node with status "merged" whose lead L lives in a workspace with `kind: "worktree"` and `usesOpenSpec: true`; in L's workspace an implementer I (link from L with `role: "implementer"`), a helper H (link from L with no `role`) and a helper HH of I (link from I with no `role`); a task lead T in a second workspace with `kind: "worktree"` and `usesOpenSpec: true`, in no workflow, with an implementer TI (link from T with `role: "implementer"`); and a plain thread P in the primary workspace with a child PC (link from P with no `role`)
- **THEN** for L, I, H and HH it returns `{ kind: "workflow", thread: W }`
- **AND** for TI it returns `{ kind: "lead", thread: T }`
- **AND** for W, T, P and PC it returns undefined

### Requirement: Workflow subtasks are read-only

When a workflow subtask lead, or one of its workers or helpers, is selected, the app SHALL show the read-only box instead of the message box. The box SHALL show the workflow notice, the disabled model chip, the context meter and a "Chat with Workflow" button that selects the workflow thread. It SHALL have no "Chat with Lead" button and no control that could send or unlock. This overrides Chat with Lead from `task-thread-pills` for these threads.

#### Scenario: A subtask lead and its worker are read-only, and Chat with Workflow returns

- **WHEN** in the desktop app the workflow of TASK-1 runs and TASK-1.2 has its lead, the lead starts a child thread with the prompt "Role: implementer | Effort: low | Task: Second", the user expands the workflow in the sidebar and clicks the lead's row, then clicks "Chat with Workflow", then clicks the lead's row again, then clicks the "Implementer" tab, then clicks "Chat with Workflow"
- **THEN** while the lead is shown, and again while the implementer is shown, `[data-testid="composer-read-only"]` holds exactly one `.composer__read-only-notice` element, whose whole text is "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.", and it holds at least one `.model-selector__badge` with every `.model-selector__badge` disabled, a `.context-meter` element and a button named "Chat with Workflow"
- **AND** in those two states the "Task threads" tablist holds the tabs "Lead" and "Implementer", the page has no button named "Chat with Lead", no `[data-testid="composer"]` and no `[data-testid="send"]`, the `footer.composer` element has no `textarea`, no `input` and no element with a `contenteditable` attribute whose value is not "false", and the page has no button named "Attach files", "Send message" or "Stop run"
- **AND** in those two states every enabled `button` inside `[data-testid="composer-read-only"]` is either the "Chat with Workflow" button or a `.context-meter__ring`
- **AND** after each of the two clicks on "Chat with Workflow", `window.piApp.getState().selectedSessionId` is the workflow thread's session id, `[data-testid="composer-read-only"]` is gone, and `[data-testid="composer"]` is visible and editable

### Requirement: Finished leads of every outcome are archived with their workers

When the runner finds a subtask merged or failed and its lead's task state at done, with any outcome, it SHALL archive the lead's workers and then the lead, as the sidebar's Archive does, without a card, and save that it did. It SHALL archive the lead only while it is idle and never stop it. A failed archive SHALL be tried again on a later run. Each lead is archived at most once. A failed subtask whose lead never reached done SHALL NOT be archived.

#### Scenario: A lead archive that fails or finds the lead busy is tried again later

- **WHEN** the runner runs twice over a workflow with TASK-1.2 and TASK-1.3 merged, each lead at done with no outcome and with one worker, through the real workspace owner over a fake store whose guarded idle archive fails once with "write failed" for TASK-1.2's lead, and whose TASK-1.3 lead starts a run while TASK-1.3's worker is being archived in the first run
- **THEN** after the first run TASK-1.2's lead is not archived and its subtask is not marked; after the second run it is archived and marked
- **AND** TASK-1.3's lead was never stopped, is not archived and is not marked, and its worker is archived

### Requirement: An archived closed subtask stays actionable

The archive SHALL NOT change a subtask's status. A closed subtask SHALL stay "Failed" on the board, its "ended without a merge" message SHALL still reach the workflow thread, and `update_epic_plan` SHALL still accept it in `satisfied`. The workflow lead instructions SHALL say that pi-gui archives the lead and its workers when the task ends, whatever the outcome.

#### Scenario: Finished leads of any outcome are archived with their workers

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges, the leads of TASK-1.2 and TASK-1.4 each start a worker thread, the lead task states become: TASK-1.2 done with no outcome, TASK-1.3 done with outcome completed, TASK-1.4 done with outcome closed, every lead is idle, and the runner runs twice
- **THEN** the archived threads are exactly the three leads and the two workers, the workflow thread is still the selected thread, and the worktree folders of the three leads are removed
- **AND** the workflow thread's transcript holds a message that starts with "Subtask TASK-1.4 (" and contains "ended without a merge: its lead closed it.", and the board rows read TASK-1.2 "Done", TASK-1.3 "Done" and TASK-1.4 "Failed"

#### Scenario: The workflow lead instructions say every ending archives

- **WHEN** the lifecycle prompt `plugins/lifecycle/prompts/workflow-lead.md` is read
- **THEN** it contains "pi-gui archives this thread and its workers when the task ends, whatever the outcome." and does not contain "ends merged or completed"

### Requirement: A lifecycle thread confirms an understanding before the plan card

Where the task lifecycle is active, the lifecycle plugin SHALL block `propose_epic_plan` while the task state has no `understanding`. The reason SHALL say to confirm one first with `set_stage` and `stage: "discuss"`. A blocked call shows no card and stores nothing. Outside the lifecycle, or with an `understanding`, the call SHALL NOT be blocked.

#### Scenario: No understanding yet

- **WHEN** a lead in a task worktree calls the tool
- **THEN** it is blocked with that reason

#### Scenario: The understanding is confirmed

- **WHEN** the task state holds it
- **THEN** the call is not blocked

#### Scenario: Outside the lifecycle

- **WHEN** the call comes from a checkout that is no task worktree
- **THEN** it is not blocked

### Requirement: Only a workflow thread that is no subtask lead decides its plan changes

A thread SHALL decide its plan changes only when its `design` value is "lead", pinned or by project default, and it is not a workflow subtask lead, also when that lead runs a workflow of its own. For every other thread the card SHALL show and `lead_decisions` SHALL be ignored. `propose_epic_plan` SHALL always show its card.

#### Scenario: A subtask lead runs its own workflow

- **WHEN** it changes that plan with "lead" set
- **THEN** the user confirms on a card and no decision entry is posted

### Requirement: A change with no card is checked again at the save

A change saved with no card SHALL be checked against this rule again in the step that saves it.

#### Scenario: The setting changes to "Ask me" before the save

- **WHEN** the thread no longer decides
- **THEN** nothing is changed, the reply says the user must approve on a card, and the same call again shows it

### Requirement: A saved plan decision always reaches the thread

The decision entry SHALL be saved in one write with the plan it belongs to, and stay saved until the thread's session file has it. Until then pi-gui SHALL try again on each pass of the runner, also after a restart of the app or of the thread's runtime. The thread SHALL get each entry once.

#### Scenario: Posting fails after the save

- **WHEN** later passes run
- **THEN** the entry is posted until it is in the session file, once

#### Scenario: The thread is in a run

- **WHEN** the entry is added then
- **THEN** it counts as saved only after it is in the transcript

### Requirement: A plan change the workflow lead decides shows no card and posts a decision entry

A thread that decides its plan changes SHALL pass `lead_decisions.design` with why, cost and impact to `update_epic_plan`. No card SHALL show. After the change is saved, and only then, one `pi-gui.decision` entry of type `design`, decided by the workflow lead, SHALL say what changed, with the why, cost and impact. The reply SHALL say the thread changed the plan, not that the user approved.

#### Scenario: A change is decided and saved

- **WHEN** the call is complete and valid
- **THEN** no card shows and the transcript has one decision entry

#### Scenario: A change is refused or out of date

- **WHEN** it cannot be saved
- **THEN** no entry is posted, and a stale one says to decide again

### Requirement: A decision needs why, cost and impact

A missing or empty field of `lead_decisions.design` SHALL be refused with nothing changed, and the reply SHALL name the missing fields.

#### Scenario: The cost is blank

- **WHEN** the call is made
- **THEN** it is refused and names "cost"

### Requirement: The workflow agent's instructions say who decides plan changes

When the thread decides its plan changes, the workflow agent's instructions SHALL say so and name `lead_decisions.design`. Otherwise they SHALL say that a new task joins the running workflow only when the user agrees.

#### Scenario: The workflow agent is told who decides plan changes

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once for a thread that decides its plan changes and once for a thread that does not
- **THEN** the first contain "It joins the running workflow only when you add it with update_epic_plan." and "Changes to this workflow's plan are yours to decide.", name `lead_decisions.design`, and do not contain "only when the user agrees"
- **AND** the second contain "It joins the running workflow only when the user agrees and you add it with update_epic_plan." and do not contain "Changes to this workflow's plan are yours to decide."

### Requirement: The workflow thread skips a subtask as a plan change

`update_epic_plan` SHALL take `skip`, a list of subtask IDs to leave out of this run. Only a waiting or failed subtask SHALL be skipped, and not one that is also in `satisfied` or `drop`. A skip SHALL follow the approval rules of every other plan change, and the tool's description SHALL name it.

#### Scenario: A waiting or failed subtask is skipped

- **WHEN** the change is approved
- **THEN** it is skipped, and the subtasks that wait on it can start

#### Scenario: A skip is not allowed

- **WHEN** it names a running, merged or unknown subtask, or one also in `satisfied` or `drop`
- **THEN** it is refused with the subtask and the reason

### Requirement: A skipped subtask keeps its lead and its backlog task

A skipped subtask SHALL stay in the workflow, keep its lead and its dependencies, and lose its error. pi-gui SHALL NOT change its backlog task or its lead thread.

#### Scenario: The lead's task changes after the skip

- **WHEN** the runner runs again, also after a restart
- **THEN** the subtask stays skipped, its lead is not archived and no message is sent about it

### Requirement: The phone shows a skipped subtask as waiting

The phone's board SHALL show a skipped subtask as a waiting row with the text "Skipped", counted as neither merged nor failed.

#### Scenario: The phone opens a board with a skipped subtask

- **WHEN** the board is shown
- **THEN** that row is of kind `waiting` and reads "Skipped"

### Requirement: The workflow thread is told that it can skip a subtask

The message about a failed subtask and the workflow agent's instructions SHALL name `skip` as an option next to counting the subtask as done. When the user decides plan changes, both SHALL say to ask with `ask_user` first.

#### Scenario: A failed subtask's message

- **WHEN** the thread gets it
- **THEN** it names both options, and `ask_user` only when the user decides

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

### Requirement: A subtask lead asks the workflow thread before it merges

A subtask lead at monitor with a ready pull request SHALL offer the same merge card as any other task lead. The card SHALL go to the workflow thread like every other card of a lead. The "Merge" setting of the workflow thread SHALL say who decides: the user on "Ask me", the workflow lead on "Lead decides". Before a Merge answer the task SHALL NOT join the merge queue.

#### Scenario: A subtask lead's merge card goes through the workflow thread, and the answer comes back

- **WHEN** in the desktop app the lead of TASK-1.2 is idle at monitor with a ready PR #21, and "Merge" is "Ask me" for the workflow thread
- **THEN** the workflow lead gets the card as a message, and the workflow thread shows the workflow lead's own card about "PR #21 is ready. Merge it?"; until the user answers, TASK-1.2 has no merge approval and is not in the merge queue
- **AND** after the user picks the option whose answer is "Merge, keep open", TASK-1.2's task state records the merge approval `{ pr: 21, archive: false }` and TASK-1.2 is in the merge queue
- **AND** in a second run with "Merge" on "Lead decides", the user gets no card, the workflow thread shows one decision entry decided by the workflow lead, TASK-1.2's task state records `{ pr: 21, archive: false, by: "agent" }`, and TASK-1.2 is in the merge queue

#### Scenario: The workflow thread's instructions treat a merge card like any other card

- **WHEN** the workflow agent's instructions are built with every decision type on "Ask me", and again with "Merge" on "Lead decides"
- **THEN** both contain "A lead's merge card follows the Merge setting, like any other card." and "A merge approval puts the pull request in the merge queue, which merges it once every required check passed on a commit that holds the latest base."
- **AND** both contain "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words."
- **AND** neither contains "You never approve a merge" or "merges a lead's pull request by itself"

### Requirement: A merge approval says when an agent gave it

A Merge answer that an agent decided SHALL be recorded as an agent's approval, on a live card and on a card shown again after a restart. An answer SHALL count as the user's only when the user picked it on the agent's card about it, or closed that card with no pick and the agent then passes it on as the user's. An answer that is not one of the card's options SHALL approve nothing, and SHALL reach the lead as a message that starts its turn.

#### Scenario: The merge card records an agent's answer, and other text reaches the lead

- **WHEN** the lifecycle plugin runs a lead at monitor with a ready PR #21, and the merge card is answered "Merge, keep open" by an agent; in fresh worktrees the same answer comes from the user, the same answer by an agent comes as the restored answer of a card shown again, and the card is answered "Wait for TASK-1.3 first."
- **THEN** the first and third record `{ pr: 21, archive: false, by: "agent" }`, emit one join each and send one `merge-queued` message each that contains "The workflow lead approved merging PR #21"
- **AND** the second records `{ pr: 21, archive: false }`, and its message contains "The user approved merging PR #21"
- **AND** the fourth records no approval and emits no join, and the lead gets one displayed message that starts a turn and contains "Wait for TASK-1.3 first." and "the merge is not approved"

#### Scenario: An answer counts as the user's only after the user answered or closed a card about it

- **WHEN** "Merge" is "Lead decides" for a workflow thread, and its agent answers three merge cards of its leads with "Merge, keep open" and `decided_by` "user": the first with no card put to the user, the second after the user closed the agent's card about it with no pick, and the third is answered by the user's pick on the agent's card
- **THEN** the first lead's card gets the answer with `byAgent: true`, and the second and the third get it with no `byAgent`
- **AND** the message that tells the agent about the closed card contains "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words."

### Requirement: The workflow thread is told when no subtask is left to run

pi-gui SHALL send the workflow thread one message when no subtask of its workflow is running or waiting. It SHALL give the counts of merged and skipped subtasks, say that this says nothing about the epic's goal, and tell the thread to check the goal and acceptance criteria of the epic's backlog task against what was merged: when met, to finish as its instructions say; when not, to tell the user what is missing and which subtasks would close the gap, and leave the thread open.

#### Scenario: The last subtask merges

- **WHEN** none is running or waiting
- **THEN** one message from the epic workflow gives the counts

### Requirement: The message names subtasks that ended without a merge

When subtasks ended without a merge, the message SHALL give their count and IDs and tell the thread to find out whether their work is still wanted, to ask the user about one the user put off and did not drop, and to skip one only when its work is not wanted.

#### Scenario: One subtask failed

- **WHEN** the others are settled
- **THEN** the message names it

### Requirement: The message waits for a quiet thread

The message SHALL wait until the workflow thread is not running. With subtasks ended without a merge, it SHALL also wait one pass of the workflow owner.

#### Scenario: The thread is running

- **WHEN** the last subtask ends
- **THEN** the message is sent only after the run

### Requirement: The message is sent once for a plan

The message SHALL be sent once for the plan as it is, also across a restart. A plan change that brings a subtask back SHALL make the next such moment count again.

#### Scenario: Nothing changes

- **WHEN** the runner runs again, or after a skip or a restart
- **THEN** no second message is sent

#### Scenario: A subtask runs again

- **WHEN** it later ends
- **THEN** a new message is sent

### Requirement: Some workflows get no such message

An archived workflow thread, a thread whose own task is at stage done, and a workflow with no subtask SHALL get no message. An archived thread's workflow SHALL NOT be marked as told; an ended thread's SHALL.

#### Scenario: The thread is archived or done

- **WHEN** no subtask is left
- **THEN** no message is sent

### Requirement: The workflow agent's instructions say how to finish the epic

The "workflow agent" section SHALL have a part "Finishing the epic". It SHALL say that pi-gui tells the thread when no subtask is running or waiting any more and cannot tell whether the goal is met; that the epic is over when its goal is met and no subtask is left to run, or when the user says to close it; that the thread then brings the backlog up to date and calls `set_stage` with stage "done", a reason, a summary and the outcome "completed" or "closed"; that each waiting subtask is skipped and each running one ended first; that for a subtask that ended without a merge the thread finds out whether its work is still wanted, asks the user when they put it off and did not drop it, and skips it only when it is not wanted; that the thread never tells the user that the epic is done without that call; that it leaves the thread open and says what is missing when the goal is not met; and what to do when the task lifecycle is not active in the thread's folder.

#### Scenario: The workflow agent is told how to finish the epic

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1 with every type at "ask"
- **THEN** they hold the heading "## Finishing the epic" and, each as a whole line, the bullets that start "- pi-gui tells you when no subtask is running or waiting any more: each one is merged, skipped, or ended without a merge.", "- The epic is over when its goal is met and no subtask is left to run, or when the user says to close it.", "- A subtask that is not finished stops the call from being true. First skip each waiting subtask with update_epic_plan, and have each running lead end its task. For a subtask that ended without a merge, find out whether its work is still wanted: ask the user when they put it off and did not drop it, and skip it only when it is not wanted.", "- Never tell the user that the epic is done, closed or finished without that set_stage call.", "- When the goal is not met, do not end the thread." and "- When set_stage says that the task lifecycle is not active in this folder, this thread has no stage to end."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told how to finish the epic"`

#### Scenario: A thread that runs an epic workflow ends from discuss on the Done card

- **WHEN** a lead whose host says that its thread runs an epic workflow, in a task worktree whose task state is stage discuss with the name "Faster app", with a `gh` that reports no pull request for the branch, calls `set_stage` with stage "done", the outcome "completed", the reason "Every subtask is merged and the goal is met." and the summary "The epic is finished.", and the user approves the card
- **THEN** one card is shown, titled "End Faster app as completed?", with the options "Done and archive" and "Done, keep open"
- **AND** the task state is stage done with that outcome, reason and summary, the thread is named "[Done] Faster app", and the plugin signals once that the task is done
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-close.test.ts "a thread that runs an epic workflow ends from discuss on the Done card"`

### Requirement: A running subtask's row shows its lead's progress

A running subtask's text SHALL be its lead's short progress form with the stage, with the full progress line as tooltip, ending in an ellipsis instead of wrapping. Without progress, for example in discuss, it SHALL be "Running".

#### Scenario: A lead in build

- **WHEN** the lead has progress
- **THEN** the row shows the short form and the tooltip the full line

### Requirement: A looping lead is marked on its row

While the lead's loop signal is on, its running or needs-you row SHALL show a warning-colored mark whose tooltip is the loop text.

#### Scenario: A looping lead opens a card

- **WHEN** its row reads "Needs you"
- **THEN** the mark is still shown
