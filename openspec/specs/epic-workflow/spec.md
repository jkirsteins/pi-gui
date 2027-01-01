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

pi-gui SHALL start a lead for a subtask only when the subtask has no lead, every subtask it waits on is merged or skipped, and the workflow thread is not archived. A dependency that was already done in the backlog when it entered the plan SHALL count as merged.

#### Scenario: Every dependency is settled

- **WHEN** every subtask that a waiting subtask depends on is merged or skipped
- **THEN** the waiting subtask can start

#### Scenario: A dependency is running or failed

- **WHEN** a waiting subtask depends on a subtask that is running or failed
- **THEN** the waiting subtask does not start

#### Scenario: The workflow thread is archived

- **WHEN** the workflow thread is archived
- **THEN** no further subtask starts

### Requirement: Running subtasks stay within the concurrency

At most the plan's concurrency of subtasks SHALL run at once. Free places SHALL go to the subtasks that can start, in ordinal order.

#### Scenario: More subtasks can start than there are free places

- **WHEN** more subtasks can start than the concurrency leaves room for
- **THEN** the ones with the lowest ordinals start, and the others wait

### Requirement: A subtask's result comes from its lead's task

A started subtask with no saved result SHALL be merged when its lead's task is done, with or without a merged pull request, and failed when that task was closed. Until then it SHALL be running. A subtask whose lead cannot start SHALL be failed.

#### Scenario: The lead's task is completed without a merge

- **WHEN** the lead's task of a running subtask ends with the outcome completed
- **THEN** the subtask is merged

#### Scenario: The lead's task is closed

- **WHEN** the lead's task of a running subtask ends with the outcome closed
- **THEN** the subtask is failed

### Requirement: A saved subtask result is final, except a failed one

pi-gui SHALL save each result. A saved merged or skipped result SHALL never change. The lead's task SHALL change a saved failed result only to merged, when that task is later done and not closed.

#### Scenario: A failed subtask's lead finishes after all

- **WHEN** a subtask is saved as failed and its lead's task then ends without being closed
- **THEN** the subtask is merged

#### Scenario: A failed subtask's lead is open again

- **WHEN** a subtask is saved as failed and its lead's task is then open again or its state is gone
- **THEN** the subtask stays failed

#### Scenario: The lead's task changes after the merge

- **WHEN** a subtask is saved as merged or skipped and its lead's task state then changes or is gone
- **THEN** the saved result stays

### Requirement: Each started subtask runs as a normal task lead

The runner SHALL start each subtask not done in the backlog when it entered the plan as a parentless thread in a new project worktree, from the newest commit of the base branch on `origin` (the lifecycle base), so the lifecycle makes it the lead. Its first message SHALL name its backlog ID. A subtask SHALL never get a second lead, also across restarts. The runner SHALL run at app start, after a plan approval and every 60 seconds. In the sidebar each lead SHALL nest under its workflow thread.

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

"Waiting on <IDs>" SHALL name only direct unsettled blockers that the step header does not name and that no other unsettled blocker of the row waits on, an unknown one by its ID, and read "Waiting" when none remain. A subtask not started whose dependencies failed SHALL read "Blocked: <IDs> ended without a merge". No subtask SHALL read as blocked by or waiting on a skipped one.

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

Each step header SHALL be a button with `aria-expanded`, the milestone name (else "Step <N>"), "<K> of <M> done", a progress bar of those numbers, and "after <IDs>" for blockers shared by 2 or more waiting rows. In a narrow board the hint SHALL stay visible inside the header, and the whole header SHALL end above the step's first row.

#### Scenario: Two waiting rows share a blocker

- **WHEN** the step shows
- **THEN** the header reads "after <ID>"

### Requirement: Step markers and lines show completion

A step SHALL be complete when each of its subtasks is settled. Its marker SHALL show the step number, or a check when complete, and a complete step SHALL start collapsed. An open step SHALL collapse when it becomes complete. A line SHALL join each step marker to the next, marked complete with its step.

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

When the runner saves a subtask as failed, or as merged because its lead ended with outcome completed, it SHALL send the workflow thread one message: the subtask, how it ended, why, and the subtasks waiting on it. For a failed one it says they stay blocked, names `update_epic_plan`, and says to ask with `ask_user` first or, when the thread decides its plan changes, to decide with `lead_decisions.design`. Messages SHALL go once, also across restarts, one at a time, none waiting for a run to end.

