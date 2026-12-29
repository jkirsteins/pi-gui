## ADDED Requirements

### Requirement: A card open when pi-gui stopped is shown again

At launch, the system SHALL show again, with no run and no message, each question marked open in the catalog that no user message follows in its thread. The card SHALL have the request id, content, `askUser` mark and `decisionType` of its record, and be marked `restored`. Other marks SHALL be removed. Its record SHALL read "Waiting for your answer" until it is answered or closed. Its mark SHALL stay until it is closed without an answer or its answer is in the thread.

#### Scenario: Restored from its record, with its mark kept until it closes

- **WHEN** in a thread with a saved conversation an extension asks the choice "Old?" with the options "A" and "B", the thread then gets the user message "go on" and its run ends; the extension then asks the choice "Which database?" with the options "Postgres" and "SQLite", marked `askUser` and with `decisionType` "question", and the confirmation "Approve design: R" with the message "Summary", the tabs "Proposal" and "Design" and `decisionType` "design"; the session is closed with all three open; and a new driver on the same files is asked to restore the three marked questions
- **THEN** the new driver emits exactly two host requests, with the request ids, kinds, titles, options, message, tabs and `decisionType` of "Which database?" and "Approve design: R", the choice marked `askUser` and both marked `restored`; it returns those two request ids; the catalog marks exactly those two; and the transcript shows both records with no outcome and the record of "Old?" as not answered
- **AND** after that session is closed and a third driver restores the two marks, it emits the same two host requests again
- **AND** after the host closes "Which database?" without an answer and answers "Approve design: R" with Confirm, the model receives exactly one request, whose last message contains "Approve design: R" and "Confirm"; after that run ends, the catalog marks nothing, and the transcript shows "Which database?" as not answered and "Approve design: R" as "Confirm"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a card shown again comes from its record and keeps its mark until it closes" packages/pi-sdk-driver/test/restored-questions.test.mts'`

### Requirement: The answer to a card shown again goes to its thread

An answer to a card shown again (an option, Confirm or Cancel) SHALL reach its thread as one thread message from pi-gui that names the card and the answer, and tells the agent to call again any tool other than `ask_user` that asked it. A close without an answer SHALL send nothing.

#### Scenario: Killed with a card open, launched twice, then answered

- **WHEN** thread "Approve" runs the project tool `approve_design`, which asks the confirmation "Approve design: Kept" with the tabs "Proposal" and "Design" and logs what it returned; thread "Other" has one finished exchange; and the app's process group is killed with SIGKILL and the app is launched again with the same data, with no user input
- **THEN** with "Approve" selected, the card "Approve design: Kept" is shown, its sidebar row has `data-sidebar-indicator="waiting"`, its transcript has exactly one question record for it, showing "Waiting for your answer", and no `thread-message-row` element
- **AND** after the user sends "say barrier" in "Other" and its reply "said: barrier" shows, the scripted model has received no request for "Approve" since the kill
- **AND** when the app is then asked to quit, it shows no quit prompt and exits with code 0; after it is launched again with the same data, "Approve" shows exactly one card "Approve design: Kept" and exactly one question record for it, and after a second "say barrier" in "Other" is answered, the model has still received no request for "Approve" since the kill
- **AND** after the test runs `send_message_to_thread` from "Other" to "Approve" with "Held note 5N", whose tool result's status is "queued", and the user ticks "Confirm" on the card and clicks the send button, the next request for "Approve" ends with a message that contains "Approve design: Kept" and "Confirm", and the transcript shows a `thread-message-row` element whose `message-project-origin` element reads "From the app"
- **AND** the model calls `approve_design` again, no card "Approve design: Kept" is shown, the tool's log holds exactly one entry, approved, and the next request holds the tool result "approved"
- **AND** "Held note 5N" is in the requests for "Approve" after the message from the app, exactly once
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/restored-cards.spec.ts -g "a card open at a kill comes back on each launch with no run, and its answer reaches the thread"`

### Requirement: Only the user's own message passes a card shown again

While a card shown again is open, messages for its thread that are not the user's own SHALL wait in its queue and start no run. The user's own message, from the window or the phone, SHALL be a reply as for a live card: it closes the card without an answer and reaches the thread.

#### Scenario: The user's own phone message closes a card shown again as a reply

- **WHEN** a fake conversation host holds an idle thread with an open choice marked `restored` and a pending question, and the phone sends the message "use files" to that thread
- **THEN** the phone message is taken, the host recorded one queue write that holds "use files" and one response that closes the card without an answer, and no direct send
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/message-ids.spec.ts -g "a phone message to an idle thread with a card shown again closes the card as a reply"`

