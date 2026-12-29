## ADDED Requirements

### Requirement: A card the workflow lead writes after a restart reaches the phone

When a subtask's card is raised while no window has opened the workflow thread since the desktop started, the card the workflow thread's agent writes about it, and that card's record, SHALL reach a phone that follows the workflow thread, without a new subscribe.

#### Scenario: The phone gets the workflow lead's card about a subtask card raised after a restart

- **WHEN** an epic workflow thread runs TASK-1, TASK-1.2's lead is done, a project extension opens the choice "Which store?" with the context "Pick where the data lives." and the options "Disk" and "Memory" when TASK-1.3's lead starts, and the scripted model of the workflow thread puts each card it must not decide to the user with `put_subtask_question_to_user`, as the question "About: <the card's heading>" with the context "The lead needs this from you." and one option "Pick <option>" for each option of a choice, or the options "Approve" (answer "Confirm") and "Send back" (answer "Decline") for a confirmation, and then replies "I put it to you."
- **AND** the desktop restarts with another thread selected, a Rust test phone in interactive mode pairs and subscribes with the workflow thread's id, and no window opens the workflow thread
- **AND** a workflow tick starts TASK-1.3's lead
- **THEN** within 60 seconds the phone has received a push whose `cards` hold the card "About: Which store?" and a push whose transcript holds a `question` entry with the text "About: Which store?", no outcome and one section, without a new subscribe
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the phone gets the workflow lead's card about a subtask card raised after a restart"`

## MODIFIED Requirements

### Requirement: The snapshot lists projects and threads with the MVP fields

The projection SHALL come from `buildThreadSidebarModel(state)`. Each `recencyOrder` thread SHALL become a `ThreadSummary` (id `<workspaceId>:<sessionId>`, folder, title, stage, backlog task, status, `needs_you`). Projects SHALL be the folders that own a thread, then the others, while their JSON fits 16384 bytes, in sidebar order, with `offers_worktree`, `offers_process` and `icon`. Nothing else SHALL be projected, except the task fields.

#### Scenario: The projection lists projects and threads with the MVP fields

- **WHEN** the projection is built from a state with primary workspaces P1, P2 and P3 in the sidebar order P2, P1, P3, a worktree of P1 with one thread, P3 whose only thread is archived, and threads titled "[Review] TASK-360.5: Remote API", "Plain" and "[Done] TASK-9: Old", one running thread, one failed thread, one archived thread, one thread with an open select card, one thread whose child thread (by `childThreadLinks`) has an open card, a Done thread with an open card, and a workflow whose lead thread has an open approval card, which goes to the workflow thread's agent, and an open text prompt, which shows in the workflow thread
- **AND** P1 is a git repository that uses OpenSpec, the lifecycle built-in is on in its runtime, and its `iconUrl` is `workspaceIconUrl("P1", "aaa-bbb")`; P2 is a git repository that does not use OpenSpec and has no icon; P3 is not a git repository
- **THEN** the projects are P2, P1 then P3, with their names, and P3 has no listed thread
- **AND** P1 has `offers_worktree` true, `offers_process` true and `icon` "aaa-bbb"; P2 has only `offers_worktree` true; P3 has neither offer and no icon, and no project has `offers_task_kind`
- **AND** the worktree's thread has P1's id as `project_id`
- **AND** the threads are in the sidebar's recency order, the archived thread is not listed, and "[Review] TASK-360.5: Remote API" has title "Remote API", stage "review" and backlog task "TASK-360.5", "Plain" has neither stage nor backlog task, and the statuses are "running", "failed" and "idle" as in the state
- **AND** for every listed thread `needs_you` equals `threadIndicator(row) === "waiting"` for that thread's row, nested or not, in `buildThreadSidebarModel(state)`
- **AND** `needs_you` is true for the thread with the card, for the parent of the child with the card and for the workflow thread, and false for the Done thread and for the lead thread
- **WHEN** the projection is built from a state with 400 primary workspaces, each named with 120 four-byte characters and holding one thread
- **THEN** the JSON of the projects is at most 16384 bytes, they are the first workspaces in sidebar order, all 400 threads are listed, and every message of the snapshot is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the projection lists projects and threads with the mvp fields"`

### Requirement: The phone gets the open thread's card and question records

For the open thread, main SHALL send the card the window draws (its first question card) as `cards` in the snapshot, and in a change when it changed, with an empty list once it closed. The transcript SHALL include the thread's question records as `question` entries: open ones with no outcome, closed ones with their outcome, and none for a record that has no outcome and is not open. Card and record content SHALL be read only through `phone-questions.ts`.