#### Scenario: A failed subtask wakes the workflow thread once

- **WHEN** a subtask fails because its lead closed its task, could not start or was cut off by a restart
- **THEN** the workflow thread gets one message with the reason, which says to ask the user, or to decide when the thread decides its plan changes
- **AND** the message is sent as from the epic workflow of the parent task, names the subtask, and names its lead thread as the thread behind it only when there is one
- **AND** the first message to a lead is sent as from the same epic workflow, names the workflow thread as the thread behind it, and names no subtask

### Requirement: The runner does not wait for a lead's first run

The runner SHALL put each message to a lead or the workflow thread on that thread's queue as a steer thread message, also when it is idle, and wait only until it is queued, never for a run; an idle thread starts it.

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

Unless the thread decides its plan changes, the user SHALL confirm one card, "Change the <ID> workflow?", before anything changes. The reply SHALL say that the user approved the change, or did not approve it.

#### Scenario: The user approves

- **WHEN** the user confirms the card of a valid change
- **THEN** the change is saved and the reply says the user approved it

#### Scenario: The user declines

- **WHEN** the user declines the card
- **THEN** the reply says the user did not approve

### Requirement: The plan change card lists the change

The card SHALL list what counts as done, is dropped, added and skipped, the dependencies of the subtasks not started, the subtasks done already and the milestone names to be saved.

#### Scenario: A subtask is added and one dropped

- **WHEN** the card shows
- **THEN** it names both and what the added one waits on

### Requirement: A plan change that cannot be saved changes nothing

A refused change, a declined one, or one where the workflow's subtasks or a status changed after the tool read the plan and before the save SHALL change nothing. A refusal SHALL name the subtask, where there is one, and the problem, and show no card.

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
- **THEN** merged and running ones keep their status and their lead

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

#### Scenario: A subtask is added without edges

- **WHEN** a change has `add` and no `edges`
- **THEN** the added subtask waits on nothing, and every other subtask keeps its dependencies

### Requirement: A lead's question goes to the workflow thread

A subtask lead's `ask_user` question SHALL go to the workflow thread's agent as one message with the question, subtask, context, options and question id, which says who decides, and the user SHALL see no copy of it. The answer the workflow thread gives, or that of the option the user picks on its card, SHALL become the result of the lead's `ask_user`.

#### Scenario: The workflow thread decides

- **WHEN** it answers the question with `decided_by` "workflow"
- **THEN** the lead's tool result is that answer

#### Scenario: The user decides

- **WHEN** the user picks on the workflow thread's card
- **THEN** the lead's tool result is the answer of that option

### Requirement: An answered lead question is recorded in both threads

A self-made answer SHALL show in the workflow thread as a decision entry, with subtask, question, answer, reason, cost and impact, and an answer of the user as a `workflow-answer`. The tool call an entry names SHALL NOT show too. The lead's thread SHALL get a note of who decided.

#### Scenario: A question is answered

- **WHEN** both threads are read
- **THEN** each shows who decided, and the workflow thread shows no tool row for the answer

### Requirement: The workflow agent answers only its own leads' questions

pi-gui SHALL offer threads the tool `answer_subtask_question` (question id, answer, who decided, reason, and a cost and an impact for a self-made answer). It SHALL answer only an open choice or confirmation that goes to the caller's agent: a lead card of the caller's workflow, or a sub-thread card whose entry point is the caller. It SHALL refuse every other card and answer nothing. Each such card SHALL be sent once.

#### Scenario: A card of another workflow or of no workflow

- **WHEN** the agent answers it
- **THEN** it is refused and stays open

### Requirement: A lead thread asks the user nothing

A workflow lead's thread SHALL show no question card and SHALL have the waiting mark only while its own run waits for an MCP server. Opening or leaving it SHALL NOT close its cards. Other threads SHALL keep their own cards, mark and notifications.

#### Scenario: The user opens a lead with open cards

- **WHEN** the user opens and leaves it
- **THEN** it shows none, and the cards stay open

#### Scenario: A thread outside a workflow has cards

- **WHEN** they are open
- **THEN** it shows them, is marked waiting and is the notification target

