# desktop-remote-api Specification

## Purpose

What main sends to the paired phone and accepts from it: one phone view per connection that answers every `subscribe` with a snapshot and then numbered, batched changes, a projection of projects, threads and the open thread's transcript, a limit that keeps every message within the protocol's plaintext size, checked send, steer, queue and stop commands, and the "Sent from phone" mark kept in the thread's session file. The desktop types these messages only with the types generated from the protocol crate.

## Requirements

### Requirement: The phone gets a snapshot for every subscribe and numbered changes after it

Main SHALL serve one phone view per phone connection. Every `subscribe` SHALL get a `state_snapshot` built after it; subscribes that come while a push waits share one. Then main SHALL send `state_change` messages with only what changed. Each push's `seq` SHALL be one higher than the last, and a change's `base` SHALL be the `seq` before it; follow-up changes of a snapshot use its `seq` as `seq` and `base`. Pushes SHALL come at most once per 50 ms, none when nothing changed.

#### Scenario: Every subscribe gets a snapshot, and changes are numbered and batched

- **WHEN** a phone view with a fake clock, a fake store and a fake sender gets `subscribe` at 0 ms, the store renames thread B at 10 ms and again at 20 ms, archives thread C at 70 ms, emits a state at 200 ms that changes nothing the projection shows, sends an extension UI update at 260 ms that opens a select card on thread B, and the phone sends `subscribe` again at 400 ms
- **THEN** at 0 ms one `state_snapshot` with `seq` 1 is sent
- **AND** nothing is sent between 1 ms and 49 ms, and at 50 ms one `state_change` with `seq` 2 and `base` 1 is sent whose `threads` holds only thread B with its 20 ms title
- **AND** at 100 ms one `state_change` with `seq` 3 and `base` 2 is sent whose `removed_threads` is thread C's id and which has no `threads`
- **AND** nothing is sent for the state at 200 ms, and at 260 ms one `state_change` with `seq` 4 and `base` 3 is sent whose `threads` holds thread B with `needs_you` true
- **AND** at 400 ms one `state_snapshot` with `seq` 5 is sent that holds thread B's newest title and not thread C
- **WHEN** the phone sends `subscribe` at 410 ms and `subscribe` with thread A's id at 420 ms
- **THEN** nothing is sent between 401 ms and 449 ms, and at 450 ms exactly one `state_snapshot` with `seq` 6 is sent, whose `transcript` is for thread A
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "every subscribe gets a snapshot and changes are numbered and batched"`

#### Scenario: A paired phone gets the thread list and live numbered changes

- **WHEN** phone access is connected to a local relay, the window's workspace has the threads "[Build] TASK-7: Alpha" and "Beta" and the archived thread "Gamma", and a Rust test phone in interactive mode pairs and sends `subscribe`
- **THEN** the phone decrypts a `state_snapshot` with `seq` 1, one project whose name is the workspace's name, the thread Alpha with title "Alpha", stage "build", backlog task "TASK-7", status "idle" and `needs_you` false, the thread Beta, and no thread Gamma
- **WHEN** a `sessionUpdated` event renames Beta to "Beta renamed"
- **THEN** the phone decrypts a `state_change` whose `base` is the `seq` of the last push it decrypted and whose `threads` holds Beta with the title "Beta renamed"
- **WHEN** the phone sends `subscribe` again
- **THEN** it decrypts a `state_snapshot` with a higher `seq` than every push before it, holding Beta with the title "Beta renamed"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a paired phone gets the thread list and live numbered changes"`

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

### Requirement: The phone opens a thread and pages its transcript without changing any window

A `subscribe` with a listed `thread` SHALL open it on the phone: the snapshot holds its newest page, changes hold its changed entries. Entries SHALL be user and assistant messages (text only), tool rows (their label) and question records, numbered from 0. A page SHALL hold at most 50 entries; `page_request` gets the entries before `before`. An unreadable transcript SHALL be left out of the push and come back as a snapshot. Opening or paging SHALL NOT change any window's selection or view.

#### Scenario: A thread's transcript is projected, streams and pages newest first

- **WHEN** the transcript projection gets a running thread's transcript holding, in order, a user message "hi" with an image attachment, an assistant message "hello", a tool row labelled "Read package.json" with status success, a custom message, a card, a question, a pin, a shell row, an activity row, a summary row, an MCP card and a compaction summary, then an assistant message "working"
- **AND** the same transcript for an idle thread, and a transcript whose last item is a tool row with status running
- **AND** a phone view whose open thread has 130 projected entries gets `page_request` with `before` 80, 30 and 0, and one for another thread
- **THEN** the running thread's entries are exactly: 0 user "hi", 1 assistant "hello", 2 tool "Read package.json", 3 assistant "working", and only entry 3 is streaming
- **AND** no entry of the idle thread is streaming, and the running tool row's entry is streaming
- **AND** the snapshot's `transcript` has `start` 80 and the entries 80 to 129
- **AND** `before` 80 gets `start` 30 with entries 30 to 79, `before` 30 gets `start` 0 with entries 0 to 29, and `before` 0 and the other thread get no answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a thread's transcript is projected, streams and pages newest first"`

#### Scenario: Slow, failed and returning transcript reads never leave the phone with a wrong transcript

- **WHEN** a phone view with a fake clock is subscribed to thread A, a state change at 10 ms queues a push, and at 20 ms the phone subscribes to thread B, whose transcript read is held until 60 ms
- **THEN** nothing is sent between 20 ms and 59 ms, and at 60 ms one `state_snapshot` is sent whose `transcript` is for B
- **WHEN** thread B is archived, its transcript changes, and B is unarchived
- **THEN** the push that lists B again is a `state_snapshot` whose `transcript` holds B's changed entries
- **WHEN** the phone subscribes to thread A while every read of A's transcript fails, and A's transcript then reads again and a state is emitted
- **THEN** the phone first gets a `state_snapshot` that lists the threads and has no `transcript`, and then a `state_snapshot` whose `transcript` is for A
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "slow, failed and returning transcript reads never leave the phone with a wrong transcript"`

#### Scenario: A phone opens a thread, pages back and follows streaming without changing the window

- **WHEN** phone access is connected to a local relay, the window shows thread "Alpha", the thread "Long" was seeded with 60 user and assistant pairs, and a Rust test phone in interactive mode subscribes with Long's id as `thread`
- **THEN** the phone decrypts a `state_snapshot` whose `transcript` is for Long, with `start` 70 and 50 entries, the last being Long's newest assistant message
- **WHEN** the phone sends `page_request` for Long with `before` 70
- **THEN** it decrypts a `transcript_page` for Long with `start` 20 and the entries 20 to 69
- **WHEN** the phone sends a `send` command with "stream please" to Long, and the scripted model streams "part one", pauses, and then sends " part two"
- **THEN** the phone decrypts `state_change` messages whose `transcript` is for Long, one of which holds an assistant entry "part one" that is streaming, and a later one in which that entry reads "part one part two" and is not streaming
- **AND** after each step the window's header shows "Alpha", main's view for the window has Alpha selected, and Long's sidebar row is not selected
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone opens a thread, pages back and follows streaming without changing the window"`

### Requirement: Every message to the phone fits the plaintext limit

Every message main hands to the bridge for the phone SHALL be at most 65519 bytes as UTF-8 JSON. Titles SHALL be cut to 120 characters; one snapshot message's projects and threads to 32768 bytes; an entry text over 8192 bytes to a whole character plus ` [trimmed]`; a card heading to 500 characters; options and labels to 200; a card to 16384 bytes, keeping its first options. Pages SHALL shrink to fit; a change that does not fit SHALL go as a snapshot.

#### Scenario: Every message fits the plaintext limit

- **WHEN** a phone view gets a state with 150 threads whose titles are 200 four-byte characters, opens a thread with 60 entries of 20000 bytes each, the open thread's entries are all replaced by 60 new entries of 20000 bytes, and the phone pages back to `start` 0
- **AND** a second phone view gets a state with 150 threads titled "T0" to "T149"
- **AND** a third phone view opens a thread with an open choice whose title's first line, subtask title and 100 options are each 600 four-byte characters, and 60 question records answered with an option, whose option, subtask title and 10 tab labels are each 600 four-byte characters
- **THEN** every listed title of the first view has 120 characters, and the JSON of its snapshot's projects and threads is at most 32768 bytes
- **AND** the second view's snapshot lists all 150 threads in recency order
- **AND** every entry text is its source's first bytes up to 8192, ending on a whole character, followed by ` [trimmed]`
- **AND** the first message sent for the replaced entries is a `state_snapshot`
- **AND** the third view's card has a heading of 500 characters, options of 200 characters that are the first options in order, and JSON of at most 16384 bytes, and every outcome, subtask label and section label of its entries has 200 characters
- **AND** every message each view hands to the sender is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "every message fits the plaintext limit"`

### Requirement: Phone commands are checked like window requests

A frame that does not decode as a protocol `Message` closes the session in the bridge, as the protocol says. Main SHALL check each `command` with validators in `request-validation.ts` and answer each whose id has 1 to 128 characters with one `command_result`. An empty, unknown or archived thread, empty text, or text starting with `/` or `!` SHALL get `ok` false and change nothing. Send, steer and queue SHALL go to the thread like a composer submit, stop like Stop, never touching the composer.

#### Scenario: Phone commands are checked and an invalid one changes nothing

- **WHEN** the phone command handler, with a fake conversation that records calls, gets `send` "hi" for an idle thread, `steer` "s" and `queue` "q" for a running thread and `stop` for that running thread
- **AND** then commands with an empty thread, an unknown thread id, an archived thread, the texts "" and " ", the texts "/compact" and "!ls", an unknown action type, a number as text, a `stop` with an empty thread and an id of 128 four-byte characters, a command with no id and a `stop` with an id of 129 characters
- **THEN** each of the first four gets `ok` true with its id, and the fake records, in order, a submit of "hi" with no delivery mode, of "s" with `steer`, of "q" with `followUp`, and a stop, each for the right thread
- **AND** each invalid command whose id has at most 128 characters gets `ok` false with a non-empty error, and its answer is at most 65519 bytes as UTF-8 JSON
- **AND** the command with no id and the one with the 129-character id get no answer, and the fake records nothing more
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "phone commands are checked and an invalid one changes nothing"`

#### Scenario: Phone commands drive a thread, and invalid ones change nothing

- **WHEN** phone access is connected to a local relay, the window shows thread "Alpha", a Rust test phone in interactive mode has subscribed, and the scripted model's next reply streams one part and then pauses
- **AND** the phone sends `send` "phone start" for Alpha
- **THEN** it decrypts a `command_result` with `ok` true, and the window shows a user row "phone start" and Alpha running
- **WHEN** the user queues "desk queued" from Alpha's composer, types the draft "keep me", adds one file attachment, and clicks Edit on the "desk queued" card
- **AND** the phone sends `steer` "phone steer" and then `queue` "phone queue" for Alpha
- **THEN** both get `ok` true, the window still shows "Editing queued message", the composer still holds "desk queued", and the window state's `editingQueuedMessageId` is still the id of "desk queued"
- **WHEN** the user clicks Cancel and the paused reply is released
- **THEN** Alpha's composer holds "keep me" and its attachment
- **AND** the model's later requests hold "phone steer" before "phone queue", the window shows both as user rows, and no user row from the phone shows an attachment
- **WHEN** the phone sends `send` "phone hang", the model does not answer, and the phone sends `stop` for Alpha
- **THEN** `stop` gets `ok` true and the window shows Alpha not running
- **WHEN** the phone sends `send` for the thread id "nope:nope" and `send` for the archived thread "Gamma"
- **THEN** both get `ok` false with an error, the model gets no new request, and the window's transcript of Alpha does not change
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "phone commands drive a thread and invalid ones change nothing"`

### Requirement: Messages from the phone are marked in the desktop transcript

A user message sent from the phone SHALL show "Sent from phone" above its row in the desktop transcript, live and after a restart. The driver SHALL keep the mark in the thread's pi session file as a `pi-gui.sent-from` custom entry written right before pi persists the user message, so the user message's parent entry is the mark. The mark SHALL NOT reach the model's context. Messages typed on the desktop SHALL have no mark.

#### Scenario: A phone message keeps its mark after the session file is reopened

- **WHEN** a driver session with a scripted model gets a message with `sentFrom` "phone" while idle, then a desktop message while idle, then, while a reply is held, a queued steer with `sentFrom` "phone" and a desktop follow-up, and the reply is released
- **THEN** `getTranscript` returns `sentFrom` "phone" on the two phone messages and on no other item
- **AND** a new driver that opens the same session file returns the same marks
- **AND** no request to the model holds a message for a mark
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a phone message keeps its mark after the session file is reopened" packages/pi-sdk-driver/test/sent-from-phone.test.mts`

#### Scenario: A message from the phone is marked in the desktop transcript after a restart

- **WHEN** phone access is connected to a local relay, a Rust test phone in interactive mode sends `send` "from my phone" for thread Alpha and the scripted reply arrives, and the user then sends "from my desk" from Alpha's composer
- **THEN** the window shows "Sent from phone" on the "from my phone" row and not on the "from my desk" row
- **WHEN** the app quits and starts again with the same profile and the window shows Alpha
- **THEN** the "from my phone" row still shows "Sent from phone" and the "from my desk" row does not
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a message from the phone is marked in the desktop transcript after a restart"`