### Requirement: The answer goes first and is kept until it is in the thread

The answer message SHALL go first in the thread's queue, before every message that waited behind the card. The card's mark SHALL stay until the answer message is in the thread. An answer not yet in the thread at a launch SHALL be queued again, once.

#### Scenario: The answer goes before held messages and is not lost before it reaches the thread

- **WHEN** a driver restores the marked confirmation "Approve design: R", its start gate holds every queued start, the app queues the thread message "Held 2H" for the thread, and the host answers the card with Confirm
- **THEN** the driver's queue holds the answer message first and "Held 2H" second, and the catalog still marks "Approve design: R"
- **AND** after the session is closed with both still queued, a new driver whose gate lets starts through is asked to restore the mark: it emits no host request, returns the id, and its queue holds exactly one answer message for "Approve design: R"
- **AND** after the app queues "Held 2H" again, the model's first request ends with the answer message and holds no "Held 2H", a later request holds "Held 2H" once, and the catalog then marks nothing
- **AND** a third driver asked to restore the same request id emits no host request, queues nothing and returns no id
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "the answer to a card shown again goes first and is queued again until it is in the thread" packages/pi-sdk-driver/test/restored-questions.test.mts'`

### Requirement: The same card asked again takes the answer once

When an extension asks a card with the same kind, title, options, message and tabs as a card shown again that the user answered, and no such card was asked in the thread since that answer, the driver SHALL answer it at once with that answer, record it with that outcome, and not show it or mark it open. Each answer SHALL answer at most one card. A card shown again that was closed without an answer SHALL answer nothing.

#### Scenario: One identical card takes the answer, others are shown

- **WHEN** a driver restores the marked choice "Which database?" with the options "Postgres" and "SQLite" and the marked confirmation "Approve design: R" with the message "Summary" and the tabs "Proposal" and "Design", and the host closes the choice without an answer and answers the confirmation with Confirm
- **AND** the extension then asks "Which database?" again, and "Approve design: R" with the text of the "Design" tab changed, and the host closes both without an answer
- **AND** the extension then asks "Approve design: R" with the first tabs twice
- **THEN** the second "Which database?" and the changed "Approve design: R" each emit a host request
- **AND** the first "Approve design: R" with the first tabs returns true with no host request, is recorded with the outcome "Confirm", and is not marked open; the second emits a host request
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "the same card asked again takes the answer given to the card shown again once" packages/pi-sdk-driver/test/restored-questions.test.mts'`

## REMOVED Requirements

### Requirement: A question cut off by pi-gui stopping is asked again after launch

**Reason**: Sending every waiting thread a message at launch started an agent run in each of them on every restart. Leads re-ran their gates and stacked duplicate cards. The card is now shown again with no run, and its answer reaches the thread (see "A card open when pi-gui stopped is shown again" and "The answer to a card shown again goes to its thread").

**Migration**: None for users. `cutOffQuestions` and `cutOffQuestionsNotice` in `apps/desktop/electron/conversation/cut-off-questions.ts` and their unit tests are deleted. `apps/desktop/tests/core/reask-after-restart.spec.ts` is deleted. The rule for which marked question comes back (no user message after it) moves into the driver.