### Requirement: The workflow thread waits for the user for its leads

The workflow thread's row SHALL have the waiting mark while it has a card of its own for the user or a lead has a text prompt.

#### Scenario: A lead has a text prompt

- **WHEN** it is open
- **THEN** the workflow thread is marked waiting and the lead is not

### Requirement: Notifications for a lead's cards name the workflow thread

A lead's choice or confirmation SHALL send no notification. The card the workflow lead wrote about it, and a lead's text prompt, SHALL each send one that names and opens the workflow thread.

#### Scenario: A confirmation and a text prompt open

- **WHEN** the workflow lead puts the confirmation to the user
- **THEN** one notification is for that card and one for the prompt, and none opens the lead

### Requirement: A workflow lead follows the workflow's rules

pi-gui SHALL start each lead with the app-owned flag `pi-gui-workflow-lead` set to the workflow thread's session id while the `pi-gui-lifecycle` built-in is enabled, keeping the project's other flags. With it, the lifecycle plugin SHALL give the lead a "workflow lead" section and, in Task state, the workflow thread's id. A lead without it SHALL get neither.

#### Scenario: A workflow lead and another lead

- **WHEN** both start a run
- **THEN** only the workflow lead's prompt has the section and its Task state the workflow thread's id

### Requirement: The workflow lead section says where decisions go

The section SHALL say: decisions go to `ask_user`; all cards, the merge card included, are answered in the workflow thread; answers to `ask_user` count as the user's; blocked merges, the merge queue and ejects go to the workflow, with `send_message_to_thread`. It SHALL NOT speak of a standing merge approval.

#### Scenario: A lead reads the section

- **WHEN** the section is built
- **THEN** it says these points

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

### Requirement: The plan change tool says it can add a later subtask

The description of `update_epic_plan` SHALL say that it adds subtasks filed under the parent after the plan was approved.

#### Scenario: A subtask is filed after the approval

- **WHEN** an agent reads the tool's description
- **THEN** the description says the tool can add that subtask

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

A lead's brief SHALL show in the lead thread as a thread-message row from the epic workflow, with the workflow thread behind it. A lead's question and a subtask-ended notice SHALL show in the workflow thread as a row from the epic workflow and the subtask, with the subtask's lead thread behind it when there is one. None of them SHALL show as a user bubble or in the queued message list, because the user never wrote them.

#### Scenario: A lead's brief

- **WHEN** the user opens the lead and then the row's thread
- **THEN** the row reads "From epic workflow <ID>" and opens the workflow thread

#### Scenario: A question or an end notice

- **WHEN** the user opens it from the workflow thread
- **THEN** the row names the subtask and opens its lead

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

### Requirement: A read-only thread names the thread the user chats with

Every thread of a workflow subtask SHALL be read-only and name the workflow thread, whatever the subtask's status. In a task outside a workflow, every thread except the task lead SHALL be read-only and name the task lead. No other thread SHALL be read-only by this rule.

#### Scenario: A thread of a workflow subtask

- **WHEN** the user opens a subtask lead, or a worker or helper at any depth under it, also after the subtask ended
- **THEN** the thread is read-only and names the workflow thread

#### Scenario: A worker of a task outside a workflow

- **WHEN** the user opens a worker or helper of a task that is in no workflow
- **THEN** the thread is read-only and names the task lead

#### Scenario: A thread that leads, or is in no task

- **WHEN** the user opens a workflow thread, a task lead outside a workflow, or a thread or child thread that is in no task
- **THEN** the thread is not read-only by this rule

### Requirement: Workflow subtasks are read-only

A selected read-only thread of a workflow SHALL show, in place of the message box, the notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.", the disabled model chip, the context meter and a "Chat with Workflow" button that selects the workflow thread. Only that button and the context meter SHALL be enabled. It SHALL have no "Chat with Lead" or "Stop run" button and no control that could send or unlock.

#### Scenario: The user opens a worker of a subtask

- **WHEN** it is selected
- **THEN** the box has those parts, and the task thread tabs still show

#### Scenario: The user clicks "Chat with Workflow"

- **WHEN** it is clicked
- **THEN** the workflow thread opens with an editable message box

### Requirement: Finished leads of every outcome are archived with their workers

