## ADDED Requirements

### Requirement: A question is recorded in the thread

The system SHALL write every confirmation and choice a thread asks into that thread's session, at the point where it was asked, with its title, message, tabs and options. When the question closes, the system SHALL add how it ended to the same record. The record SHALL stay where it was asked, SHALL be the same after the session is reopened, and SHALL NOT be part of the model's context.

#### Scenario: Recorded where it was asked and kept on reopen

- **WHEN** after a first user message, an extension asks to choose with a title whose later lines are a context, the user picks the second option, the extension asks to confirm with a message and two tabs, the user confirms, and then a second user message is sent
- **THEN** the transcript has one question record for each question, between the two user messages and in the order asked, holding the title, the options or the message and tabs, and the outcome (the second option, then "Confirm"); after the session is closed and opened again the transcript has the same records; and the model's context holds neither record
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "a question is recorded where it was asked and kept on reopen" packages/pi-sdk-driver/test/question-records.test.mts`

### Requirement: No question card can skip its record

The system SHALL decide in one shared place which host requests are question cards, and SHALL draw a request as a card only when that place says so. The runtime SHALL have one path through which a request waits for the user's answer, and that path SHALL record every request the shared place calls a question. No card SHALL need its own code to be recorded.

#### Scenario: A card cannot bypass the record

- **WHEN** a thread opens a confirmation, a choice, a text prompt and an editor prompt, and the runtime's source is checked for places where a request waits for the user's answer
- **THEN** exactly the confirmation and the choice are recorded, they are exactly the requests the shared place calls questions, and the runtime has exactly one place where a request waits for the user's answer
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "no question card can skip its record" packages/pi-sdk-driver/test/question-records.test.mts`

#### Scenario: Cards are drawn by the shared rule

- **WHEN** the app decides for a confirmation, a choice, a text prompt and an editor prompt whether each is drawn as a card or as a modal
- **THEN** each is a card exactly when the shared rule calls it a question, so the confirmation and the choice are cards and the two prompts are modals, and the app's card-or-modal code names no request kind of its own
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts -g "the card-or-modal choice follows the shared question rule"`

#### Scenario: An unclassified request kind fails the typecheck

- **WHEN** the session-driver package is typechecked once as it is, and once with a new request kind added to the host requests and not classified by the shared rule
- **THEN** the first typecheck has no errors, and the second has an error in the file that holds the shared rule
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "an unclassified request kind fails the typecheck" packages/pi-sdk-driver/test/question-records.test.mts`

### Requirement: A record says how its question ended

The system SHALL give each closed question one outcome: the option picked, "dismissed", "answered by typed reply", "closed because the run stopped", or "closed without an answer". For a confirmation the options are "Confirm" and "Cancel", and the Cancel button counts as picking "Cancel". Every close that is not a pick, a Dismiss click, a typed reply or Stop is "closed without an answer".

#### Scenario: Each way a question ends

- **WHEN** questions are closed by picking an option, by Confirm, by Cancel on a confirmation, by Dismiss on a choice, by a close for a typed reply, by a close for Stop, by a close with no reason, by the extension aborting its own question, and by a timeout
- **THEN** their outcomes are, in order: that option, "Confirm", "Cancel", dismissed, answered by typed reply, closed because the run stopped, and closed without an answer for the last three
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "each way a question ends has its outcome" packages/pi-sdk-driver/test/question-records.test.mts`

#### Scenario: Open when the session closes

- **WHEN** a thread with a saved conversation asks to choose, the user does not answer, the transcript is read, and then the session is closed and opened again
- **THEN** while the session is open the record has no outcome, and after it is opened again the same record reads "closed without an answer"
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "a question left open when the session closes reads closed without an answer" packages/pi-sdk-driver/test/question-records.test.mts`

### Requirement: The app reports why it closed a question

The system SHALL tell the runtime why it closed a question: the user clicked Dismiss or Cancel, the user typed a reply, or the user pressed Stop. Any other close the app makes, such as archiving the thread, SHALL carry no reason.

#### Scenario: Typed reply, Stop and Dismiss

- **WHEN** a running thread asks a choice and the user types a reply, the thread asks another choice in a later run and the user presses Stop, and an idle thread asks a choice and the user clicks Dismiss
- **THEN** the three records read "Answered by typed reply", "Closed because the run stopped" and "Dismissed"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-records.spec.ts -g "a record says the question was answered by a typed reply, stopped or dismissed"`

### Requirement: An agent reading the thread sees the record

The system SHALL show a closed question's record to an agent that reads the thread with `read_thread` as one line: the question's first line and its outcome. It SHALL leave out the context and the options, and SHALL leave out a record whose question is still open.

#### Scenario: read_thread shows the question and its outcome

- **WHEN** an agent reads a thread whose transcript holds a user message, a closed choice record titled "Pick a color" with a context and the outcome "Blue", a confirmation record whose outcome is "closed without an answer", and a record whose question is still open
- **THEN** the text has the line "- system: [question] Pick a color -> Blue" and a line ending in "-> Closed without an answer" for the confirmation, it does not have the context or the open question's title, and the user message is still there
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/read-thread-question.spec.ts -g "read_thread shows a question record as its first line and outcome"`

### Requirement: A record is drawn collapsed and read-only

The system SHALL draw a closed question's record in the timeline where it was asked, collapsed to the question's first line and its outcome. Expanded, the record SHALL show the rest of the title and the message as formatted markdown, or the tabs, and every option with the chosen one marked. The record SHALL have no control that answers. While the question is still open, its record SHALL NOT be drawn.

#### Scenario: Collapsed, expanded and after relaunch

- **WHEN** a thread asks to choose between "Red" and "Blue" with a markdown context and the user picks "Blue", then asks to confirm with tabs "Proposal" and "Design" and the user confirms, then asks to confirm with a markdown message and no tabs and the user clicks Cancel, and then the app is relaunched
- **THEN** no record is drawn while each card is open; after each answer the record shows only the question's first line and the outcome ("Blue", then "Confirm", then "Cancel"); expanding the choice record shows the context's heading and bold text formatted and both options with only "Blue" marked as chosen; expanding the confirmation with tabs shows the two tabs and clicking "Design" shows the design text; expanding the confirmation without tabs shows its message's heading and list item formatted, and "Confirm" and "Cancel" with only "Cancel" marked as chosen; no record has a button named after an option, "Confirm", "Cancel" or "Dismiss"; and after the relaunch the three records show again, collapsed, with the same outcomes
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-records.spec.ts -g "an answered question is kept in the thread, collapsed, and survives relaunch"`