### Requirement: Phone payload types come from the protocol crate

The desktop SHALL type every message to and from the phone only with the types generated from `crates/pi-remote-protocol` into `crates/pi-remote-protocol/generated/pi-remote-protocol.ts`, and SHALL NOT declare its own copy of any of them.

#### Scenario: The desktop uses only the generated protocol types

- **WHEN** the guard reads the type names exported by the generated TypeScript file and every TypeScript file under `apps/desktop/`
- **THEN** no file other than the generated one declares an interface, type alias or enum with one of those names
- **AND** no file under `apps/desktop/` declares an interface or object type whose property names equal those of an object type in the generated file that has 3 or more properties or a property name with `_`
- **AND** `phone-projection.ts`, `phone-view.ts` and `phone-commands.ts` import their protocol types from the generated file
- **AND** the generated file matches the Rust envelope
- **Verified by:** `node --test scripts/remote-protocol-types.test.mjs && node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`

### Requirement: The phone gets the open thread's card and question records

For the open thread, main SHALL send the card the window draws (its first question card) as `cards` in the snapshot, and in a change when it changed, with an empty list once it closed. The transcript SHALL include the thread's question records as `question` entries: open ones with no outcome, closed ones with their outcome, and none for a record that has no outcome and is not open. Card and record content SHALL be read only through `phone-questions.ts`.

#### Scenario: The open thread's card and question records are projected as the window draws them

- **WHEN** the projection is built for each of these open threads: thread S with an open choice titled "Which database?" with the context "We need **one**." and the options "Postgres" and "SQLite", its record, an older record answered "Red", a record that closed without an answer, and a record with no outcome whose question is not open; thread C with an open confirmation "Set up a backlog?" with the message "This adds a folder." and its record; thread A with an open approval confirmation whose record has the tabs "Proposal" and "Design"; workflow thread W whose lead L has an open choice and whose own transcript holds the mirrored record with the subtask TASK-9 "Lead task"; the lead thread L; thread M with only an input prompt and an editor prompt open; and thread Q with two open choices
- **THEN** S has one card with S's id as thread, the heading "Which database?", the options "Postgres" and "SQLite" and the close action Dismiss; its entries hold the "Red" record with outcome "Red", the closed record with outcome "Not answered", the open record with no outcome and one section with an empty label whose text is "We need **one**.", and no entry for the record whose question is not open
- **AND** C's card has the options "Confirm" and the close action Cancel, and its record's one section reads "This adds a folder."
- **AND** A's record has the sections "Proposal" and "Design" and no section for the message
- **AND** W's card has L's id as thread and the subtask "TASK-9 Lead task", and W's open record carries the same subtask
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

### Requirement: The phone reads a question's sections in pages

A question entry SHALL name its sections: a confirmation's tabs, or else one unnamed section with the context and the message. A `section_request` for a listed record of the open thread SHALL get a `section_page` with the longest run of whole characters from its byte offset that fits the message limit, and the section's byte length as `total`. Any other request SHALL get no answer.

#### Scenario: A card opens, its sections page in full and it closes, in numbered changes

- **WHEN** a phone view with a fake clock is subscribed to idle thread T, and T then gets an open confirmation "Approve design: Runtime process" whose record has the tabs that `designTabs` builds from `openspec/changes/archive/2026-12-09-pi-runtime-process`
- **THEN** the next `state_change` holds `cards` with that one card, an entry of kind `question` with no outcome whose sections are the three tab labels, and T with `needs_you` true
- **WHEN** the phone sends `section_request` for each section from offset 0, and then from each page's `offset` plus its text's UTF-8 byte length until that equals `total`
- **THEN** each section's pages joined in order equal its tab's markdown exactly, the "Design" section takes at least 2 pages, and every message is at most 65519 bytes as UTF-8 JSON
- **AND** a `section_request` for an unknown question, a section past the last, an offset past `total`, an offset inside a character, and another thread gets no answer
- **WHEN** the card closes and the record gets the outcome "Confirm"
- **THEN** the next `state_change` holds `cards` as an empty list, the entry with the outcome "Confirm", and T with `needs_you` false
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a card opens, its sections page in full and it closes, in numbered changes"`

### Requirement: The phone answers a card through the window's path

An `answer` (an option index, a text, or both) and a `dismiss` SHALL go to the card's thread through the same functions as the window's card answer and its Dismiss or Cancel. Unlike send, steer and queue, answer text may start with `/` or `!`. An invalid answer SHALL get `ok` false and change nothing. An answer or dismiss SHALL get `ok` true only when the card is closed after it.

#### Scenario: A card answer from the phone takes the window's path

- **WHEN** two fake conversation hosts that record every driver call each hold an idle thread with the open choice "Which database?" (options "Postgres" and "SQLite", taking no note) and a running thread with the open confirmation "Approve design: Kept", and on the first host the phone command handler gets, for fresh cards each time: `answer` option 1; `answer` option 1 with text "keep it small"; `answer` with text "neither" alone; `dismiss`; on the confirmation `answer` option 0 with text "/rename it"; and `dismiss` on the confirmation
- **AND** on the second host the window's `answerQuestionCard` gets the option "SQLite"; "SQLite" with "keep it small"; "neither" alone; the window's Dismiss (`closeQuestionCard`) gets `cancelled`; `answerQuestionCard` gets "Confirm" with "/rename it"; and the window's Cancel (`closeQuestionCard`) gets `confirmed` false
- **AND** then the phone handler gets `answer` with no option and the text `"   "`, option 2, option -1, option 1.5, option "1", a number as text, an empty card id, a card of an unknown thread, a card of an archived thread, and a card that is already closed
- **THEN** each of the first six gets `ok` true, and the two hosts record the same driver calls in the same order
- **AND** each command of the last list gets `ok` false with a non-empty error, the closed card's error is "This card is already closed.", and the first host records no further driver call
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a card answer from the phone takes the window's path"`

### Requirement: Thread summaries carry the session's model and thinking level

The projection SHALL set a thread summary's `model` to `<provider>:<model id>` when the session's config has both, and its `thinking_level` to the config's thinking level when it has one. It SHALL leave each field out otherwise.

#### Scenario: A thread summary carries the session's model and thinking level

- **WHEN** the state has one session whose config has the provider "claude-bridge", the model id "claude-opus-5-5" and the thinking level "medium", and one session without a config
- **THEN** the first summary has `model` "claude-bridge:claude-opus-5-5" and `thinking_level` "medium", and the second summary has neither key
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a thread summary carries the session's model and thinking level"`

### Requirement: Transcript entries carry image attachments, the tool call and the worked time

The projection SHALL give a user entry the names of its image attachments, a tool entry its tool name and whether it failed, and the entry the window draws its "Worked for" marker above the window's duration in milliseconds. A change SHALL be sent when only one of these fields changes.

#### Scenario: Entries carry attachment names, the tool call and the worked time

- **WHEN** the projection gets an idle thread's transcript holding: a user message "look" at 10:00:00 with an image attachment named "a.png", an image attachment with no name and a file attachment; a tool row "Read a.ts" of the tool "read" with status success at 10:00:20; a tool row "Ran tests" of the tool "bash" with status error at 10:00:40; an assistant message "Done" at 10:02:05; a user message "next" at 10:03:00 and an assistant message "ok" at 10:03:10
- **AND** the same transcript for a running thread
- **AND** a phone view with the idle thread open gets a state where only the status of "Ran tests" changed from running to error
- **THEN** the idle thread's entry 0 has `images` "a.png" and "Attachment 2", entry 1 has `tool` read, not failed, entry 2 has `tool` bash, failed, entry 3 has `worked_ms` 125000, entry 5 has `worked_ms` 10000, and no other entry has `images`, `tool` or `worked_ms`
- **AND** in the running thread entry 3 has `worked_ms` 125000 and entry 5 has none, because its turn still runs
- **AND** the phone view sends a `state_change` whose transcript holds entry 2 with `tool` bash, failed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "entries carry attachment names, the tool call and the worked time"`

### Requirement: The desktop sends the open thread's images in pages and refuses all others

The desktop SHALL answer an `image_request` for the subscribed thread with pages of the image, each message at most 65519 bytes, or with `image_missing`. It SHALL send only an image attachment of a projected user entry, or a local image file that the open thread's projected text names, and only when it starts with a PNG, JPEG, GIF or WebP signature. To a phone below protocol version 18 it SHALL send the original bytes, and only of an image of at most 4194304 bytes.

#### Scenario: Image requests get pages of the open thread's images and image_missing for everything else

- **WHEN** a phone view with a phone at protocol version 17 is subscribed to thread T, whose user entry 0 has a 150000-byte PNG attachment, whose assistant entry 1 names, as markdown images, a 100000-byte PNG file `shot.png`, a 5000000-byte PNG file `big.png`, a text file `fake.png`, a folder `folder.png` and a missing `gone.png`, all in a temporary folder, and whose open question record's section names a 2000-byte JPEG file `note.jpg` in that folder
- **AND** the phone sends `image_request` for attachment 0 of entry 0, the file `shot.png` and the file `note.jpg`, each from offset 0 and then from each next offset until `total`
- **AND** the phone sends `image_request` for attachment 0 of entry 1, attachment 1 of entry 0, the files `big.png`, `fake.png`, `folder.png` and `gone.png`, a PNG file `other.png` in that folder that no entry names, the path `//host/share/x.png`, `shot.png` from an offset past its size, and `shot.png` for another thread
- **THEN** the pages of each of the first three images join to exactly its bytes, each page's `total` is that byte count, and each page message is at most 65519 bytes as UTF-8 JSON
- **AND** every request of the second group gets one `image_missing` naming the same image, except the request for another thread, which gets no answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-images.spec.ts -g "image requests get pages of the open thread's images and image_missing for everything else"`

### Requirement: The desktop puts phone uploads back together and checks them like its composer

The desktop SHALL put each phone upload together from its chunks, acknowledge every 8th chunk, and answer each upload once. Images SHALL pass the desktop composer's own checks (type, 10 MB, 30 MB together, 8192 pixels) and files SHALL be at most 25 MB. A refused upload SHALL get an error that names it and the reason, in the composer's words where it has them, and the desktop SHALL keep and write nothing for it. Details are in design.md, decision 3.

#### Scenario: Uploads are put back together and checked like the composer, and an invalid one leaves nothing

- **WHEN** a phone view with a fake host that has the idle thread "ws:idle" and the archived thread "ws:gone", an upload folder in a temporary folder, and a size reader that gives 100 by 100 pixels except 8193 by 10 for bytes the test marks
- **AND** the phone sends `upload_start` for "c1-0", command "c1", thread "ws:idle", kind image, name "a.png", and the size of a PNG of 960000 bytes, then its 20 chunks of 48000 bytes
- **THEN** the view sends `upload_ack` for "c1-0" with 384000 bytes after chunk 8 and with 768000 bytes after chunk 16, then `upload_result` for "c1-0" with `ok` true, and no other message
- **WHEN** the phone sends, each under its own upload id, an image whose bytes start like a HEIC file, an image of 10485761 bytes, three images of 10485760 bytes for command "c2" followed by a fourth of 12 bytes, a marked image, a file of 26214401 bytes, a chunk at the wrong offset, a chunk whose data is not base64, a chunk that passes the declared size, an upload for an unknown thread and one for "ws:gone"
- **THEN** the first three images of "c2" each get `upload_result` with `ok` true
- **AND** every other upload gets one `upload_result` with `ok` false and, in that order, the error "<name>: Image type is not supported. Use PNG, JPEG, GIF or WebP.", "<name>: Image is larger than 10 MB.", for the fourth image of "c2" "<name>: Images together are larger than 30 MB.", "<name>: Image is larger than 8192 pixels.", "<name>: File is larger than 25 MB.", three times "<name>: The upload was interrupted. Send again.", "<name>: Unknown thread" and "<name>: The thread is archived"
- **AND** an `upload_start` whose id is "a/b" gets no answer
- **AND** after all of this, the upload folder holds no file
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-uploads.spec.ts -g "uploads are put back together and checked like the composer, and an invalid one leaves nothing"`

### Requirement: Phone files are saved in the desktop's data folder with safe names when their message is sent

A phone file SHALL be saved under `remote-uploads/<thread folder>/` in the desktop's data folder only when its message is handled, with a safe name that never replaces a file, and SHALL become a file attachment like one added on the desktop. Until then it waits in `remote-uploads/.incoming/`. Dropped and disconnected uploads SHALL leave no file. Nothing SHALL be written outside `remote-uploads`. Details are in design.md, decision 5.

#### Scenario: Phone files land in the thread's folder with safe, unique names only when the message is sent

