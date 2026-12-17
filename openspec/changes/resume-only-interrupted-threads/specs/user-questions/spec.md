## ADDED Requirements

### Requirement: A card open when pi-gui stopped is shown again

When pi-gui launches, the system SHALL show again, with no run, each question marked open in the catalog that no user message follows in its thread. The card SHALL have the request id, kind, title, options, message, tabs and `askUser` mark of its record, and SHALL be marked `restored`. The other marks SHALL be removed. A card shown again SHALL keep its mark, and its record SHALL read "Waiting for your answer", until it is answered or closed.

#### Scenario: Restored from its record, with its mark kept until it closes

- **WHEN** in a thread with a saved conversation an extension asks the choice "Old?" with the options "A" and "B", the thread then gets the user message "go on" and its run ends; the extension then asks the choice "Which database?" with the options "Postgres" and "SQLite" marked `askUser`, and the confirmation "Approve design: R" with the message "Summary" and the tabs "Proposal" and "Design"; the session is closed with all three open; and a new driver on the same files is asked to restore the three marked questions
- **THEN** the new driver emits exactly two host requests, with the request ids, kinds, titles, options, message and tabs of "Which database?" and "Approve design: R", the choice marked `askUser` and both marked `restored`; it returns those two request ids; the catalog marks exactly those two; and the transcript shows both records with no outcome and the record of "Old?" as not answered
- **AND** after that session is closed and a third driver restores the two marks, it emits the same two host requests again
- **AND** after the host closes "Which database?" without an answer and answers "Approve design: R" with Confirm, the catalog marks nothing, the transcript shows "Which database?" as not answered and "Approve design: R" as "Confirm", and the model received no request
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a card shown again comes from its record and keeps its mark until it closes" packages/pi-sdk-driver/test/restored-questions.test.mts'`

### Requirement: The answer to a card shown again goes to its thread

An answer to a card shown again (an option, Confirm or Cancel) SHALL reach its thread as one thread message from pi-gui. The message SHALL name the card's first line and the answer, and tell the agent to call the tool that asked it again with the same input. Closing the card without an answer SHALL send nothing. While the card is open, messages for its thread SHALL wait in its queue and start no run; they SHALL follow the answer.

#### Scenario: Answer after a kill, with a message waiting

- **WHEN** a thread's scripted model calls the project tool `approve_design`, which asks the confirmation "Approve design: Kept" with the tabs "Proposal" and "Design" and logs what it returned, the app's process group is killed with SIGKILL while the card is open, and the app is launched again with the same data
- **AND** the test runs `send_message_to_thread` from another thread to it with "Held note 5N", and the tool result's status is "queued"
- **AND** the user ticks "Confirm" on the card shown again and clicks the send button
- **THEN** before the click, the scripted model has received no request for the thread since the kill
- **AND** the first request for the thread after the click ends with a user message that contains "Approve design: Kept" and "Confirm", and the thread's transcript shows a `thread-message-row` element whose `message-project-origin` element reads "From pi-gui"
- **AND** the model calls `approve_design` again, no card "Approve design: Kept" is shown, the tool's log holds exactly one entry, approved, and the next request holds the tool result "approved"
- **AND** "Held note 5N" reaches the model after the message from pi-gui, exactly once in the thread's requests
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/restart-resume.spec.ts -g "the answer to a card shown again reaches its thread as a message and the same card asked again takes it"`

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

**Reason**: Sending every waiting thread a message at launch started an agent run in each of them on every restart. Leads re-ran their gates and stacked duplicate cards. The card is now shown again with no run, and its answer reaches the thread (see "A card open when pi-gui stopped is shown again and its answer goes to its thread").

**Migration**: None for users. `apps/desktop/electron/conversation/cut-off-questions.ts`, `apps/desktop/tests/core/reask-after-restart.spec.ts` and `apps/desktop/tests/unit/cut-off-questions.spec.ts` are deleted. The rule for which marked question comes back (no user message after it) moves into the driver.