#### Scenario: The open thread's card and question records are projected as the window draws them

- **WHEN** the projection is built for each of these open threads: thread S with an open choice titled "Which database?" with the context "We need **one**." and the options "Postgres" and "SQLite", its record, an older record answered "Red", a record that closed without an answer, and a record with no outcome whose question is not open; thread C with an open confirmation "Set up a backlog?" with the message "This adds a folder." and its record; thread A with an open approval confirmation whose record has the tabs "Proposal" and "Design"; workflow thread W with an open choice of its own that names the subtask TASK-9 "Lead task", as its agent wrote it about a card of its lead L, and whose own transcript holds that card's record with the same subtask; the lead thread L with an open choice of its own; thread M with only an input prompt and an editor prompt open; and thread Q with two open choices
- **THEN** S has one card with S's id as thread, the heading "Which database?", the options "Postgres" and "SQLite" and the close action Dismiss; its entries hold the "Red" record with outcome "Red", the closed record with outcome "Not answered", the open record with no outcome and one section with an empty label whose text is "We need **one**.", and no entry for the record whose question is not open
- **AND** C's card has the options "Confirm" and the close action Cancel, and its record's one section reads "This adds a folder."
- **AND** A's record has the sections "Proposal" and "Design" and no section for the message
- **AND** W's card has W's id as thread and the subtask "TASK-9 Lead task", and W's open record carries the same subtask
- **AND** L and M have no card, L's own open record is left out, and M has no question entry
- **AND** Q has one card, for the older choice, and both of Q's records are open
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the open thread's card and question records are projected as the window draws them"`

#### Scenario: A phone reads an approval in full and answers it, and the needs-you mark follows

- **WHEN** phone access is connected to a local relay, a project extension's tool asks the confirmation "Approve design: Runtime process" with the tabs `designTabs` builds from `openspec/changes/archive/2026-12-09-pi-runtime-process` and logs what it returned, the scripted model in thread Alpha calls that tool when the user sends "start", and a Rust test phone in interactive mode pairs and subscribes with Alpha's id
- **THEN** the phone decrypts a push in which Alpha has `needs_you` true, `cards` holds one card with the heading "Approve design: Runtime process", the option "Confirm" and the close action Cancel, and the transcript holds a question entry with no outcome whose sections are the three tab labels
- **WHEN** the phone pages every section to its `total`
- **THEN** each section's pages joined equal its tab's markdown
- **WHEN** the phone sends `answer` for the card with option 0 and the text "ship it"
- **THEN** it decrypts a `command_result` with `ok` true, the tool's log holds exactly one entry, approved, and the model's next request holds the tool result followed by the user message "ship it"
- **AND** the phone decrypts a `state_change` with `cards` as an empty list, the question entry with the outcome "Confirm", and Alpha with `needs_you` false, and the window shows no question card
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-cards.spec.ts -g "a phone reads an approval in full and answers it, and the needs-you mark follows"`

### Requirement: The projection marks task members and lists a lead's pills

A task's workers and helpers SHALL carry `task_lead`. A task's lead SHALL carry `task_threads`. Both SHALL come from the shared task contract (`taskLeadOf` and `taskThreadsOf` in `apps/desktop/contracts/task-threads.ts`). Each pill's `status` and `needs_you` SHALL be its thread's own, without its children.

#### Scenario: Task members name their lead and the lead lists its pills

- **WHEN** the projection is built from a state with a worktree workspace W that uses OpenSpec, holding a lead thread L "Lead task" with child links to a designer D (role designer, with an open text prompt), an implementer I (role implementer, running), a reviewer R (role reviewer, archived) and a helper H1 "Check docs"; D has a child link to a helper H2 "Spike parser", created after H1; and a primary workspace without OpenSpec, holding a thread P with a child C (no role)
- **THEN** D, I, H1 and H2 have `task_lead` equal to L's id, and L, P and C have no `task_lead`
- **AND** L's `task_threads` ids and labels are, in order: L "Lead", D "Designer", I "Implementer", H1 "Check docs", H2 "Spike parser", and R has no pill
- **AND** the pill of D has `needs_you` true, the pill of I has status "running", and the pill of L has status "idle" and `needs_you` false
- **AND** L's own `needs_you` is true, from D's text prompt
- **AND** D, I, H1, H2, P and C have no `task_threads`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "task members name their lead and the lead lists its pills"`

### Requirement: The projection marks workflow subtask leads, lists a workflow's pills and flags rolled-up running