- **WHEN** the phone view completes, for command "c1" and thread "ws:idle", file uploads named `../../evil.txt`, `notes.txt`, `notes.txt`, `a/b\c:d.txt`, `..`, `.hidden` and a name of 300 characters that ends in ".md"
- **THEN** the folder `remote-uploads/ws_idle` does not exist yet
- **WHEN** the attachments of command "c1" are taken for "ws:idle" with those seven upload ids
- **THEN** `remote-uploads/ws_idle` holds exactly "evil.txt", "notes.txt", "notes (2).txt", "c_d.txt", "attachment", "hidden" and one name of at most 100 characters that ends in ".md", each with the bytes of its upload
- **AND** the seven attachments come in the order of the ids, each of kind file with the MIME type "application/octet-stream", its file's absolute path, the file's name and its byte count
- **AND** taking the same ids again gives the error "An attachment is missing. Send again."
- **WHEN** a file upload for command "c2" completes and then an `upload_start` for command "c3" arrives
- **THEN** the waiting file of "c2" is gone
- **WHEN** a file upload for "c3" completes and the view is disposed
- **THEN** `remote-uploads/.incoming` holds no file, and nothing outside `remote-uploads` was written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-uploads.spec.ts -g "phone files land in the thread's folder with safe, unique names only when the message is sent"`

### Requirement: A phone message with attachments takes the desktop composer's path

A phone `send`, `steer` or `queue` MAY name attachments, and then its text MAY be empty. Main SHALL check it as before, take its attachments, and hand text and attachments to the thread like a desktop composer submit, with the same delivery mode and marked as sent from the phone. A command naming an attachment that is missing, not its own, used already or listed twice SHALL get `ok` false and change nothing.

#### Scenario: A phone message with attachments takes the window's path

- **WHEN** a conversation owner on a fake store that records the driver's calls runs the phone command handler with a phone uploads store holding, for command "c1" and the idle thread, the complete PNG "a.png" and the file "n.txt"
- **AND** the phone sends the command "c1" with `send`, the text "" and the attachments "c1-0" and "c1-1"
- **THEN** it gets `ok` true, and the driver gets one user message for the idle thread with an image attachment "a.png" of MIME type "image/png" with the PNG's bytes as base64, then a file attachment whose path is `remote-uploads/ws_idle/n.txt` under the upload folder, marked as sent from the phone
- **AND** that call equals the driver call of a window composer submit of "" with the same two attachments, apart from the phone mark
- **WHEN** the phone sends, for the running thread, `steer` "s" with one image attachment and `queue` "q" with one file attachment
- **THEN** the driver's queued messages hold "s" as a steer and "q" as a follow-up, each with its attachment and marked as sent from the phone, the same as the window's queued messages for the same text and attachments apart from the mark
- **WHEN** the phone sends commands that name an unknown upload id, an upload of another command, an upload twice, the used id "c1-0" again, and `send` with the text "" and no attachment
- **THEN** each gets `ok` false with a non-empty error, and the driver gets no further call
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a phone message with attachments takes the window's path"`

### Requirement: The projection marks task members and lists a lead's pills

A task's workers and helpers SHALL carry `task_lead`. A task's lead SHALL carry `task_threads`. Both SHALL come from the shared task contract (`taskLeadOf` and `taskThreadsOf` in `apps/desktop/contracts/task-threads.ts`). Each pill's `status` and `needs_you` SHALL be its thread's own, without its children.

#### Scenario: Task members name their lead and the lead lists its pills

- **WHEN** the projection is built from a state with a worktree workspace W that uses OpenSpec, holding a lead thread L "Lead task" with child links to a designer D (role designer, with an open select card), an implementer I (role implementer, running), a reviewer R (role reviewer, archived) and a helper H1 "Check docs"; D has a child link to a helper H2 "Spike parser", created after H1; and a primary workspace without OpenSpec, holding a thread P with a child C (no role)
- **THEN** D, I, H1 and H2 have `task_lead` equal to L's id, and L, P and C have no `task_lead`
- **AND** L's `task_threads` ids and labels are, in order: L "Lead", D "Designer", I "Implementer", H1 "Check docs", H2 "Spike parser", and R has no pill
- **AND** the pill of D has `needs_you` true, the pill of I has status "running", and the pill of L has status "idle" and `needs_you` false
- **AND** L's own `needs_you` is true, from D's card
- **AND** D, I, H1, H2, P and C have no `task_threads`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "task members name their lead and the lead lists its pills"`

### Requirement: The projection marks workflow subtask leads, lists a workflow's pills and flags rolled-up running

A thread SHALL carry `workflow_thread`, the workflow thread's key, exactly when `readOnlyEntryOf` returns kind "workflow" for it. A workflow thread SHALL carry `workflow_threads`: its own "Workflow" pill, then one pill per unarchived started subtask lead, pinned or not, in node order, labelled with the task id, with its row's marks. A summary SHALL carry `rolled_up_running` when its row's `runningSource` is "rolled-up".

#### Scenario: A workflow lists its subtask leads as pills and rows flag rolled-up running

- **WHEN** the projection is built from a state with a primary workspace holding a workflow thread F with a workflow record whose nodes are TASK-9.2 (ordinal 2, lead S2), TASK-9.1 (ordinal 1, lead S1), TASK-9.3 (no lead) and TASK-9.4 (lead S4, archived); a plain child thread C of F (no role); S1 and S2 in worktree workspaces that use OpenSpec; S1 idle with an implementer I1 (role implementer) that runs and a helper H1 (child link from S1, no role) that is idle; S2 idle with a designer D2 that has an open select card; and a thread R that runs itself
- **THEN** S1, S2, I1, D2 and H1 have `workflow_thread` equal to F's id, and F, C and R have none
- **AND** F's `workflow_threads` ids and labels are, in order: F "Workflow", S1 "TASK-9.1", S2 "TASK-9.2", and S4 has no pill
- **AND** the pill of S1 has status "idle" and `rolled_up_running` true, the pill of S2 has `needs_you` true, and the pill of F has `rolled_up_running` false and `needs_you` false
- **AND** `rolled_up_running` is true for S1, and false for R, I1, S2, D2 and C
- **AND** F has `needs_you` true and `rolled_up_running` false, because a waiting mark wins over a running one, as in the sidebar
- **AND** in the same state without D2's card, F has `needs_you` false and `rolled_up_running` true
- **AND** in the same state with S2 pinned, S2 still has `workflow_thread` F, and F's `workflow_threads` ids are still F, S1, S2, with S2's pill `needs_you` true
- **AND** S1 still has `task_threads` with I1, and I1 has `task_lead` S1
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a workflow lists its subtask leads as pills and rows flag rolled-up running"`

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

### Requirement: The desktop sends a project's icon in pages

An `image_request` with a `project_icon` source SHALL be answered whether or not a thread is open. When the project's stored icon has the requested version, main SHALL send its bytes in `image_page` pages like other images. Main SHALL send only bytes whose stored icon hashes to the requested version. A PNG icon SHALL go as stored. On macOS an SVG icon SHALL go as a PNG of at most 128 pixels per side. Elsewhere an SVG icon, and any other request, SHALL get `image_missing`.

#### Scenario: A project's icon is sent in pages and an SVG icon goes as PNG

- **WHEN** the project icon handler gets a state where P1's stored icon is a PNG of 100000 bytes, P2's stored icon is a 64 by 64 SVG of one red square, each named with its version `iconFileVersion(id, storedBytes)` (V1 and V2), and P3 has no icon
- **AND** the phone asks for P1's icon V1 from offset 0 and then from each next offset until it has every byte, with attempt 7 and thread ""
- **THEN** every answer is an `image_page` with thread "", P1's `project_icon` source and attempt 7, the pages join to the stored 100000 bytes, and every answer is at most 65519 bytes as UTF-8 JSON
- **WHEN** the phone asks for P2's icon V2 from offset 0
- **THEN** on macOS the joined pages are a PNG image of 64 by 64 pixels whose first pixel is red, and on other platforms the answer is `image_missing` with thread "", P2's source, offset 0 and attempt 7
- **WHEN** P2's stored icon and the state's version are instead those of an SVG of one red square declaring 30000 by 30000 pixels, and the phone asks for that version from offset 0
- **THEN** within 3 seconds it gets an answer: on macOS an `image_page` whose joined pages are a PNG image whose longer side is 128 pixels, and on other platforms `image_missing`
- **WHEN** the phone asks for P1's icon with the version "old", for P3's icon, for the project "nope", and for P1's icon V1 at offset 100000
- **AND** the state still names V1 but P1's stored icon was replaced by another PNG of 100000 bytes before the read, and the phone asks for V1 from offset 0
- **THEN** each gets `image_missing` with its thread, source, offset and attempt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-icons.spec.ts -g "a project's icon is sent in pages and an svg icon goes as png"`

### Requirement: The phone gets every listed thread, however many rows and projects there are

The projection SHALL hold every unarchived sidebar row. A snapshot message SHALL hold the projects that own a row and, within 32768 bytes, visible needs-you or running rows first, then other visible rows, then hidden rows, listed in recency order. The other rows, the full projects and the order SHALL follow at once in `state_change` messages whose `seq` and `base` equal the snapshot's `seq`. A change too big for one message SHALL be sent the same way.

#### Scenario: Hidden workers do not crowd out an older top-level thread

- **WHEN** a phone view subscribes to a state with project `/p`, its old top-level thread `top`, and a task worktree `/p/wt` (`usesOpenSpec` true) with a lead and 120 newer helper threads linked to the lead in `childThreadLinks`, each titled with 120 characters
- **THEN** the `state_snapshot` itself holds `/p:top`, `/p/wt:lead` and project `/p`
- **AND** after the phone applies every message of the push, it holds all 122 rows in the sidebar's recency order
- **AND** every message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "hidden workers do not crowd out an older top-level thread"`

#### Scenario: Empty projects do not crowd out a project with a thread

- **WHEN** a phone view subscribes to a state with 400 primary workspaces that have no thread, each named with 120 characters, and then workspace `/p` with one thread, last in sidebar order
- **THEN** the `state_snapshot` itself holds project `/p` and its thread
- **AND** after the phone applies every message of the push, its projects are in sidebar order, include `/p`, and their JSON is at most 16384 bytes
- **AND** every message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "empty projects do not crowd out a project with a thread"`

#### Scenario: The first list holds every top-level thread, with needs-you and running threads in the snapshot

- **WHEN** a phone view subscribes to a state with 200 top-level threads titled with 120 four-byte characters, where the oldest has an open select card and the second oldest is running
- **THEN** the `state_snapshot` holds the oldest and the second oldest thread, and its projects and threads are at most 32768 bytes of JSON
- **AND** the messages after the snapshot in the same push are `state_change` messages whose `seq` and `base` equal the snapshot's `seq`
- **AND** after the phone applies every message of the push, it holds all 200 threads in the sidebar's recency order
- **AND** every message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the first list holds every top-level thread, with needs-you and running threads in the snapshot"`

#### Scenario: A later change keeps every thread when rows grow or many rows come

- **WHEN** a phone view is subscribed to a state with 60 top-level threads titled with 120 four-byte characters and no model
- **AND** a later state gives every thread a model and a thinking level and adds 150 newer top-level threads with the same kind of title
- **THEN** after the phone applies every message of both pushes, it holds all 210 threads in the sidebar's recency order, each with its model
- **AND** the first message of the second push has `seq` one higher than the snapshot's `seq`
- **AND** every message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a later change keeps every thread when rows grow or many rows come"`

### Requirement: Projects carry the header offers of the desktop sidebar

Each projected project SHALL have `offers_run` true when it is a primary project, as the sidebar shows the Run button only there. It SHALL have `offers_remove_worktree` true when a worktree record's `linkedWorkspaceId` is the project's id, as the sidebar offers Remove worktree only then. Main SHALL find that record with one function in `apps/desktop/contracts/`, shared with the header action handler.

#### Scenario: Projects say which header actions the sidebar offers

- **WHEN** the projection is built from a state with the primary project P1, whose worktree record "wt0" is linked to the worktree workspace "P1-wt" of P1, and the worktree workspace W of the project "R", which is not in the app, with a worktree record "wt1" in `worktreesByWorkspace["R"]` whose `rootWorkspaceId` is "R" and whose `linkedWorkspaceId` is "W"
- **THEN** the projects are P1 and W
- **AND** P1 has `offers_run` true and no `offers_remove_worktree`
- **AND** W has `offers_remove_worktree` true and no `offers_run`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "projects say which header actions the sidebar offers"`

### Requirement: Phone header actions are checked like window requests and run the sidebar's actions

Main SHALL check each `project_command` with a validator in `request-validation.ts` and answer each whose id has 1 to 128 characters with one `command_result`. Each header action SHALL call the store action the sidebar menu calls, with the sidebar's input, inside the window action queue and an action error scope. The action's recorded error or rejection SHALL answer `ok` false with it. An invalid command SHALL answer `ok` false and call nothing.

#### Scenario: Phone header actions run the sidebar's actions, and invalid ones change nothing

- **WHEN** the project command handler gets the state of the previous scenario and a fake host that records each store call and whether it ran inside the host's `runAction`, whose `runAction` runs the action inside `withActionErrorScope`
- **AND** it gets, for P1, `rename` with the name "New name", `hide_icon`, `detect_icon` and `remove`, and for W `remove_worktree`
- **THEN** each gets one `command_result` with its id and `ok` true
- **AND** the fake records, in order, `renameWorkspace("P1", "New name")`, `hideWorkspaceIcon("P1")`, `detectWorkspaceIcon("P1")`, `removeWorkspace("P1")` and `removeWorktree({ workspaceId: "R", worktreeId: "wt1" })`, each inside `runAction`
- **WHEN** the fake's `renameWorkspace` calls `recordActionError("Workspace name cannot be empty.")` and returns the state, and the handler gets `rename` `"  "` for P1
- **AND** the fake's `removeWorkspace` rejects with the error "disk full", and the handler gets `remove` for P1
- **THEN** they get `ok` false with the errors "Workspace name cannot be empty." and "disk full"
- **WHEN** it gets `hide_icon` for the unknown project "nope", `remove_worktree` for P1, `rename` for P1 with a number as the name, the action type `open_folder` for P1, a `hide_icon` with no project, a `hide_icon` for "nope" with an id of 128 four-byte characters, a command with no id, and one with an id of 129 characters
- **THEN** each one except the last two gets one `command_result` with its id, `ok` false and a non-empty error, and the errors of the named cases are "Unknown project", "This project has no worktree to remove" and "Unknown project"
- **AND** the last two get no answer, every answer is at most 65519 bytes as UTF-8 JSON, and the fake records no further call
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projects.spec.ts -g "phone header actions run the sidebar's actions, and invalid ones change nothing"`

