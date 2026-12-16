## ADDED Requirements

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
- **AND** after the phone subscribes to another thread whose transcript read is held, a `section_request` for T's record gets no answer
- **WHEN** the card closes and the record gets the outcome "Confirm"
- **THEN** the next `state_change` holds `cards` as an empty list, the entry with the outcome "Confirm", and T with `needs_you` false
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a card opens, its sections page in full and it closes, in numbered changes"`

### Requirement: The phone answers a card through the window's path

An `answer` (an option index, a text, or both) and a `dismiss` SHALL go to the card's thread through the same functions as the window's card answer and its Dismiss or Cancel. Unlike send, steer and queue, answer text may start with `/` or `!`. An invalid answer SHALL get `ok` false and change nothing. An answer or dismiss SHALL get `ok` true only when the card is closed after it.

#### Scenario: A card answer from the phone takes the window's path

- **WHEN** two fake conversation hosts that record every driver call each hold an idle thread with the open choice "Which database?" (options "Postgres" and "SQLite", taking no note) and a running thread with the open confirmation "Approve design: Kept", and on the first host the phone command handler gets, for fresh cards each time: `answer` option 1; `answer` option 1 with text "keep it small"; `answer` with text "neither" alone; `dismiss`; on the confirmation `answer` option 0 with text "/rename it"; and `dismiss` on the confirmation
- **AND** on the second host the window's `answerQuestionCard` gets the option "SQLite"; "SQLite" with "keep it small"; "neither" alone; the window's Dismiss (`closeQuestionCard`) gets `cancelled`; `answerQuestionCard` gets "Confirm" with "/rename it"; and the window's Cancel (`closeQuestionCard`) gets `confirmed` false
- **AND** then the phone handler gets `answer` with no option and the text "   ", option 2, option -1, option 1.5, option "1", a number as text, an empty card id, a card of an unknown thread, a card of an archived thread, and a card that is already closed
- **THEN** each of the first six gets `ok` true, and the two hosts record the same driver calls in the same order
- **AND** each command of the last list gets `ok` false with a non-empty error, the closed card's error is "This card is already closed.", and the first host records no further driver call
- **AND** on a card whose one option is 66000 bytes, after the phone picks it, a second phone answer gets `ok` false with an error that starts with "Answered on the phone: ", in a `command_result` of at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a card answer from the phone takes the window's path"`

## MODIFIED Requirements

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

Every message main hands to the bridge for the phone SHALL be at most 65519 bytes as UTF-8 JSON. Titles SHALL be cut to 120 characters; the thread list to 100 threads and 32768 bytes with its projects; an entry text over 8192 bytes to a whole character ending with ` [trimmed]`; a card heading to 500 characters; card options and question labels to 200 characters; a card to 16384 bytes, keeping its first options. Pages SHALL shrink to fit; a change that does not fit SHALL go as a snapshot.

#### Scenario: Every message fits the plaintext limit

- **WHEN** a phone view gets a state with 150 threads whose titles are 200 four-byte characters, opens a thread with 60 entries of 20000 bytes each, the open thread's entries are all replaced by 60 new entries of 20000 bytes, and the phone pages back to `start` 0
- **AND** a second phone view gets a state with 150 threads titled "T0" to "T149"
- **AND** a third phone view opens a thread with an open choice whose title's first line, subtask title and 100 options are each 600 four-byte characters, and 60 question records answered with an option, whose option, subtask title and 10 tab labels are each 600 four-byte characters
- **THEN** every listed title of the first view has 120 characters, and the JSON of its snapshot's projects and threads is at most 32768 bytes
- **AND** the second view's snapshot lists exactly the 100 most recent threads
- **AND** every entry text is its source's first bytes up to 8192, ending on a whole character, followed by ` [trimmed]`
- **AND** the message sent for the replaced entries is a `state_snapshot`
- **AND** the third view's card has a heading of 500 characters, options of 200 characters that are the first options in order, and JSON of at most 16384 bytes, and every outcome, subtask label and section label of its entries has 200 characters
- **AND** every message each view hands to the sender is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "every message fits the plaintext limit"`