When the runner finds a subtask merged or failed and its lead's task at done, with any outcome, it SHALL archive the lead's workers and then the lead, as the sidebar's Archive does, without a card, and save that it did. A failed subtask whose lead never reached done SHALL NOT be archived.

#### Scenario: A lead's task ends

- **WHEN** it ends merged, completed or closed
- **THEN** the lead and its workers are archived and the selected thread stays selected

### Requirement: A lead is archived only while idle

The runner SHALL archive a lead only while it is idle, and never stop it. A failed archive SHALL be tried again on a later run. Each lead SHALL be archived at most once.

#### Scenario: The lead starts a run during the archive

- **WHEN** its workers are being archived
- **THEN** the lead is not stopped or archived, and is not marked archived

#### Scenario: An archive fails

- **WHEN** the runner runs again
- **THEN** it tries again

### Requirement: An archived closed subtask stays actionable

The archive SHALL NOT change a subtask's status. A closed subtask SHALL stay "Failed" on the board, its "ended without a merge" message SHALL still reach the workflow thread, and `update_epic_plan` SHALL still accept it in `satisfied`.

#### Scenario: A closed subtask's lead is archived

- **WHEN** the board and the workflow thread are read
- **THEN** the row reads "Failed" and the message has arrived

### Requirement: A lead is told that every ending archives it

The workflow lead instructions SHALL say that pi-gui archives the lead and its workers when the task ends, whatever the outcome.

#### Scenario: A lead reads its instructions

- **WHEN** its run starts
- **THEN** they say so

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

The decision entry SHALL be saved in one write with the plan it belongs to, and stay saved until the thread's session file has it. Until then pi-gui SHALL try again on each pass of the runner, also after a restart of the app or of the thread's runtime. The thread SHALL get each entry once. The window SHALL NOT get the saved entries.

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

#### Scenario: A change is refused

- **WHEN** the change is not allowed
- **THEN** the reply says why, and no entry is posted

#### Scenario: A change is out of date

- **WHEN** a subtask's status changed after the tool read the plan and before the save
- **THEN** no entry is posted, and the reply says that nothing was changed and to decide again

### Requirement: A decision needs why, cost and impact

A missing or empty field of `lead_decisions.design` SHALL be refused with nothing changed, and the reply SHALL name `lead_decisions.design` and the missing fields.

#### Scenario: The cost is blank

- **WHEN** the call is made
- **THEN** it is refused, and the reply names `lead_decisions.design` and "cost"

### Requirement: The workflow agent's instructions say who decides plan changes

When the thread decides its plan changes, the workflow agent's instructions SHALL say that they are its to decide and name `lead_decisions.design`, and that a new task joins the running workflow when the thread adds it with `update_epic_plan`. Otherwise they SHALL say that it joins only when the user agrees and the thread adds it.

#### Scenario: The thread decides

- **WHEN** the instructions are built
- **THEN** they do not ask for the user's agreement

#### Scenario: The user decides

- **WHEN** the instructions are built
- **THEN** they do not say plan changes are the thread's to decide

### Requirement: The workflow thread skips a subtask as a plan change

`update_epic_plan` SHALL take `skip`, a list of subtask IDs to leave out of this run. Only a waiting or failed subtask SHALL be skipped, and not one that is also in `satisfied` or `drop`. A skip SHALL follow the approval rules of every other plan change, and the tool's description SHALL name it.

#### Scenario: A waiting or failed subtask is skipped

- **WHEN** the change is approved
- **THEN** it is skipped, every other subtask is unchanged, and the subtasks that wait on it keep that dependency and can start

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

A card of a lead, a worker or a helper shown again after a launch SHALL be sent to its entry point's agent only once every open card is shown again, and only when the entry point shows no card of its own about it. `answer_subtask_question` SHALL answer it by the question id of that message, under the same rules as any other card.

#### Scenario: The entry point had its own card about it

- **WHEN** both are shown again
- **THEN** its agent gets no message

#### Scenario: The entry point had none

- **WHEN** all cards are back
- **THEN** its agent gets the card once

### Requirement: The agent's own card keeps its link after a launch

A card the agent wrote for the user, shown again, SHALL keep its question, its options, the possibility to reply in text, its decision type, the card it is about and the answer of each option. It SHALL NOT be closed as stale, and its pick SHALL go on with no message to the agent.