### Requirement: The phone lists scripts, starts them and stops runs through the Run menu's paths

A `scripts_request` SHALL get one `scripts` answer: for a primary project, the folder, branch and script groups from the store's list, each script with its running run, cut to fit 32768 bytes; otherwise an error. `run_script` and `stop_run` SHALL take the store's start and stop paths, and a start SHALL answer with the run's id. A run that is not the project's, and a project that is not primary, SHALL be refused.

#### Scenario: Script lists, starts and stops take the Run menu's paths

- **WHEN** the handlers get the state of the first scenario plus the primary project P2, where `state.scriptRuns` has the running run "run-a" of the script "root:dev" in P1 and the succeeded run "run-old" of "root:build" in P1, and a fake host whose `listProjectScripts("P1")` returns the folder "pi-gui", the branch "main", the group "package.json" with "root:build" ("build", "tsc -b") and "root:dev" ("dev", "vite") and the group "Makefile" with "make:test" ("test", "make test")
- **AND** they get `scripts_request` for P1, W and "nope"
- **THEN** P1's answer is `scripts` with project "P1", folder "pi-gui", branch "main" and those groups in order, where "root:dev" has run "run-a" and the other scripts have no run
- **AND** W's answer has the error "Scripts can only run in a project folder" and "nope"'s has "Unknown project", both with no groups, and the fake's `listProjectScripts` was called only for P1
- **WHEN** `listProjectScripts("P1")` instead returns one group whose label and 500 script names are each 200 four-byte characters and whose commands are each 400 characters
- **THEN** the answer's label and names have 120 characters, its commands 200, its scripts are the first scripts in order, and it is at most 32768 bytes as UTF-8 JSON
- **WHEN** the fake's start returns "run-b" and the handler gets `run_script` "root:build" for P1; and the fake's start then rejects with the error "build is already running in pi-gui" and it gets the same command again
- **THEN** the first gets `ok` true with run "run-b" and the second `ok` false with "build is already running in pi-gui", and the fake records two starts of "root:build" in P1
- **WHEN** the handler gets `stop_run` "run-a" for P1, `stop_run` "run-a" for P2, `stop_run` "nope" for P1, and `run_script` "root:dev" and `stop_run` "run-a" for W
- **THEN** the first gets `ok` true and the fake records one stop of "run-a"
- **AND** the next two get `ok` false with "Unknown run", the last two get `ok` false with "Scripts can only run in a project folder", and the fake records no further start or stop
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projects.spec.ts -g "script lists, starts and stops take the run menu's paths"`

### Requirement: The phone follows one run's output, paced under the relay's frame limit

A `watch_run` SHALL get the run's header and the end of its output that fits, then its new output, each piece once. Each `run_output` SHALL wait until 250 ms after the last one, also when the watch changed. New output that does not fit SHALL replace the phone's output with its end. A header change SHALL be sent. An unknown run SHALL get `run_missing`. A new watch, a watch of no run and the end of the view SHALL end the watch. Every message SHALL be at most 65519 bytes as UTF-8 JSON.

#### Scenario: A watched run's output reaches the phone once, paced and within the limit

- **WHEN** a run watcher with a fake clock and a fake host has the running run "run-a" of the script "dev" with argv `["pnpm", "run", "dev"]` and the running run "run-c" of the script "serve" in its state, and the phone sends `watch_run` "run-a" at 0 ms
- **AND** the host holds the output read until 10 ms; at 5 ms the chunks `{ runId: "run-a", start: 0, data: "line 1\nline 2\n" }` and `{ runId: "run-b", start: 0, data: "other" }` arrive; and the read then resolves with the text "line 1\n" and the end 7
- **THEN** nothing is sent before 10 ms, and at 10 ms one `run_output` is sent with run "run-a", name "dev", command "pnpm run dev", state `running`, no end label, text "line 1\n" and `replace` true
- **AND** nothing is sent between 11 ms and 259 ms, and at 260 ms one `run_output` is sent with the text "line 2\n" and `replace` false
- **WHEN** the chunk `{ start: 14, data: "a" }` arrives at 300 ms and `{ start: 15, data: "b" }` at 400 ms
- **THEN** nothing is sent between 261 ms and 509 ms, and at 510 ms one `run_output` is sent with the text "ab" and `replace` false
- **WHEN** at 600 ms a chunk arrives whose data is 200000 escape characters followed by "END"
- **THEN** at 760 ms one `run_output` is sent with `replace` true whose text ends with "END"
- **WHEN** at 1100 ms the run's record becomes failed with exit code 3 and the state is emitted
- **THEN** at 1100 ms one `run_output` is sent with state `failed`, the end label "Exit code 3", text "" and `replace` false
- **WHEN** the phone sends `watch_run` "run-c" at 1150 ms and its read resolves at once with the text "c\n" and the end 2
- **THEN** nothing is sent between 1150 ms and 1349 ms, and at 1350 ms one `run_output` is sent for "run-c" with the text "c\n" and `replace` true
- **WHEN** the phone sends `watch_run` with no run at 1400 ms and a chunk for "run-c" arrives at 1500 ms
- **THEN** nothing is sent between 1400 ms and 2000 ms
- **WHEN** the phone sends `watch_run` "gone" at 2000 ms
- **THEN** one `run_missing` for "gone" is sent at 2000 ms
- **WHEN** the phone sends `watch_run` "run-a" again, the read resolves, a chunk arrives, and the watcher is disposed before the next send is due
- **THEN** only the `run_output` with `replace` true is sent, and nothing after the dispose
- **AND** every message the watcher sent is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-run-watch.spec.ts -g "a watched run's output reaches the phone once, paced and within the limit"`

### Requirement: A phone start follows its setup and keeps every window where it is

A phone start SHALL run like a window start, but it SHALL NOT select the thread or change any window's view, project or composer draft. The phone SHALL follow the setup under the thread id of the answer. The thread SHALL be listed as running at once, and its transcript SHALL show the prompt and the setup steps. Once setup ends, the same id SHALL carry the real thread's transcript without a new `subscribe`.

#### Scenario: A phone start answers while pi is held, shows its setup, then gets its reply under the same id

- **WHEN** the desktop app runs with a scripted model that answers "Scripted reply", the window shows the thread "Alpha", and a paired test phone has sent `subscribe` with no thread
- **AND** the test creates the runtime start gate file (`PI_APP_TEST_RUNTIME_START_GATE`), and the phone sends `start_thread` for the project with environment `local`, kind `spec` and text "Say hello"
- **THEN** while the gate file exists, the phone gets a `command_result` with `ok` true and a thread id T, and a state message that lists T with title "New thread" and status `running`
- **AND** after the phone sends `subscribe` for T, while the gate file exists, its transcript for T is a user entry "Say hello" followed by tool entries whose last one has the text "Starting pi" and is streaming
- **WHEN** the test removes the gate file
- **THEN** without another `subscribe`, the phone gets transcript changes for T until T's transcript has an assistant entry "Scripted reply", and T is listed with status `idle`
- **AND** at each of these points the window shows "Alpha" in its header and has the same selected session id as before the start
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone start answers while pi is held, shows its setup, then gets its reply under the same id"`

### Requirement: A failed setup shows on the phone

The phone view SHALL list each starting thread under its start id, with its project, the title "New thread", and the status `running` while setup runs or `failed` after a step failed. A phone subscribed to a starting thread SHALL get as its transcript a user entry with the prompt, then one tool entry per setup step in the order the steps started. A running step SHALL be streaming. A failed step SHALL have `tool.failed` true and a text that contains the error.

#### Scenario: A starting thread whose worktree step failed is listed as failed with the error in its transcript

- **WHEN** a phone view with a fake host is subscribed to the id of a starting thread of project P1 with the prompt "Hi", whose step "Checking extension flags" is done and whose step "Creating worktree" failed with the error "worktree add failed"
- **THEN** its thread list has that id with `project_id` P1, title "New thread" and status `failed`
- **AND** its transcript is a user entry "Hi", a tool entry "Checking extension flags" with `tool.failed` false, and a tool entry whose text starts with "Creating worktree" and contains "worktree add failed", with `tool.failed` true, and no entry is streaming
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a starting thread whose worktree step failed is listed as failed with the error in its transcript"`

### Requirement: Threads of an archived workflow are marked, not sent as workflow subtasks

For a thread that the desktop makes read-only for a workflow (`readOnlyEntryOf` kind "workflow"), the phone projection SHALL set `workflow_thread` only when that workflow thread is in the projected thread list. When the workflow thread is archived, the projection SHALL instead set `workflow_archived: true` and SHALL leave `workflow_thread` unset. A subtask lead of an archived workflow SHALL then be ranked like a thread with no task fields.

#### Scenario: A live lead of an archived workflow is a plain row marked workflow_archived

- **WHEN** the desktop state has an archived workflow thread F with a live subtask lead L1 and L1's live designer D1, and a live workflow thread G with a live subtask lead L2
- **THEN** L1's summary has `workflow_archived: true`, no `workflow_thread` and no `task_lead`; D1's summary has `workflow_archived: true`, `task_lead` L1 and no `workflow_thread`; L2's summary has `workflow_thread` G and no `workflow_archived`; and no summary for F is sent
- **AND** in the snapshot messages for a list budget that fits only some rows, L1 is ranked with the plain threads, before D1 and L2
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a live lead of an archived workflow is a plain row marked workflow_archived"`

### Requirement: The desktop refuses phone messages to read-only threads

The desktop SHALL refuse a phone `send`, `steer` or `queue` command for a thread that the desktop makes read-only (`readOnlyEntryOf` is set), with the error "This thread is read-only.", and SHALL not submit it. Card answers and dismissals for such a thread SHALL keep their existing path. This holds for phone builds that do not know `workflow_archived`.

#### Scenario: A phone message to a read-only thread is refused, a card answer is not

- **WHEN** the desktop state has an archived workflow thread F with a live subtask lead L1, L1's designer D1, and a plain thread P, and the phone sends `send` "Hi" for L1, `steer` "Use X" for L1, `queue` "Then Y" for D1, `send` "Hi" for P, and `answer` for an open card on D1
- **THEN** the three commands for L1 and D1 get `command_result` with ok false and the error "This thread is read-only.", and none of them is submitted
- **AND** the message for P is submitted, and the answer for D1's card goes to `answerCard`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a phone message to a read-only thread is refused, a card answer is not"`

### Requirement: A phone-started thread is listened to before its first message is sent

A phone start SHALL subscribe main to the new thread's session before it sends the first message, in Local and Worktree mode, whatever the window shows. The run's text, tool calls and questions SHALL reach the phone and the Mac live. Mac and agent starts SHALL work as before.

#### Scenario: A thread started from the phone shows its work and its question live

- **GIVEN** a paired test phone, a scripted model that runs `bash` with `echo step-one`, then `ask_user` with the question "Which colour?" and the options "Red (recommended)" and "Blue", then replies "All done"
- **AND** the desktop window shows another thread, "Other thread", of the same project
- **WHEN** the phone sends `start_thread` with the text "go", once with environment `local` in a git project and once with environment `worktree` in a git project that uses OpenSpec
- **THEN** while the run waits for the answer, the phone receives the thread's transcript with the `step-one` output, a card with the heading "Which colour?", and the thread marked `needs_you` in the thread list
- **AND** when the user opens the thread in the desktop window, it shows the `step-one` output and the question card
- **WHEN** the phone answers the card with "Red (recommended)"
- **THEN** the phone receives the thread's transcript with the text "All done"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-start-live.spec.ts -g "a thread started from the phone shows its work and its question live"`

#### Scenario: Threads started on the Mac or by an agent still stream as before

