## MODIFIED Requirements

### Requirement: The snapshot lists projects and threads with the MVP fields

The projection SHALL come from `buildThreadSidebarModel(state)`. Each `recencyOrder` thread SHALL become a `ThreadSummary` (id `<workspaceId>:<sessionId>`, folder, title, stage, backlog task, status, `needs_you`). Projects SHALL be the folders that own a thread, then the others, while their JSON fits 16384 bytes, in sidebar order, with `offers_worktree`, `offers_process` and `icon`. Nothing else SHALL be projected, except the task fields.

#### Scenario: The projection lists projects and threads with the MVP fields

- **WHEN** the projection is built from a state with primary workspaces P1, P2 and P3 in the sidebar order P2, P1, P3, a worktree of P1 with one thread, P3 whose only thread is archived, and threads titled "[Review] TASK-360.5: Remote API", "Plain" and "[Done] TASK-9: Old", one running thread, one failed thread, one archived thread, one thread with an open select card, one thread whose child thread (by `childThreadLinks`) has an open card, a Done thread with an open card, and a workflow whose lead thread has an open approval card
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

### Requirement: The phone starts a thread through the desktop's New thread path

Main SHALL check each `start_thread` in `request-validation.ts` and answer each whose id has 1 to 128 characters with one `command_result`. A valid start SHALL build its input with `newThreadStartInput`, register the thread, and answer `ok` true with its id as `thread` before setup runs. A refused start, an invalid shape and a start main cannot register SHALL answer `ok` false with the error and start nothing. A later setup failure SHALL show in the thread.

#### Scenario: A valid phone start builds the New thread input and answers with the thread id

- **WHEN** the phone start handler, with a fake host that records each start and returns the session ref `P1:s9`, gets a state where P1 is a git repository that uses OpenSpec with the lifecycle on, whose effective runtime has the enabled default model "anthropic" / "claude-x" and the default thinking level "high", and whose remembered flags are `{ "some-flag": true }`
- **AND** it gets `start_thread` for P1 with environment `worktree`, kind `freeform` and text "Build it", then for P1 with environment `local`, kind `spec` and text "Hi"
- **THEN** each gets one `command_result` with its id, `ok` true and `thread` "P1:s9"
- **AND** the fake records, in order, `{ rootWorkspaceId: "P1", environment: "worktree", prompt: "Build it", attachments: [], provider: "anthropic", modelId: "claude-x", thinkingLevel: "high", extensionFlags: { "some-flag": true }, freeform: true }` and the same for "Hi" with environment `local` and no `freeform`
- **AND** each recorded input equals what `newThreadStartInput` returns for the same project, environment, prompt and choice
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a valid phone start builds the new thread input and answers with the thread id"`

#### Scenario: A refused phone start answers with the desktop's error and starts nothing

- **WHEN** the phone start handler gets a state with P1 (git, OpenSpec, lifecycle on), P2 (git, no OpenSpec) and P3 (not git)
- **AND** it gets `start_thread` for the unknown project "nope", for P1 with the texts "" and `"  "`, "/compact" and "!ls", for P3 with environment `worktree`, for P1 with environment `local` and kind `freeform`, for P2 with environment `worktree` and kind `freeform`, for P1 with environment `worktree` and kind `plan`, with the environment "cloud", with a number as text, with no project, and one with an id of 129 characters
- **THEN** each one except the last gets one `command_result` with its id, `ok` false, a non-empty `error` and no `thread`, and the errors are "Unknown project", "The message is empty" (twice), "Commands cannot be sent from the phone" (twice), "This project is not a git repository, so it has no worktree", "Freeform is offered only for a worktree thread of an OpenSpec project with the lifecycle on" (twice), and "kind must be spec or freeform" for the named cases
- **AND** the one with the 129-character id gets no answer, and the fake records no start
- **WHEN** a valid start for P1 reaches a host whose start rejects with the error "Unknown workspace: P1"
- **THEN** it gets `ok` false with the error "Unknown workspace: P1" and no `thread`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a refused phone start answers with the desktop's error and starts nothing"`

### Requirement: The phone reads and sets decision settings through the desktop's paths

The desktop SHALL answer `thread_decisions_request` for a thread with a Decisions control, and `project_decisions_request`, with one row per decision type, in the order of the `lead-decisions` capability, the same rows for every phone version: label, value and, for a thread, whether it is pinned. `set_decision` and `set_decision_default` SHALL call the store functions of the Decisions control and the Settings page. A command with a bad type, value, thread or project SHALL be refused.

#### Scenario: The phone reads and sets decision settings through the desktop's paths

- **WHEN** a phone view host has a project P with defaults `question` "lead" and a task lead thread T with `done` pinned to "lead", and the phone asks for T's decisions and P's decisions, sends `set_decision` for T with `design` "lead" and then with `done` `default`, sends `set_decision_default` for P with `merge` "lead", and sends `set_decision` with the type "wizard", `set_decision_default` with the value `default`, and `set_decision` for a worker thread
- **THEN** T's answer has the nine rows in order, with no `task_kind` row, with `question` "lead" not pinned and `done` "lead" pinned; P's answer has `question` "lead" and every other row at its default, none pinned
- **AND** the first two commands each call the store's thread decision function once, with (T, `design`, "lead") and (T, `done`, `default`), and the third calls the store's default function once with (P, `merge`, "lead"); each answers `command_result` ok
- **AND** the last three each answer `command_result` not ok with an error and call no store function
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "the phone reads and sets decision settings through the desktop's paths"`

### Requirement: No phone gets a Sub-thread cards row, and every phone gets the raising thread's label

The desktop SHALL send no `subthread_card` row in `thread_decisions` and `project_decisions`, to a phone of any version, and SHALL refuse `set_decision` and `set_decision_default` for `subthread_card`. The row of `question` SHALL carry the label "Other questions". A `pi-gui.decision` entry saved under `subthread_card` SHALL still go to a phone whose session version is 15 or more, unchanged; for an older phone the desktop SHALL leave it out and send every other entry as before. Every phone SHALL get the raising thread's label as `from` on a sub-thread card and on its question record.

#### Scenario: No phone gets a Sub-thread cards row, and every phone gets the raising thread's label

- **WHEN** a phone view host has a project P and a task lead thread T in a worktree of P, with every type at its default; T's reviewer R (link role `reviewer`) has an open `select` card r1 "Allow a forced git command?"; T's transcript holds a `pi-gui.decision` entry for `subtask_question`, one for `subthread_card` with the label "Sub-thread cards" decided by the lead, and a question record of r1 with the label "Reviewer"; and a phone at version 15 asks for T's decisions and P's decisions, sends `set_decision` for T with `subthread_card` "lead", and opens T
- **THEN** T's answer and P's answer each have nine rows, the first row is `question` "Other questions" "ask", and no row is `subthread_card`
- **AND** the command calls no store function and answers `command_result` not ok
- **AND** T's transcript for the phone has two entries of kind `decision`, with the types `subtask_question` and `subthread_card`, the second with the label "Sub-thread cards" and `decided_by` `lead`, and a question entry for r1 whose `from` is "Reviewer"; and T's cards are one card r1 whose `thread` is R and whose `from` is "Reviewer"
- **WHEN** the same is done for a phone at version 14
- **THEN** the rows and the command result are the same; T's transcript for the phone has exactly one entry of kind `decision`, of type `subtask_question`, and every other entry the same as at version 15; and the card r1 and its question entry still carry `from` "Reviewer"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "no phone gets a sub-thread cards row, and every phone gets the raising thread's label"`