#### Scenario: The user picks on a restored card

- **WHEN** the user picks an option on the agent's card after a launch, while the card it is about is open
- **THEN** the card it is about gets that option's answer
- **AND** the agent's card closes, its question record shows the picked label, and the pick queues no message and starts no run in the agent's thread

### Requirement: Every choice and confirmation of a lead goes to the workflow lead

pi-gui SHALL send every open choice and confirmation of a subtask lead to the workflow lead, as one message, once, and SHALL NOT show it to the user. A text prompt SHALL go to no agent. The message SHALL say whether the lead asks with `ask_user` or shows a card, and that it waits.

#### Scenario: A lead opens several cards

- **WHEN** they include a text prompt
- **THEN** each choice and confirmation is sent once and the prompt is not

### Requirement: The workflow thread's settings decide who answers a lead's card

The setting of the card's type in the workflow thread SHALL say who decides, and the message SHALL say it. A card's type is the one the `lead-decisions` capability gives every card: its `decisionType`, else `question`. The other rules of answering and of putting a card to the user are those of `sub-thread-cards`.

#### Scenario: The type is "Lead decides"

- **WHEN** the message arrives
- **THEN** it says the agent decides

#### Scenario: The type is "Ask me"

- **WHEN** the message arrives
- **THEN** it says the user decides and to put the card to them without copying it

#### Scenario: The setting changes

- **WHEN** a type changes to "Ask me" and a lead opens a card of it
- **THEN** the card is the user's

### Requirement: The board counts the user's lead cards

The board SHALL count as waiting for the user a lead's card that the user decides, and a text prompt.

#### Scenario: The card is sent to the workflow lead

- **WHEN** its type is "Ask me"
- **THEN** the board still counts it

### Requirement: A lead's cards reach the user through the workflow lead

A lead's choice or confirmation SHALL reach the user only as a card the workflow thread's agent wrote about it, labelled with the subtask's ID and title. Several MAY be open at once; the workflow thread SHALL show them one at a time. The user's answers there SHALL reach the leads' cards.

#### Scenario: Two leads have cards

- **WHEN** the agent puts both to the user
- **THEN** they show one after the other, and each pick reaches its lead

### Requirement: A lead's text prompt shows in the workflow thread

A lead's text prompt SHALL show in the workflow thread as it is, after the thread's own cards, labelled with the subtask, and the answer SHALL reach the lead.

#### Scenario: A lead asks for text

- **WHEN** the user submits it in the workflow thread
- **THEN** the lead gets the text

### Requirement: Each thread records its own card

The lead SHALL keep the record of its own card, with its tabs; the workflow thread SHALL hold the record of the card its agent wrote.

#### Scenario: A card with tabs is answered

- **WHEN** the lead thread is opened
- **THEN** its record has the tabs and no subtask label

### Requirement: A workflow thread's system prompt says how the agent stands between the user and the leads

pi-gui SHALL add a "workflow agent" section to the system prompt of every run of a thread that runs a workflow, and of no other thread. It SHALL name the epic and say that the agent stands between the user and the leads: every choice and confirmation of a lead, a worker or a helper comes to it as a message, the user sees none of them, and a lead's card never goes to the user as it is.

#### Scenario: A workflow thread and another thread start a run

- **WHEN** their system prompts are built
- **THEN** only the workflow thread's has the section, after its own prompt

### Requirement: The workflow agent is told which cards it decides

The section SHALL name the decision types the agent decides now, which it answers with `answer_subtask_question` with a reason, a cost and an impact, and the types the user decides, which it always puts to the user and never answers itself, also when sure: it recommends the answer on its card. It SHALL say that a card with no type of its own has the type "Other questions".

#### Scenario: Every type is "Ask me"

- **WHEN** the section is built
- **THEN** it says the agent decides no card, and offers no `ask_reason` and no deciding by itself

#### Scenario: Some types are "Lead decides"

- **WHEN** the section is built
- **THEN** it lists both groups

#### Scenario: Every type is "Lead decides"

- **WHEN** the section is built
- **THEN** it says so and lists no type for the user

### Requirement: The workflow agent is told how to decide a card