- **GIVEN** the same scripted model
- **WHEN** the user starts a Local thread with "go" on the New thread screen
- **THEN** the window shows the `step-one` output and the "Which colour?" card while the run waits, and after the user answers it shows "All done"
- **AND** every existing test of the agent `start_thread` tool still passes
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-start-live.spec.ts -g "a thread started on the New thread screen still shows its work and its question live" && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/start-thread-tool.spec.ts`

### Requirement: The desktop sends a project's New thread options like its New thread picker

The desktop SHALL answer a `new_thread_options_request` for a sidebar project with one `new_thread_options`: the models of `pickerModels` for the project's effective runtime, in order, and the defaults and levels of `newThreadDefaults` and `THINKING_OPTIONS`. The message SHALL fit the plaintext limit. A request for an unknown project or with an invalid shape SHALL get no answer. Details are in design.md, decision 2.

#### Scenario: New thread options list the desktop picker's models and thinking levels

- **WHEN** a phone view with a fake host gets a state where P1's effective runtime has the models "anthropic" / "claude-x" (available, on, the default), "anthropic" / "claude-b" (available, on), "anthropic" / "claude-off" (available, scope off) and "openai" / "gone" (not available, on), and the default thinking level "high"
- **AND** the phone sends `new_thread_options_request` for P1
- **THEN** the view sends one `new_thread_options` for P1 whose models are, in order, the provider, model id and label of each entry of `pickerModels` for P1's runtime, which are "claude-b" and "claude-x" and nothing else
- **AND** its `default_model` is "anthropic" / "claude-x", its `thinking_levels` are the values of `THINKING_OPTIONS` in order, and its `default_thinking_level` is "high"
- **WHEN** P1's runtime has 2000 available, enabled models with labels of 100 characters and the phone asks again
- **THEN** the answer has fewer than 2000 models, they are the first ones of `pickerModels` in order, and the message is at most `MAX_PLAINTEXT_BYTES` bytes
- **WHEN** the phone sends `new_thread_options_request` for "nope" and one with a number as project
- **THEN** the view sends nothing for them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "new thread options list the desktop picker's models and thinking levels"`

### Requirement: A phone start carries attachments and the picked model and thinking level

A `start_thread` MAY name a model, a thinking level and attachments; with an attachment its text MAY be empty. Its uploads name no thread and use its id as their command. Main SHALL check the picks, take the uploads, save files under `remote-uploads/new-thread/<project folder>/`, and build the input with `newThreadStartInput` and `pickerFlags` like the desktop New thread screen. A refused start SHALL start nothing and drop its uploads. Details are in design.md, decision 3.

#### Scenario: A phone start with an image, a file, a model and a thinking level starts the thread with all of them

