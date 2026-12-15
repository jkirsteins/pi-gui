# desktop-remote-api Specification

## Purpose

What main sends to the paired phone and accepts from it: one phone view per connection that answers every `subscribe` with a snapshot and then numbered, batched changes, a projection of projects, threads and the open thread's transcript, a limit that keeps every message within the protocol's plaintext size, checked send, steer, queue and stop commands, and the "Sent from phone" mark kept in the thread's session file. The desktop types these messages only with the types generated from the protocol crate.

## Requirements

### Requirement: The phone gets a snapshot for every subscribe and numbered changes after it

Main SHALL serve one phone view per phone connection. Every `subscribe` SHALL be followed by a full `state_snapshot` built after it; subscribes that come while a push waits share one snapshot. Then main SHALL send `state_change` messages with only what changed. Each push's `seq` SHALL be one higher than the last, and a change's `base` SHALL be the `seq` before it. Pushes SHALL be batched like window pushes: at most one per 50 ms, none when nothing changed.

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

The projection SHALL come from the sidebar's model, `buildThreadSidebarModel(state)`. Each thread of its `recencyOrder` SHALL become a `ThreadSummary` with id `<workspaceId>:<sessionId>`, its folder as project, the title, lower-case stage and backlog task as `splitStageTitle` splits them, its status, and `needs_you` equal to the sidebar's waiting indicator. Projects SHALL be the folders that have a listed thread. Nothing else SHALL be projected.

#### Scenario: The projection lists projects and threads with the MVP fields

- **WHEN** the projection is built from a state with primary workspaces P1 and P2 in the sidebar order P2, P1, a worktree of P1 with one thread, a workspace P3 whose only thread is archived, and threads titled "[Review] TASK-360.5: Remote API", "Plain" and "[Done] TASK-9: Old", one running thread, one failed thread, one archived thread, one thread with an open select card, one thread whose child thread (by `childThreadLinks`) has an open card, a Done thread with an open card, and a workflow whose lead thread has an open approval card
- **THEN** the projects are P2 then P1, with their names, and P3 is not listed
- **AND** the worktree's thread has P1's id as `project_id`
- **AND** the threads are in the sidebar's recency order, the archived thread is not listed, and "[Review] TASK-360.5: Remote API" has title "Remote API", stage "review" and backlog task "TASK-360.5", "Plain" has neither stage nor backlog task, and the statuses are "running", "failed" and "idle" as in the state
- **AND** for every listed thread `needs_you` equals `threadIndicator(row) === "waiting"` for that thread's row, nested or not, in `buildThreadSidebarModel(state)`
- **AND** `needs_you` is true for the thread with the card, for the parent of the child with the card and for the workflow thread, and false for the Done thread and for the lead thread
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the projection lists projects and threads with the mvp fields"`

### Requirement: The phone opens a thread and pages its transcript without changing any window

A `subscribe` with a listed `thread` SHALL open it on the phone: the snapshot holds its newest page, changes hold its changed entries. Entries SHALL be user and assistant messages (text only) and tool rows (their label), numbered from 0. A page SHALL hold at most 50 entries; `page_request` gets the entries before `before`. An unreadable transcript SHALL leave it out of the push; its return SHALL come as a snapshot. Opening or paging SHALL NOT change any window's selection or view.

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

Every message main hands to the bridge for the phone SHALL be at most 65519 bytes as UTF-8 JSON. Titles SHALL be cut to 120 characters. The thread list SHALL hold at most 100 threads and at most 32768 bytes with its projects. An entry text over 8192 bytes SHALL be cut to a whole character and end with ` [trimmed]`. Pages SHALL shrink to fit, and a change that does not fit SHALL be sent as a snapshot.

#### Scenario: Every message fits the plaintext limit

- **WHEN** a phone view gets a state with 150 threads whose titles are 200 four-byte characters, opens a thread with 60 entries of 20000 bytes each, the open thread's entries are all replaced by 60 new entries of 20000 bytes, and the phone pages back to `start` 0
- **AND** a second phone view gets a state with 150 threads titled "T0" to "T149"
- **THEN** every listed title of the first view has 120 characters, and the JSON of its snapshot's projects and threads is at most 32768 bytes
- **AND** the second view's snapshot lists exactly the 100 most recent threads
- **AND** every entry text is its source's first bytes up to 8192, ending on a whole character, followed by ` [trimmed]`
- **AND** the message sent for the replaced entries is a `state_snapshot`
- **AND** every message the view hands to the sender is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "every message fits the plaintext limit"`

### Requirement: Phone commands are checked like window requests

A frame that does not decode as a protocol `Message` closes the session in the bridge, as the protocol says. Main SHALL check each `command` with validators in `request-validation.ts` and answer each whose id has 1 to 128 characters with one `command_result`. An empty, unknown or archived thread, empty text, or text starting with `/` or `!` SHALL get `ok` false and change nothing. Send, steer and queue SHALL go to the thread like a composer submit, stop like Stop, never touching the composer.

#### Scenario: Phone commands are checked and an invalid one changes nothing

- **WHEN** the phone command handler, with a fake conversation that records calls, gets `send` "hi" for an idle thread, `steer` "s" and `queue` "q" for a running thread and `stop` for that running thread
- **AND** then commands with an empty thread, an unknown thread id, an archived thread, the texts "" and "   ", the texts "/compact" and "!ls", an unknown action type, a number as text, a `stop` with an empty thread and an id of 128 four-byte characters, a command with no id and a `stop` with an id of 129 characters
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