For types it decides, the section SHALL say to pick the narrower option that can be undone when in doubt, and to say so in the cost and the impact, and to use `put_subtask_question_to_user` with `ask_reason` only when the answer is the user's own to give.

#### Scenario: A type is "Lead decides"

- **WHEN** the section is built
- **THEN** it says these

### Requirement: The workflow agent is told how to put a card to the user

The section SHALL say to use `put_subtask_question_to_user`, in its own words and not as a copy, checked against the epic, with what each option gives and costs, one recommended option first with its label ending in "(recommended)", and the answer each option sends. When the work asked about is not needed for the epic's goal, the card SHALL recommend that answer.

#### Scenario: The section is built

- **WHEN** the section is built
- **THEN** it says how the card is written, and what to recommend when the work is not needed

### Requirement: The workflow agent is told how to talk with the user

The section SHALL say that the card stays open and pi-gui passes the pick on, that a reply in text is answered first and then passed on, and that a question is never put in reply text. For its own questions about the epic or its plan it SHALL use `ask_user`, which takes its own decision with no card when "Other questions" is "Lead decides".

#### Scenario: "Other questions" is "Lead decides"

- **WHEN** the section is built
- **THEN** it says that `ask_user` takes the agent's own decision and shows no card

### Requirement: The workflow agent is told to keep the scope small

The section SHALL say: the smallest change that solves the subtask's problem, the subtask's acceptance criteria as a proposal, and one small mergeable pull request per subtask.

#### Scenario: The section is built

- **WHEN** the section is built
- **THEN** it says these three points

### Requirement: A subtask lead asks the workflow thread before it merges

A subtask lead at monitor with a ready pull request SHALL offer the same merge card as any other task lead, and it SHALL go to the workflow thread like every card of a lead. The "Merge" setting of the workflow thread SHALL say who decides. Before a Merge answer the task SHALL NOT join the merge queue.

#### Scenario: "Merge" is "Ask me"

- **WHEN** the user picks a Merge answer on the workflow thread's card
- **THEN** the approval is recorded and the task joins the queue

#### Scenario: "Merge" is "Lead decides"

- **WHEN** the workflow lead approves
- **THEN** the user gets no card, a decision entry shows and the task joins with an agent's approval

### Requirement: The workflow agent treats a merge card like any other card

The workflow agent's instructions SHALL say that a lead's merge card follows the Merge setting like any other card, and that a merge approval puts the pull request in the merge queue, which merges it once every required check passed on a commit that holds the latest base. They SHALL NOT say that the agent never approves a merge or that the thread merges a lead's pull request by itself.

#### Scenario: The instructions are built

- **WHEN** "Merge" is either setting
- **THEN** they say this

### Requirement: The user's words are given as the card takes them

The instructions, and the message about a card the user closed without a pick, SHALL say: when the user's reply means one of the answers the card takes, give that answer exactly as the card writes it, otherwise give their words.

#### Scenario: The user types "go ahead" for a merge card

- **WHEN** it means a Merge answer
- **THEN** the agent is told to give that answer as written

### Requirement: A merge approval says when an agent gave it

A Merge answer that an agent decided SHALL be recorded as an agent's approval, on a live card and on a card shown again after a restart. The lead's message SHALL say who approved, the workflow lead or the user.

#### Scenario: An agent approves

- **WHEN** the card gets its Merge answer from an agent
- **THEN** the approval is marked as by an agent and the task joins the queue

### Requirement: An answer is the user's only when the user gave it

An answer SHALL count as the user's only when the user picked it on the agent's card about it, or closed that card with no pick and the agent then passes it on as the user's.

#### Scenario: The agent claims the user's answer without a card

- **WHEN** it decides a "Lead decides" merge card with `decided_by` "user" and put no card to the user
- **THEN** the approval is an agent's

### Requirement: Other text on the merge card approves nothing

An answer that is not one of the card's options SHALL approve nothing, and SHALL reach the lead as a message that says the merge is not approved and starts its turn.

#### Scenario: The answer asks to wait

- **WHEN** the answer is free text that asks the lead to wait
- **THEN** the task does not join the queue and the lead reads those words

### Requirement: The workflow thread is told when no subtask is left to run