- **WHEN** a phone view with a fake host that records each start and returns `P1:s9`, an upload folder in a temporary folder, and the state of the scenario above with P1's remembered flags `{ "some-flag": true }`
- **AND** the phone uploads, with no thread and command "c1", the PNG "a.png" as "c1-0" and the file "n.txt" as "c1-1"
- **AND** it sends `start_thread` "c1" for P1 with environment `local`, kind `spec`, text "", model "anthropic" / "claude-b", thinking level "low" and the attachments "c1-0" and "c1-1"
- **THEN** it gets one `command_result` "c1" with `ok` true and thread "P1:s9"
- **AND** the fake records one input equal to `newThreadStartInput` for P1, `local`, prompt "", the image "a.png" (MIME type "image/png", the PNG's bytes as base64) and then the file whose path is `new-thread/P1/n.txt` under the upload folder, provider "anthropic", model "claude-b", thinking level "low", flags `{ "some-flag": true, ...pickerFlags({ modelId: "claude-b", thinkingLevel: "low" }) }` and plan false, apart from the attachments' random ids
- **AND** that file holds the bytes of "n.txt"
- **WHEN** the phone uploads the file "m.txt" for command "c2", and sends `start_thread` "c2" for P1 with text "Hi", no model, no thinking level and the attachment "c2-0"
- **THEN** the fake records an input with provider "anthropic", model "claude-x", thinking level "high", flags `{ "some-flag": true }` and the file `new-thread/P1/m.txt`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a phone start with an image, a file, a model and a thinking level starts the thread with all of them"`

#### Scenario: A phone start with a bad model, thinking level or attachment is refused and starts nothing

- **WHEN** the phone view of the scenario above gets, each with its own id and text "Hi" for P1, a `start_thread` with the model "anthropic" / "claude-off", "openai" / "gone", "anthropic" / "nope", the thinking level "turbo", the attachment "c9-0" that was never uploaded, and the attachment "c5-0" listed twice
- **AND** one with the model "anthropic" / "claude-off" whose id "c6" has a completed file upload "c6-0" that it names
- **AND** one with text "" and no attachment, one with a model that has no provider, and one whose attachments are not a list
- **THEN** each gets one `command_result` with its id, `ok` false, a non-empty `error` and no `thread`
- **AND** the errors are "This model is not enabled on the desktop." for the three models and for "c6", "Unknown thinking level." for "turbo", "An attachment is missing. Send again." for "c9-0", "An attachment is listed twice" for the twice-listed one, and "The message is empty" for the empty text
- **AND** the fake records no start, and afterwards the upload folder holds no file
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a phone start with a bad model, thinking level or attachment is refused and starts nothing"`

### Requirement: The phone gets the open thread's intent and its changes

The phone SHALL get the open thread's intent, the same one the desktop Intent tab shows, and every change to it, also when the thread's title does not change. It SHALL get no intent when no thread is open. A long intent SHALL be cut and end with " [trimmed]", so every message still fits the phone connection's size limit.

#### Scenario: The phone gets the worker's intent and the confirmed understanding live

- **WHEN** a lifecycle task's lead L has the first message "Show the goal." and no confirmed understanding, and its designer worker is W; the phone opens W; then the task's understanding "## Goal\n\nShow it." is confirmed and L is renamed to "[Design] Intent demo"; then the phone closes the thread
- **THEN** with W open, the phone gets the intent "Show the goal." as not confirmed yet
- **AND** after the confirmation it gets one change with the understanding "## Goal\n\nShow it."
- **AND** with no thread open it gets no intent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the phone gets the worker's intent and the confirmed understanding live"`

#### Scenario: The phone follows a task state change with no title change

- **WHEN** the phone has a lifecycle task's lead L open, not confirmed yet; then the task's understanding "## Goal" is set while nothing in the thread list changes
- **THEN** the phone gets one change with the understanding "## Goal" and no thread list rows
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the phone follows a task state write that changes no title"`

#### Scenario: A long intent is cut and every message still fits

- **WHEN** the phone opens a thread, among 400 listed threads, whose understanding is 20000 bytes of "é"; and, separately, a thread whose understanding is 16384 ESC control characters, which then grows by 16384 "x" characters in front
- **THEN** every message the phone gets is at most 65519 bytes
- **AND** each intent it gets ends with " [trimmed]", keeps whole characters, and is at most 16 KiB plus the suffix as sent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a long intent is cut and every message still fits|an intent of control characters is cut by its JSON size"`

### Requirement: The desktop sends a thread's model options like its composer picker

The desktop SHALL answer a `thread_model_options_request` for a known thread with one `thread_model_options`: the models of `pickerModels` for the effective runtime of the thread's workspace, in order, and the values of `THINKING_OPTIONS`. The message SHALL fit the plaintext limit. A request for an unknown thread or with an invalid shape SHALL get no answer. Details are in design.md, decision 2.

#### Scenario: Thread model options list the desktop composer picker's models and thinking levels

- **WHEN** a phone view with a fake host gets a state where the thread "W1:s1" belongs to the workspace W1, and W1's effective runtime has the models "anthropic" / "claude-x" (available, on), "anthropic" / "claude-b" (available, on), "anthropic" / "claude-off" (available, scope off) and "openai" / "gone" (not available, on)
- **AND** the phone sends `thread_model_options_request` for "W1:s1"
- **THEN** the view sends one `thread_model_options` for "W1:s1" whose models are, in order, the provider, model id and label of each entry of `pickerModels` for W1's runtime, which are "claude-b" and "claude-x" and nothing else
- **AND** its `thinking_levels` are the values of `THINKING_OPTIONS` in order
- **WHEN** W1's runtime has 2000 available, enabled models with labels of 100 characters and the phone asks again
- **THEN** the answer has fewer than 2000 models, they are the first ones of `pickerModels` in order, and the message is at most `MAX_PLAINTEXT_BYTES` bytes
- **WHEN** the phone sends `thread_model_options_request` for "nope" and one with a number as thread
- **THEN** the view sends nothing for them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-thread-model.spec.ts -g "thread model options list the desktop composer picker's models and thinking levels"`

### Requirement: A phone model or thinking pick takes the desktop picker's path

The desktop SHALL apply a `set_model` or `set_thinking_level` through the runtime calls of the desktop composer picker. It SHALL answer `ok` true when the runtime takes the change, and `ok` false with the runtime's reason when the runtime refuses it. It SHALL refuse, with a reason and no change, what the desktop picker does not allow: a model it does not offer, an unknown level, a running thread and a read-only thread. Details are in design.md, decision 3 and tasks.md, R1.1.

#### Scenario: A phone pick changes the thread, and a pick the desktop picker would not allow changes nothing

- **WHEN** a phone view with a fake host that records each model and thinking change gets the state of the scenario above, with "W1:s1" idle
- **AND** the phone sends the command "c1" for "W1:s1" with `set_model` "anthropic" / "claude-b", and the command "c2" with `set_thinking_level` "high"
- **THEN** it gets `command_result` "c1" and "c2" with `ok` true
- **AND** the fake records the model change "anthropic" / "claude-b" and the thinking change "high", both for the session ref of "W1:s1"
- **WHEN** the phone sends for "W1:s1", each with its own id, `set_model` "anthropic" / "claude-off", "openai" / "gone" and "anthropic" / "nope", and `set_thinking_level` "turbo"
- **AND** it sends `set_model` "anthropic" / "claude-b" for a running thread of W1, and for a worker thread whose task lead is "W1:s1"
- **AND** it sends `set_model` with an empty provider, and `set_thinking_level` with no level
- **THEN** each gets one `command_result` with its id, `ok` false and a non-empty `error`
- **AND** the errors are "This model is not enabled on the desktop." for the three models, "Unknown thinking level." for "turbo", "The thread is running." for the running thread and "This thread is read-only." for the worker
- **AND** the fake records no further model or thinking change
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-thread-model.spec.ts -g "a phone pick changes the thread, and a pick the desktop picker would not allow changes nothing"`

#### Scenario: A pick the runtime refuses answers with the runtime's reason

- **WHEN** a phone command host's `setModel` and `setThinkingLevel` call a conversation owner (`createConversationOwner`) whose driver rejects `setSessionModel` with "No API key for anthropic." and `setSessionThinkingLevel` with "The model has no thinking levels."
- **AND** the phone sends, for the idle thread "W1:s1" of the scenario above, the command "c1" with `set_model` "anthropic" / "claude-b" and the command "c2" with `set_thinking_level` "high"
- **THEN** it gets `command_result` "c1" with `ok` false and the error "No API key for anthropic.", and `command_result` "c2" with `ok` false and the error "The model has no thinking levels."
- **AND** the owner's session config of "W1:s1" still has no model and no thinking level
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-thread-model.spec.ts -g "a pick the runtime refuses answers with the runtime's reason"`

### Requirement: A repeated phone start gets the first start's answer

Main SHALL remember the answer of each phone start that passed its checks and has a version 8 id (`s-` and 22 base64url characters), across phone connections, at most the 100 newest. A remembered id SHALL start nothing and get the first answer, before any other check. A repeat during the first start SHALL wait for it. A failed start SHALL give the repeat the same error. Other ids, and different ids with the same text, SHALL each start.

#### Scenario: A repeated start id starts one thread and every repeat gets its answer

- **GIVEN** each id below written as R(name) is `s-` followed by the name padded at the start with `0` to 22 characters, for example R(repeat-a) is `s-00000000000000repeat-a`
- **WHEN** the phone start handler, with a fake host whose start waits until the test releases it and then returns the session ref `P1:s9`, gets a valid `start_thread` with id R(repeat-a) for P1 with text "Hi"
- **AND** it gets the same `start_thread` with id R(repeat-a) again before the start is released
- **THEN** after the release both get `command_result` R(repeat-a) with `ok` true and `thread` "P1:s9", and the fake records one start
- **WHEN** it gets the `start_thread` with id R(repeat-a) a third time, and then one with id R(repeat-b) and the same project and text
- **THEN** the third gets `command_result` R(repeat-a) with `ok` true and `thread` "P1:s9", R(repeat-b) gets its own `ok` answer, and the fake records two starts
- **WHEN** a host whose start rejects with the error "git worktree add failed" gets a valid `start_thread` with id R(repeat-f) twice
- **THEN** both get `command_result` R(repeat-f) with `ok` false and the error "git worktree add failed", and that fake records one start
- **WHEN** the first host then gets valid starts with the 100 ids R(fill-0) to R(fill-99), then R(fill-0) again, then the failing host gets R(repeat-f) again, then the first host gets R(repeat-a) again
- **THEN** the first fake records 100 more starts for the fill ids and none for the second R(fill-0), the failing fake records a second start for R(repeat-f), and the first fake records one more for R(repeat-a), because the 100 newer ids pushed both answers out
- **WHEN** a fresh fake host gets a valid `start_thread` with id "c1" for P1 with text "First", and a second fresh fake host gets one with id "c1" for P2 with text "Second", as an older phone sends after an app restart
- **THEN** each fake records one start, and each gets its own `ok` answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a repeated start id starts one thread and every repeat gets its answer"`

#### Scenario: A start repeated on a new phone connection gets the first start's answer

- **WHEN** a `PhoneView` on the fake host of `phone-fake-host.ts`, whose start waits until the test releases it, gets a valid `start_thread` with id `s-0000000000000000view-a` for the project "ws" with text "Hi"
- **AND** that view is disposed, as on a phone disconnect, and a new `PhoneView` on the same host gets the same `start_thread`
- **WHEN** the test releases the start
- **THEN** the host records one start, and the host sent exactly one message: `command_result` `s-0000000000000000view-a` with `ok` true and `thread` "ws:started"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a start repeated on a new phone connection gets the first start's answer"`

### Requirement: The projection sends the sidebar's progress text for a workflow thread

The summary of an epic workflow thread SHALL carry `workflow_progress`: the `workflowProgress` text of the same thread in the desktop sidebar model. Every other summary SHALL have no `workflow_progress`. When the workflow changes, the next projection SHALL carry the new text.

#### Scenario: A workflow thread carries the sidebar's progress text and it follows the workflow

- **WHEN** the projection is built from a state with a workflow thread F whose workflow has four subtasks: one merged, one failed, one running with a started lead S, and one waiting, and a plain thread P
- **THEN** F's summary has `workflow_progress` "1 of 4 merged - 1 failed - 1 running", equal to F's `workflowProgress` in `buildThreadSidebarModel` of the same state
- **AND** the summaries of P and S have no `workflow_progress` key
- **WHEN** the running subtask becomes merged and the projection is built again
- **THEN** F's summary has `workflow_progress` "2 of 4 merged - 1 failed"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a workflow thread carries the sidebar's progress text"`

### Requirement: The desktop serves the backlog projects and a watched task list to the phone

The desktop SHALL answer `backlog_projects_request` with the projects that have a backlog. On `backlog_watch` with a project, it SHALL send the task list as `backlog_list` pages that fit the plaintext limit, and again with a new revision after each change, until a watch with no project or the end of the phone view. A list it cannot read SHALL reach the phone as one page with a problem. Details are in design.md, decisions 1 and 3.

#### Scenario: The phone gets the projects that have a backlog

- **WHEN** a phone view with a fake host gets a fake backlog whose repositories are "W1" "pi-gui" with a backlog, "W2" "website" without one, and "W3" with a backlog and a name of 200 characters
- **AND** the phone sends `backlog_projects_request`
- **THEN** the view sends one `backlog_projects` whose projects are "W1" "pi-gui" and "W3" with the first 120 characters of its name, in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-backlog.spec.ts -g "the phone gets the projects that have a backlog"`

#### Scenario: A watched backlog reaches the phone in pages and again after each change until the watch stops

- **WHEN** the fake backlog's repository "W1" has a backlog, and its list has the statuses "To Do" and "Done" and 300 tasks "TASK-1" to "TASK-300" in that order, each with a title of 200 characters, `isReady` false, `createdAt` "2026-12-01T00:00:00Z", no `updatedAt`, and the ordinal 300 minus its number
- **AND** "TASK-1" also has the priority "high", the type "bug", the label "ios", the milestone "v1", the dependency "TASK-2", the parent "TASK-9", `isReady` true, `createdAt` "2026-12-09T17:21:04Z" and `updatedAt` "2026-12-10T10:04:52Z"
- **AND** the phone sends `backlog_watch` for "W1"
- **THEN** the fake records a watch of "W1"
- **AND** the view sends at least two `backlog_list` pages for "W1", all with the same revision, each at most `MAX_PLAINTEXT_BYTES` bytes, each with `total` 300 and the statuses "To Do" and "Done", and each `start` equal to the number of tasks in the pages before it
- **AND** the pages hold "TASK-1" to "TASK-300" in that order
- **AND** "TASK-1" has the priority "high", the task type "bug", the labels "ios", the milestone "v1", the dependencies "TASK-2", the parent "TASK-9", `ready` true, the rank 299, `created` 1796836864 and `updated` 1796897092
- **AND** "TASK-2" has the rank 298, `created` 1796083200, `updated` 1796083200, no `ready` and no other optional field
- **WHEN** the fake reports a change
- **THEN** the view sends the list again in pages with a higher revision
- **WHEN** the phone sends `backlog_watch` with no project, and the fake reports a change
- **THEN** the fake records a watch of nothing, and the view sends no further `backlog_list`
- **WHEN** the phone sends `backlog_watch` for "W1" again, and then the view is disposed
- **THEN** the fake's last recorded watch is of nothing
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-backlog.spec.ts -g "a watched backlog reaches the phone in pages and again after each change until the watch stops"`

#### Scenario: A backlog the desktop cannot read reaches the phone as a problem

- **WHEN** the fake backlog has "W2" without a backlog, "W3" with a backlog whose list read answers `cli-missing` "Backlog.md CLI not found.", and "W4" with a backlog whose list read throws "Unknown backlog repository"
- **AND** the phone sends `backlog_watch` for "W2", then for "W3", then for "W4"
- **THEN** the view sends, in that order, one `backlog_list` for each, each with `start` 0, `total` 0, no tasks, and a higher revision than the one before
- **AND** their problems are `not_found` "This project has no backlog.", `cli_missing` "Backlog.md CLI not found." and `cli_error` "Unknown backlog repository"
- **AND** the fake records no watch of "W2"
- **WHEN** the phone sends `backlog_watch` with the number 7 as project
- **THEN** the view sends nothing for it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-backlog.spec.ts -g "a backlog the desktop cannot read reaches the phone as a problem"`

### Requirement: The desktop sends a task's text to the phone

The desktop SHALL answer a `backlog_task_request` for a project with a backlog and a valid task id with one `backlog_task_detail`: the task's dates and every text section of the desktop detail, or the problem when it cannot read the task. The message SHALL fit the plaintext limit; the longest texts are cut and end with " [trimmed]". A request with an invalid shape or task id SHALL get no answer. Details are in design.md, decision 3.

#### Scenario: The phone gets a task's text, trimmed to fit one message

- **WHEN** the fake backlog's "W1" has a backlog, and its task "TASK-1" reads with `createdAt` "2026-12-09T17:21:04Z", `updatedAt` "2026-12-10T10:04:52Z", the description "Do **it**.", the criteria "Works" (checked) and "Tested" (not checked), the plan "1. Step", the notes "Noted", the final summary "Done", one comment "Looks good" by "pi" at "2026-12-10T10:00:00Z", and the reference "src/a.ts"
- **AND** the phone sends `backlog_task_request` for "W1" "TASK-1"
- **THEN** the view sends one `backlog_task_detail` for "W1" "TASK-1" equal to the task detail with every field of design.md, decision 2
- **WHEN** "TASK-2" reads with a description of 200000 bytes and the plan "Short", and the phone asks for it
- **THEN** the answer is at most `MAX_PLAINTEXT_BYTES` bytes, its description ends with " [trimmed]", and its plan is "Short"
- **WHEN** "TASK-3" reads as `not-found` "Task TASK-3 not found.", and the phone asks for it, and for "TASK-1" of "W2", which has no backlog
- **THEN** the answers have the problems `not_found` "Task TASK-3 not found." and `not_found` "This project has no backlog."
- **WHEN** the phone sends `backlog_task_request` for "W1" "nope", and one with no project
- **THEN** the view sends nothing for them
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-backlog.spec.ts -g "the phone gets a task's text, trimmed to fit one message"`

### Requirement: Thread summaries and pills carry the sidebar's quiet mark

`projectThreads` SHALL set `quiet_mark` on a row from `quietMark(entry)`: the kind, `rolled_up` for the rolled-up source, and `wakes_at` when the mark has a wake time. It SHALL leave the field out when there is no mark. `task_threads` pills and the "Workflow" pill SHALL use the thread's own mark. Workflow subtask-lead pills SHALL use the lead's mark with its children. Thread-start rows SHALL not get the field.

#### Scenario: Only rows that show a quiet mark carry quiet_mark

- **WHEN** the desktop state holds, in one project: a thread L titled "[CI] Add search"; a thread M titled "[Merge] Add tags"; a thread R titled "[CI] Add maps" that is running; a thread Q titled "[CI] Add charts" with an open ask-user question; a workflow thread F titled "Run epic" whose workflow node TASK-9.1 has the lead S1 titled "[CI] Subtask one", in a worktree of that project; a thread P with an active interval scheduled task whose `nextRunAt` is "2026-12-24T14:30:00.000Z"; a thread P2 with a paused scheduled task; and threads P3, P4 and P5, each with an active interval scheduled task, where P3's own pause state is "paused", P4 has `turnWait` "slot", and P5 is titled "[Ready] Ship it"
- **AND** `projectThreads` runs on that state
- **THEN** L and S1 have `quiet_mark` `{"kind":"ci"}`, F has `{"kind":"ci","rolled_up":true}`, and P has `{"kind":"sleeping","wakes_at":"2026-12-24T14:30:00.000Z"}`
- **AND** in F's `workflow_threads` the S1 pill has `quiet_mark` `{"kind":"ci"}` and the F "Workflow" pill has no `quiet_mark` key
- **AND** M, R, Q, P2, P3, P4 and P5 have no `quiet_mark` key. The phone gets no pause or gate-wait facts, so the desktop resolves those marks by leaving the field out
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "only rows that show a quiet mark carry quiet_mark"`

#### Scenario: A lead row and its pills carry the babysitter's marks

- **WHEN** the desktop state holds a task worktree with the lead T titled "[Merge] Tidy it" and its babysitter child BT, and a second task worktree with the lead C titled "[CI] Ship it" and its babysitter child BC, and each babysitter has an active interval scheduled task whose `nextRunAt` is "2026-12-24T14:30:00.000Z"
- **AND** `projectThreads` runs on that state
- **THEN** T has `quiet_mark` `{"kind":"sleeping","rolled_up":true,"wakes_at":"2026-12-24T14:30:00.000Z"}`, and in T's `task_threads` the BT pill has `{"kind":"sleeping","wakes_at":"2026-12-24T14:30:00.000Z"}` and the T pill has no `quiet_mark` key
- **AND** C has `quiet_mark` `{"kind":"ci"}`, and in C's `task_threads` the C pill has `{"kind":"ci"}` and the BC pill has `{"kind":"ci","wakes_at":"2026-12-24T14:30:00.000Z"}`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a lead row and its pills carry the babysitter's marks"`

### Requirement: The desktop sends the phone the suggested base folders for New project

On `new_project_options_request` the desktop SHALL answer `new_project_options`. The first folder SHALL be the desktop form's default base folder. The other parent folders of primary projects SHALL follow, in project list order, each once. Each folder SHALL carry up to three names of projects it holds and how many it holds. Details are in design.md, decision 2.

#### Scenario: The options list the default base folder first and then the other parent folders

- **WHEN** the projects are, in order, `/a/one`, `/b/two`, `/a/three`, `/a/four`, `/a/five` and a worktree of `/a/one` at `/w/one-wt`, there is no remembered base folder, and the home folder is `/home/u`
- **THEN** the options' folders are `/a` with the names "one", "three" and "four" and the count 4, then `/b` with the name "two" and the count 1
- **WHEN** the remembered base folder is `/new`
- **THEN** the folders are `/new` with no names and the count 0, then `/a`, then `/b`
- **WHEN** the remembered base folder is `/b`
- **THEN** the folders are `/b`, then `/a`
- **WHEN** there is no project and no remembered base folder
- **THEN** the only folder is `/home/u/Projects` with no names and the count 0
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "the options list the default base folder first and then the other parent folders"`

### Requirement: A phone create runs the desktop New project path

On `create_project` the desktop SHALL run the desktop New project form's create with the phone's base folder, name and text as the description. The new project and its thread SHALL be in the phone's projection. The desktop SHALL answer `command_result` with `ok` true and the bootstrap thread's id. A repeated retry id SHALL get the first answer and SHALL NOT create again, like `start_thread`.

#### Scenario: A phone create calls the desktop create once and answers with the thread id

- **WHEN** the phone view gets `create_project` with id `s-` and 22 characters, base folder `/a`, name "my-app" and text "A todo app", and the same message again before the first create ends
- **THEN** the host's create is called once, with base folder `/a`, name "my-app" and description "A todo app"
- **AND** both get `command_result` with that id, `ok` true and thread "P9:s1", the session ref the create returned
- **WHEN** the same message comes a third time after the answer
- **THEN** it gets the same answer and the create is still called once
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "a phone create calls the desktop create once and answers with the thread id"`

#### Scenario: A phone create makes the repo, adds the project and starts the bootstrap thread

- **WHEN** the phone view's create host is `createPhoneCreateHost(createWorkspaceOwner(host))`, the way `main.ts` wires it, with a minimal fake host whose state starts with no project, and the phone sends `create_project` with base folder `<tmp>`, name "my-app" and text "A todo app"
- **THEN** `<tmp>/my-app` exists and holds a `.git` folder
- **AND** the fake driver synced the path `<tmp>/my-app`, and the state lists a primary project at the real path of `<tmp>/my-app`
- **AND** exactly one thread start was put, with environment `local`, that project as its root and the prompt "A todo app"
- **AND** the remembered base folder was set to `<tmp>`
- **AND** the answer is `command_result` with `ok` true and the thread `<project id>:<session id>` of that thread start
- **AND** `projectThreads` of the state lists a project named "my-app" and a thread with that id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "a phone create makes the repo, adds the project and starts the bootstrap thread"`

### Requirement: A refused phone create answers with the desktop's error and leaves nothing behind

A `create_project` frame that does not decode SHALL be dropped by the protocol layer, like any other message that does not decode, and gets no answer. A `create_project` that decodes but holds a bad value SHALL be answered `command_result` with `ok` false and the desktop's error text. A base folder that is not an absolute path SHALL be refused before the create runs. A refused create SHALL change nothing on disk: it SHALL remove the empty parent folders that the same create made, and only those.

#### Scenario: A non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind

- **WHEN** the host's create is the desktop's `createNewProject`, `<tmp>/taken` holds the file `keep.txt`, and the phone sends `create_project` with base folder `<tmp>` and name "taken"
- **THEN** the answer is `ok` false with the error "`<tmp>/taken` already exists and is not empty."
- **AND** `<tmp>/taken` still holds only `keep.txt` with the same content, and has no `.git`
- **WHEN** the phone sends the name "a/b", and separately the name "  "
- **THEN** each answer is `ok` false with the error "Enter a folder name, not a path.", and `<tmp>` holds only `taken`
- **WHEN** the phone sends the base folder `<tmp>/fresh/Projects`, which does not exist, and a name of 300 "x" characters
- **THEN** the answer is `ok` false with a non-empty error, `<tmp>/fresh` does not exist, and `<tmp>` holds only `taken`
- **WHEN** the phone sends the base folder "relative/dir"
- **THEN** the answer is `ok` false with the error "Pick a suggested location.", and the create is not called
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "a non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind"`

### Requirement: The phone gets the open thread's queue

The phone view SHALL send the open thread's store queue in the snapshot and in a change each time it changes, at most 8 messages. Each item SHALL carry the desktop queue's preview, cut to 2048 bytes, and its attachment count. `can_steer` SHALL follow the desktop's Steer button. `can_edit` SHALL be true only for a follow-up that is not annotated, does not start with `/` or `!`, and has at most 2048 bytes.

#### Scenario: Queued messages project with the desktop's preview, flags and caps

- **WHEN** the test projects a queue of a follow-up "Run the tests" with 2 attachments, a steer-mode "Use X", a shell command "!ls", an annotated prompt, a follow-up of 3000 bytes, and 4 more follow-ups (9 messages in all)
- **THEN** 8 items come out, in queue order
- **AND** "Run the tests" has `attachments` 2, `can_steer` true and `can_edit` true; "Use X" has `can_steer` false and `can_edit` false; "!ls" has `can_steer` false and `can_edit` false
- **AND** the annotated prompt's text equals the desktop queue's preview of it, with `can_steer` true and `can_edit` false
- **AND** the long follow-up's text is cut to 2048 bytes plus " [trimmed]", with `can_edit` false
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "queued messages project with the desktop's preview, flags and caps"`

#### Scenario: The phone view sends the open thread's queue and each change to it

- **WHEN** a test phone subscribes to thread "A", whose store queue holds "first" and "second", while thread "B" holds "other"
- **THEN** the snapshot's `queue` holds "first" and "second" and not "other"
- **AND** after "first" leaves the store queue of "A" and the store emits, the phone gets a change whose `queue` holds only "second"
- **AND** after the queue of "A" empties and the store emits, the phone gets a change with an empty `queue`
- **AND** a store emit that does not change the queue of "A" sends no `queue` field
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "the phone view sends the open thread's queue and each change to it"`

### Requirement: The phone's queue commands run the desktop's queue actions

`steer_queued` SHALL run the desktop's Steer of the message and `remove_queued` its Delete. `edit_queued` SHALL replace the text in place, keeping id, place, mode and attachments, and SHALL not touch the desktop composer or its edit. A message not in the queue SHALL get "The queued message is gone.". A Steer or edit that the item's flags do not allow, and an edit text that starts with `/` or `!`, SHALL be refused.

#### Scenario: Phone queue commands run the desktop's queue actions and leave the desktop composer alone

- **WHEN** a running thread's queue holds follow-ups "one" (with one attachment), "two", "three" and a shell command "!ls", the desktop composer of the thread holds the draft "typing" and an open desktop edit of "three", and the phone sends `edit_queued` for "one" with text "one more", `steer_queued` for "two" and `remove_queued` for "!ls"
- **THEN** each answer is `ok` true
- **AND** the driver's last queue holds, in order, "one more" with the same id and its attachment, "two" in steer mode, and "three"; "!ls" is gone
- **AND** the steer and the delete reach the driver exactly as the window's Steer and Delete of the same messages do on a second, identical conversation
- **AND** the desktop composer's draft is still "typing", and its open edit is still on "three"
- **AND** `steer_queued` for "nope" answers "The queued message is gone.", `edit_queued` for "two" (now steer mode) answers "This message cannot be edited on the phone.", and `edit_queued` for "three" with text "/compact" answers "Commands cannot be sent from the phone"; none of them changes the driver's queue
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "phone queue commands run the desktop's queue actions and leave the desktop composer alone"`

### Requirement: The phone stage follows a merged pull request

The `stage` of a projected thread summary SHALL be the lowercased stage that `shownStage` returns for the thread's title stage and its session's pull request list, so the phone shows the same pill as the desktop sidebar.

#### Scenario: A lead with a merged pull request is projected as merged

- **WHEN** the projection is built from a state with a thread titled "[Merge] Land it" whose session lists one merged pull request, and a thread titled "[Merge] Keep it" whose session lists one open pull request
- **THEN** the summary of "Land it" has stage "merged" and title "Land it"
- **AND** the summary of "Keep it" has stage "merge"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts --grep "a lead with a merged pull request is projected as merged"`

### Requirement: The phone gets the open workflow thread's board as the desktop computes it

When the open thread is a workflow thread, the phone SHALL get its board, computed by the desktop's own board function, and every change to it. Rows and attention items SHALL name a lead only when the phone lists it. Each design approval SHALL name its lead's thread and card. Other threads SHALL get no board. Long texts SHALL be cut so every message fits. Details are in design.md, Decisions 1, 2 and 4.

#### Scenario: The phone gets the workflow board as the desktop computes it, live

- **WHEN** the phone opens the workflow thread of the epic TASK-1 with concurrency 1 and the milestones "Plans" and "Checkout", whose subtasks (ID, title, ordinal, waits on, status) are: TASK-1.1 "First", 1, none, running, with the listed lead L that has an open confirm card "r1" titled "Approve design: First" with the message "Two scenarios."; TASK-1.2 "Second", 2, none, merged, whose lead is not a listed thread; TASK-1.3 "Third", 3, none, failed, with the error "Gate failed."; TASK-1.4 "Fourth", 4, TASK-1.1, waiting; TASK-1.5 "Fifth", 5, TASK-1.1 and TASK-1.3, waiting; TASK-1.6 "Sixth", 6, TASK-1.2, waiting
- **THEN** the snapshot's `workflow` has `parent_task` "TASK-1", `total` 6, `merged` 1, `needs_you` 1, `running` 0, `failed` 1, `slots` 1 and `concurrency` 1
- **AND** its attention list is TASK-1.3 `failed` without a lead, then TASK-1.1 `needs_you` with the lead L
- **AND** its steps are "Plans" with the rows TASK-1.1 (`needs_you`, "Needs you", lead L), TASK-1.2 (`done`, "Done", no lead) and TASK-1.3 (`failed`, "Failed", error "Gate failed."), and "Checkout" with `after` ["TASK-1.1"] and the rows TASK-1.4 (`waiting`, "Waiting"), TASK-1.5 (`waiting`, "Blocked: TASK-1.3 ended without a merge") and TASK-1.6 (`queued`, "Ready - queued")
- **AND** its approvals are one item with the thread L, the card "r1", the title "First" and the message "Two scenarios."
- **WHEN** another thread's title changes; then L's card "r1" closes
- **THEN** the first change has no `workflow` key
- **AND** the second change's `workflow` has TASK-1.1 as `running` "Running", the attention list TASK-1.3 only, `needs_you` 0, `running` 1 and no approvals
- **WHEN** the phone opens a thread that is not a workflow thread
- **THEN** its snapshot has no `workflow`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the phone gets the workflow board as the desktop computes it, live"`

#### Scenario: A large board is cut and every message still fits

- **WHEN** the phone opens, among 400 listed threads, a workflow thread whose intent is 20000 bytes of "é", with 37 failed subtasks that each have a 300-character title and a 5000-character error, and 3 running subtasks whose leads each have an open design approval card with a 20000-byte message
- **THEN** every message the phone gets is at most 65519 bytes
- **AND** the phone gets the intent and the board, in the snapshot or in changes with the snapshot's `seq`
- **AND** every row title in the board is at most 120 characters, every error ends with " [trimmed]" and is at most 512 bytes plus the suffix, and every approval message ends with " [trimmed]" and is at most 1024 bytes plus the suffix
- **WHEN** the phone opens a workflow thread with 1000 subtasks that each have a 120-character title
- **THEN** it gets no board, every message is at most 65519 bytes, and every listed thread still arrives
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a large board is cut and every message still fits"`

### Requirement: The phone gets decision entries from version 13

The desktop SHALL send every `pi-gui.decision` entry of an opened thread to a phone whose session version is 13 or more as a transcript entry of kind `decision`, with the type and the label saved in the entry, who decided, the subtask when there is one, and the what, why, cost and impact texts. An entry saved under the removed type `subthread_card` SHALL need version 15. For a phone at an older version it SHALL leave those entries out and send every other entry as before.

#### Scenario: Decision entries go to a phone from version 13 and are left out for older phones

- **WHEN** a transcript holds a user message, a `pi-gui.decision` entry decided by the lead for `question`, a `pi-gui.decision` entry decided by the workflow lead for `design` with the subtask "TASK-1.2 Second", and an assistant reply, and it is projected once for a phone at version 13 and once for a phone at version 12
- **THEN** at version 13 the entries are, in order, user, decision, decision and assistant; the first decision entry has the label "Other questions", `decided_by` `lead` and the four texts; the second has the label "Design and plan approval", `decided_by` `workflow_lead`, the subtask "TASK-1.2 Second" and the four texts
- **AND** at version 12 the entries are user and assistant, with the same index order and texts as before this change
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "decision entries go to a phone from version 13 and are left out for older phones"`

### Requirement: The phone reads and sets decision settings through the desktop's paths

The desktop SHALL answer `thread_decisions_request` for a thread with a Decisions control, and `project_decisions_request`, with one row per decision type, in the order of the `lead-decisions` capability, the same rows for every phone version: label, value and, for a thread, whether it is pinned. `set_decision` and `set_decision_default` SHALL call the store functions of the Decisions control and the Settings page. A command with a bad type, value, thread or project SHALL be refused.

#### Scenario: The phone reads and sets decision settings through the desktop's paths

- **WHEN** a phone view host has a project P with defaults `question` "lead" and a task lead thread T with `done` pinned to "lead", and the phone asks for T's decisions and P's decisions, sends `set_decision` for T with `design` "lead" and then with `done` `default`, sends `set_decision_default` for P with `merge` "lead", and sends `set_decision` with the type "wizard", `set_decision_default` with the value `default`, and `set_decision` for a worker thread
- **THEN** T's answer has the nine rows in order, with no `task_kind` row, with `question` "lead" not pinned and `done` "lead" pinned; P's answer has `question` "lead" and every other row at its default, none pinned
- **AND** the first two commands each call the store's thread decision function once, with (T, `design`, "lead") and (T, `done`, `default`), and the third calls the store's default function once with (P, `merge`, "lead"); each answers `command_result` ok
- **AND** the last three each answer `command_result` not ok with an error and call no store function
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "the phone reads and sets decision settings through the desktop's paths"`

### Requirement: A phone archive command archives the thread like the sidebar

A phone `command` with the `archive` action SHALL run the sidebar's Archive (`archiveSession`): it stops the thread and archives it with every thread it started and its workflow tree. It SHALL run in the window action queue, in the window that shows the thread when one does, so that window moves off the thread. It SHALL answer after the archive ends, with `ok` true or the store's error. An unknown thread SHALL get "Unknown thread" and an archived thread "The thread is archived".

#### Scenario: A phone archives a thread with the thread it started, and an unknown or archived thread is refused

- **WHEN** the desktop has a thread "Parent thread" that started a child thread, the window shows "Parent thread", a test phone is paired and subscribed, and the phone sends `archive` for "Parent thread" as command "c1"
- **THEN** the answer to "c1" is `ok` true, both threads have `archivedAt` set in the desktop state, the window's active view is the New thread screen (`activeView` "new-thread"), the sidebar's active list no longer shows "Parent thread", and the phone gets a `state_change` whose `removed_threads` holds both thread ids
- **AND** an `archive` for "Parent thread" again as "c2" answers `ok` false with "The thread is archived", and an `archive` for the thread id "nope:nope" as "c3" answers `ok` false with "Unknown thread"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone archives a thread with the thread it started and is refused an unknown or archived thread"`

### Requirement: The projection sends each task pill's provider

Each pill in a lead's `task_threads` SHALL carry `provider`: its thread's `config.provider`, or else its `modelProvider`. This is the same source the desktop pill row uses for its model mark. A pill whose thread has neither SHALL have no `provider`.

#### Scenario: Task pills carry their thread's provider

- **WHEN** the projection is built from a state with a worktree workspace W that uses OpenSpec, holding a lead thread L with `config.provider` "claude-bridge" and child links to a designer D with `config.provider` "openai" and `modelProvider` "anthropic", an implementer I with no `config` and `modelProvider` "anthropic", and a helper H with neither
- **THEN** L's `task_threads` pills have the `provider` values: L "claude-bridge", D "openai", I "anthropic"
- **AND** the pill of H has no `provider` key
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "task pills carry their thread's provider"`

### Requirement: The phone gets the merge queue and each approved task's line

The phone view SHALL send the desktop's merge queue lanes, in the sidebar's order and with its texts, in the snapshot and in a change each time they change, cut to 16384 bytes of JSON by keeping the first entries in lane order. A snapshot too big with them SHALL leave them to a change with the same `seq`. A change SHALL have no `merge_queue` field when the lanes did not change. An entry's `thread` SHALL be `<workspace id>:<session id>` of the lead. A summary SHALL carry the row's `merge_status`.

#### Scenario: The phone view sends the merge queue and each change to it

- **WHEN** a test phone subscribes while the desktop state's merge queue holds the lane "acme/widgets into jk" with lead A (`w1:a`, the head at step updating), lead B (`w1:b`, waiting) and lead E (`w1:e`, fixing CI), and the paused lane "acme/old into jk" with no tasks; the state also has a lead L (`w1:l`) that is not queued
- **THEN** the snapshot's `merge_queue` holds the widgets lane with `activity` "active" and entries A (position 1, head, `step_text` "Updating the branch"), B (position 2, not head, `step_text` "Waiting for its turn") and E (no position, `step_text` "Fixing CI"), then the old lane with `activity` "paused", `paused_text` "Paused after 3 ejects in a row" and no entries
- **AND** the summaries of A, B and E have `merge_status` "Approved for merge - updating with base", "Approved for merge - 2 of 2 in queue" and "Approved for merge - fixing CI", each equal to the row's merge status line in `buildThreadSidebarModel` of the same state, and L's summary has no `merge_status` key
- **AND** after the state changes so that A is not queued and B is the head at step updating, and the store emits, the phone gets a change whose `merge_queue` holds the widgets lane with B (position 1, head) and E, then the old lane; the change carries A without `merge_status` and B with "Approved for merge - updating with base"
- **AND** a store emit that does not change the merge queue sends no `merge_queue` field
- **AND** a second test phone that subscribes while one lane holds 200 queued leads with 120-character titles and an open card of 16384 bytes gets a `merge_queue` of at most 16384 bytes of JSON that holds the first entries of that lane in order, and every message it is handed is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-merge-queue.spec.ts -g "the phone view sends the merge queue and each change to it"`

### Requirement: The phone's merge queue commands run the desktop's actions

`leave_merge_queue` SHALL run the desktop's Leave queue for the command's thread, and `resume_merge_lane` SHALL run the desktop's Resume of the lane. A thread that is not in the queue SHALL get "This task is not in the merge queue.", and a lane that is not paused SHALL get "This lane is not paused.". A refused command SHALL change nothing.

#### Scenario: Phone merge queue commands take the desktop's paths

- **WHEN** the desktop's merge queue holds lead A (`w1:a`) and lead B (`w1:b`) in one lane and a paused lane "acme/old:jk", and the phone sends `leave_merge_queue` for `w1:b`, `resume_merge_lane` for "acme/old:jk", `leave_merge_queue` for `w1:c`, which is not queued, and `resume_merge_lane` for "acme/widgets:jk", which is not paused
- **THEN** the first two answers are `ok` true; B left the queue and the owner ran `/lifecycle-merge-queue-left removed` in B's lead exactly as for the desktop's Leave queue; and the old lane is no longer paused
- **AND** the third answer is "This task is not in the merge queue.", the fourth is "This lane is not paused.", and neither changed the queue
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-merge-queue.spec.ts -g "phone merge queue commands take the desktop's paths"`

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

### Requirement: A mirrored question record reaches the phone with its card

Before main writes a mirrored question record (the question or its outcome) into a workflow thread or an entry point, it SHALL make that thread ready the way opening it in a window does: reload its transcript if main does not listen to it yet, open it, and listen to its events. So the record reaches the phone's open transcript as soon as it is written, also when no window opened the thread since the desktop started.

#### Scenario: The phone gets the record of a subtask card raised after a restart

- **WHEN** an epic workflow thread runs TASK-1, TASK-1.2's lead is done, and a project extension opens the choice "Which store?" with the context "Pick where the data lives." and the options "Disk" and "Memory" when TASK-1.3's lead starts
- **AND** the desktop restarts with another thread selected, a Rust test phone in interactive mode pairs and subscribes with the workflow thread's id, and no window opens the workflow thread
- **AND** a workflow tick starts TASK-1.3's lead
- **THEN** within 60 seconds the phone has received a push whose `cards` hold the card "Which store?" and a push whose transcript holds a `question` entry with the text "Which store?", no outcome and one section, without a new subscribe
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the phone gets the record of a subtask card raised after a restart"`

### Requirement: The phone gets message ids in the transcript from version 16

The desktop SHALL send a user entry's message id as `message_id` to a phone on protocol version 16 or higher. An entry without an id SHALL have no `message_id`. An older phone SHALL get the same entries as before.

#### Scenario: Transcript entries carry the message id from version 16

- **WHEN** the test projects a transcript with a user message that has the message id X, a user message with no message id and an assistant message, for version 16 and for version 15
- **THEN** for version 16 the first entry has `message_id` X and the two others have no `message_id` key
- **AND** for version 15 no entry has a `message_id` key, and the entries are otherwise equal
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "transcript entries carry the message id from version 16"`

### Requirement: The phone gets the open thread's MCP waits

For a session at protocol version 17 or later, the desktop SHALL send the subscribed thread's MCP waits in the snapshot and, when they change, the whole new list in a change, empty once none is left. A session at an older version SHALL get none.

#### Scenario: A phone at version 17 gets the waits, and an older phone does not

- **WHEN** a `PhoneView` with a phone at version 17 is subscribed to thread A, A gets a wait for "srv" in the state `needs-sign-in` with the error "The user denied access", the wait gets the state `sign-in-open` with a link and a redirect address, and then the wait ends
- **THEN** the phone gets changes with `mcp_waits` equal to one wait `needs_sign_in` with that error, one wait `sign_in_open` with that link and redirect address and no error, and an empty list; and a snapshot sent while the wait is open has the same wait
- **AND** the thread's `needs_you` is true while the wait is open
- **WHEN** the same happens with a phone at version 16
- **THEN** no snapshot or change has the key `mcp_waits`, and `needs_you` is the same
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a phone from version 17 gets the MCP waits, and an older phone does not"`

### Requirement: The phone acts on an MCP wait

The desktop SHALL accept the `mcp` action for a wait that is open in the named thread, read-only threads included, and SHALL do it like the Mac's card does: sign in (as a phone sign-in), cancel the sign-in, finish the sign-in, check again and skip. For a wait that is gone it SHALL answer "This card is closed." and do nothing.

#### Scenario: Each action reaches the waiting server, and a closed wait refuses

- **WHEN** read-only helper H has the wait m1 for "srv", and the phone sends the `mcp` action for m1 with `sign_in`, `finish_sign_in` with a redirect URL, `cancel_sign_in`, `check_again` and `skip`
- **THEN** the host gets exactly these five actions in order for H and "srv", the second with that URL unchanged, and each command gets one result with `ok` true
- **AND** when the host refuses `finish_sign_in` with a text, the result has `ok` false and that text
- **WHEN** the phone sends `skip` for the unknown wait m2 in H, and for m1 in another thread
- **THEN** both get `ok` false with "This card is closed." and the host gets nothing
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "each MCP action reaches the waiting server, and a closed wait refuses"`

### Requirement: The phone's queue and transcript are of the same moment

The phone view SHALL read the open thread's queue when the transcript for the same update is ready, not before.

#### Scenario: A message delivered while the transcript loads is not sent to the phone as queued

- **WHEN** a test phone subscribes to thread "A", whose queue holds "first", and "first" leaves the queue and enters the transcript while the phone view waits for the transcript
- **THEN** the snapshot the phone gets has "first" in the transcript, and has no queued message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "a message delivered while the transcript loads is not sent to the phone as queued"`

### Requirement: A phone edit that comes after the delivery is refused

`edit_queued` SHALL name the edited message in its queue change. When the driver refuses the change because the message is delivered, the phone SHALL get `ok` false with "The queued message is gone.", and the transcript entry SHALL stay as it was. This SHALL also hold while the app's own queue still has the message.

#### Scenario: A phone edit of a delivered message is refused

- **GIVEN** a running thread whose queue in main still holds "one" and "two", whose transcript has the entry "one", and a fake driver that has delivered "one": it refuses a queue change that names "one" as the edited message with "The queued message is gone.", and accepts any other queue change
- **WHEN** the phone sends `edit_queued` for "one" with the text "changed"
- **THEN** the `command_result` has `ok` false with the error "The queued message is gone."
- **AND** the driver got one queue change, with the id of "one" as `editedMessageId`
- **AND** the transcript entry still has the text "one"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "a phone edit of a delivered message is refused"`

### Requirement: A phone from version 18 gets a phone-sized copy of a still image

To a phone at protocol version 18 or later, a desktop on macOS SHALL send a still image as a HEIC copy whose short side is at most 1320 pixels, never enlarged, with its orientation and transparency kept. It SHALL send the original when the original is animated, fits one page, or is not larger than the copy, when the copy fails or takes over 10 seconds, and on every other platform.

#### Scenario: Still images go as smaller copies and animated images go unchanged

- **WHEN** a phone at version 18 fetches these files that the open thread names: a 3024 by 1898 PNG of text and shapes over 100 KB, a 2000 by 1500 JPEG with EXIF orientation 6 over 100 KB, an 800 by 600 PNG over 100 KB with transparent pixels, a GIF, an animated WebP and an animated PNG of over 100 KB each, a 20000-byte PNG, and a 1800 by 1200 JPEG of noise saved at quality 5, whose copy is larger than it
- **THEN** on macOS the first three are HEIC files smaller than their originals: the first is 2103 by 1320, the second has a short side of 1320 and orientation 6, and the third is 800 by 600 and has transparency
- **AND** the other five are byte for byte the originals, and on another platform all eight are
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-image-copy.spec.ts -g "still images go as smaller copies and animated images go unchanged"`

### Requirement: A phone from version 18 gets a large image only when it asks for it

To a phone at protocol version 18 or later, an image with more than 4194304 bytes to send SHALL be answered with one empty page and its `total`, unless the request has `large`. With `large` the desktop SHALL send it in pages, reading only the bytes of each page. Every page of an image except the last SHALL hold the same number of bytes.

#### Scenario: A large image sends its size first and its pages when asked

- **WHEN** a phone at version 18 asks, from offset 0 and without `large`, for a 5000000-byte GIF and for a 3 GiB sparse file that starts with a GIF signature, both named by the open thread
- **THEN** each answer is one `image_page` at offset 0 with empty data and that file's size as `total`
- **WHEN** it asks for the 5000000-byte GIF with `large` from offset 0 and from each next offset, and for one page of the sparse file with `large` at offset 3000000000
- **THEN** the pages of the first join to its bytes and all but the last hold the same number of bytes, and the sparse file's page arrives within 2 seconds
- **WHEN** it asks with `large` for a 5000000-byte GIF that the thread does not name
- **THEN** it gets `image_missing`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-images.spec.ts -g "a large image sends its size first and its pages when asked"`

### Requirement: Image pages are paced and do not hold up other messages

The desktop SHALL answer the requests for one image in the order they came. It SHALL send at most 32 image pages at once and then at most 30 a second. Other messages SHALL NOT wait for image pages.

#### Scenario: Forty page requests are answered in order while a state change goes out at once

- **WHEN** a phone at version 18 sends 40 requests for 40 pages of one image at once, on a controlled clock, and the open thread changes right after the first answers went out
- **THEN** 32 pages go out at once, in the order asked, the state change goes out before the other 8, and those 8 go out in order at most 30 a second
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-images.spec.ts -g "forty page requests are answered in order while a state change goes out at once"`