A thread SHALL carry `workflow_thread`, the workflow thread's key, exactly when `readOnlyEntryOf` returns kind "workflow" for it. A workflow thread SHALL carry `workflow_threads`: its own "Workflow" pill, then one pill per unarchived started subtask lead, pinned or not, in node order, labelled with the task id, with its row's marks. A summary SHALL carry `rolled_up_running` when its row's `runningSource` is "rolled-up".

#### Scenario: A workflow lists its subtask leads as pills and rows flag rolled-up running

- **WHEN** the projection is built from a state with a primary workspace holding a workflow thread F with a workflow record whose nodes are TASK-9.2 (ordinal 2, lead S2), TASK-9.1 (ordinal 1, lead S1), TASK-9.3 (no lead) and TASK-9.4 (lead S4, archived); a plain child thread C of F (no role); S1 and S2 in worktree workspaces that use OpenSpec; S1 idle with an implementer I1 (role implementer) that runs and a helper H1 (child link from S1, no role) that is idle; S2 idle with a designer D2 that has an open text prompt; and a thread R that runs itself
- **THEN** S1, S2, I1, D2 and H1 have `workflow_thread` equal to F's id, and F, C and R have none
- **AND** F's `workflow_threads` ids and labels are, in order: F "Workflow", S1 "TASK-9.1", S2 "TASK-9.2", and S4 has no pill
- **AND** the pill of S1 has status "idle" and `rolled_up_running` true, the pill of S2 has `needs_you` true, and the pill of F has `rolled_up_running` false and `needs_you` false
- **AND** `rolled_up_running` is true for S1, and false for R, I1, S2, D2 and C
- **AND** F has `needs_you` true and `rolled_up_running` false, because a waiting mark wins over a running one, as in the sidebar
- **AND** in the same state without D2's text prompt, F has `needs_you` false and `rolled_up_running` true
- **AND** in the same state with S2 pinned, S2 still has `workflow_thread` F, and F's `workflow_threads` ids are still F, S1, S2, with S2's pill `needs_you` true
- **AND** S1 still has `task_threads` with I1, and I1 has `task_lead` S1
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a workflow lists its subtask leads as pills and rows flag rolled-up running"`

### Requirement: No phone gets a Sub-thread cards row, and every phone gets the raising thread's label

The desktop SHALL send no `subthread_card` row in `thread_decisions` and `project_decisions`, to a phone of any version, and SHALL refuse `set_decision` and `set_decision_default` for `subthread_card`. The row of `question` SHALL carry the label "Other questions". A `pi-gui.decision` entry saved under `subthread_card` SHALL still go to a phone whose session version is 15 or more, unchanged; for an older phone the desktop SHALL leave it out and send every other entry as before. Every phone SHALL get the raising thread's label as `from` on a sub-thread card and on its question record.

#### Scenario: No phone gets a Sub-thread cards row, and every phone gets the raising thread's label

- **WHEN** a phone view host has a project P and a task lead thread T in a worktree of P, with every type at its default; T has a reviewer R (link role `reviewer`) and an open `select` card r1 "May the reviewer stage an ignored file?" of its own with the label "Reviewer", as its agent wrote it about a card of R; T's transcript holds a `pi-gui.decision` entry for `subtask_question`, one for `subthread_card` with the label "Sub-thread cards" decided by the lead, and a question record of r1 with the label "Reviewer"; and a phone at version 15 asks for T's decisions and P's decisions, sends `set_decision` for T with `subthread_card` "lead", and opens T
- **THEN** T's answer and P's answer each have nine rows, the first row is `question` "Other questions" "ask", and no row is `subthread_card`
- **AND** the command calls no store function and answers `command_result` not ok
- **AND** T's transcript for the phone has two entries of kind `decision`, with the types `subtask_question` and `subthread_card`, the second with the label "Sub-thread cards" and `decided_by` `lead`, and a question entry for r1 whose `from` is "Reviewer"; and T's cards are one card r1 whose `thread` is T and whose `from` is "Reviewer"
- **WHEN** the same is done for a phone at version 14
- **THEN** the rows and the command result are the same; T's transcript for the phone has exactly one entry of kind `decision`, of type `subtask_question`, and every other entry the same as at version 15; and the card r1 and its question entry still carry `from` "Reviewer"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "no phone gets a sub-thread cards row, and every phone gets the raising thread's label"`

## REMOVED Requirements

### Requirement: A mirrored question record reaches the phone with its card

**Reason**: No question record is copied into a workflow thread or an entry point any more.

**Migration**: See "A card the workflow lead writes after a restart reaches the phone".