pi-gui SHALL send the workflow thread one message when no subtask of its workflow is running or waiting. It SHALL give the counts of merged and skipped subtasks, say that this says nothing about the epic's goal, and tell the thread to check the goal and acceptance criteria of the epic's backlog task against what was merged: when met, to finish as its instructions say; when not, to tell the user what is missing and which subtasks would close the gap, and leave the thread open.

#### Scenario: The last subtask merges

- **WHEN** none is running or waiting
- **THEN** one message from the epic workflow gives the counts

### Requirement: The message names subtasks that ended without a merge

When subtasks ended without a merge, the message SHALL give their count and IDs, say that they are still open in the plan, and tell the thread to find out whether their work is still wanted, to ask the user about one the user put off and did not drop, and to skip one with `update_epic_plan` only when its work is not wanted.

#### Scenario: One subtask failed

- **WHEN** the others are settled
- **THEN** the message names it

### Requirement: The message waits for a quiet thread

The message SHALL wait until the workflow thread is not running. With subtasks ended without a merge, it SHALL also wait one pass of the workflow owner.

#### Scenario: The thread is running

- **WHEN** the last subtask ends
- **THEN** the message is sent only after the run

### Requirement: The message is sent once for a plan

The message SHALL be sent once for the plan as it is, also across a restart, and the window SHALL NOT get the saved mark of it. A plan change that brings a subtask back SHALL make the next such moment count again.

#### Scenario: Nothing changes

- **WHEN** the runner runs again, or after a skip or a restart
- **THEN** no second message is sent

#### Scenario: A subtask runs again

- **WHEN** it later ends
- **THEN** a new message is sent

### Requirement: Some workflows get no such message

An archived workflow thread, a thread whose own task is at stage done, and a workflow with no subtask SHALL get no message. The workflow of an archived thread, and one with no subtask, SHALL NOT be marked as told. The workflow of a thread at done SHALL be marked as told when the thread is not archived, the workflow has subtasks and none is left to run.

#### Scenario: The thread is archived or done

- **WHEN** no subtask is left to run, and the workflow thread is archived or its own task is at stage done
- **THEN** no message is sent

### Requirement: The workflow agent's instructions say how to finish the epic

The "workflow agent" section SHALL have a part "Finishing the epic". It SHALL say that pi-gui tells the thread when no subtask is running or waiting, and cannot tell whether the goal is met; and that the epic is over when its goal is met and no subtask is left to run, or when the user says to close it.

#### Scenario: The agent reads the part

- **WHEN** the section is built
- **THEN** it says when the epic is over

### Requirement: The agent ends the epic with a stage call

The part SHALL say to bring the backlog up to date and call `set_stage` with stage "done", a reason, a summary and the outcome "completed" or "closed", and never to tell the user that the epic is done, closed or finished without that call. When the goal is not met, it SHALL leave the thread open and say what is missing.

#### Scenario: The goal is met

- **WHEN** the part is built
- **THEN** it says to end the thread with that call

#### Scenario: The goal is not met

- **WHEN** the part is built
- **THEN** it says to leave the thread open and to say what is missing

### Requirement: Unfinished subtasks are settled before the epic ends

The part SHALL say that an unfinished subtask makes the stage call untrue: first skip each waiting subtask with `update_epic_plan` and have each running lead end its task. For a subtask that ended without a merge, the agent SHALL find out whether its work is still wanted, ask the user when they put it off and did not drop it, and skip it only when it is not wanted.

#### Scenario: The user closes the epic early

- **WHEN** the part is built
- **THEN** it says to skip the waiting subtasks and end the running ones before the stage call

### Requirement: The agent is told what to do without a stage

The part SHALL say that when `set_stage` answers that the task lifecycle is not active in the folder, the thread has no stage to end.

#### Scenario: A thread outside the lifecycle

- **WHEN** the part is built
- **THEN** it says that such a thread has no stage to end

### Requirement: An epic's thread can end from discuss

A thread that runs an epic workflow SHALL be able to end from stage discuss: `set_stage` to done with an outcome shows one Done card, and the user's approval ends the task.

#### Scenario: The epic's goal is met

- **WHEN** the thread is at discuss and calls it
- **THEN** the card "End <name> as completed?" offers "Done and archive" and "Done, keep open", and the thread ends as done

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
