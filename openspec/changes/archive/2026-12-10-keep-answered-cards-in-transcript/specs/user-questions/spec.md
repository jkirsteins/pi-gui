## ADDED Requirements

### Requirement: A question is recorded in the thread

The system SHALL write every confirmation and choice a thread asks into that thread's session, at the point where it was asked, with its title, its options or its message. It SHALL NOT keep a confirmation's tabs in the record. When the question closes, the system SHALL add how it ended to the same record. The record SHALL stay where it was asked, SHALL be the same after the session is reopened, and SHALL NOT be part of the model's context.

#### Scenario: Recorded where it was asked and kept on reopen

- **WHEN** after a first user message, an extension asks to choose with a title whose later lines are a context, the user picks the second option, the extension asks to confirm with a message and two tabs, the user confirms, and then a second user message is sent
- **THEN** the transcript has one question record for each question, between the two user messages and in the order asked; the choice record holds the title, the options and the outcome (the second option); the confirmation record holds the title, the message and the outcome "Confirm", and no tabs; after the session is closed and opened again the transcript has the same items in the same order; and the model's context holds no text of either question
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "a question is recorded where it was asked and kept on reopen" packages/pi-sdk-driver/test/question-records.test.mts`

### Requirement: Every question card is recorded and nothing else

The system SHALL record every confirmation and choice that a thread asks through the extension UI, without code in the extension or card that asks it, and SHALL NOT record text prompts or editor prompts.

#### Scenario: Only questions are recorded

- **WHEN** a thread opens a confirmation, a choice, a text prompt and an editor prompt through the extension UI, and each is closed
- **THEN** the confirmation and the choice each have a record, the text prompt and the editor prompt have none, and the recorded requests are exactly the ones the shared question rule accepts
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "only confirmations and choices are recorded" packages/pi-sdk-driver/test/question-records.test.mts`

### Requirement: A record says how its question ended

The system SHALL give each closed question one outcome: the option the user picked, or "not answered". For a confirmation the options are "Confirm" and "Cancel", and the Cancel button counts as picking "Cancel". Every other close is "not answered": Dismiss, a typed reply, Stop, an abort by the extension, a timeout, archiving the thread, and a question still open when its session closes.

#### Scenario: Each way a question ends

- **WHEN** questions are closed by picking an option, by Confirm, by Cancel on a confirmation, by a close without an answer, by the extension aborting its own question, and by a timeout
- **THEN** their outcomes are, in order: that option, "Confirm", "Cancel", and not answered for the last three; and the extension's confirm call returns false for Cancel
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "each way a question ends has its outcome" packages/pi-sdk-driver/test/question-records.test.mts`

#### Scenario: Open when the session closes

- **WHEN** a thread with a saved conversation asks to choose, the user does not answer, the transcript is read, and then the session is closed and opened again
- **THEN** while the session is open the record has no outcome, and after it is opened again the same record reads not answered
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "a question left open when the session closes reads not answered" packages/pi-sdk-driver/test/question-records.test.mts`

### Requirement: A record is drawn collapsed and read-only

The system SHALL draw a closed question's record in the timeline where it was asked, collapsed to the question's first line and its outcome. Expanded, the record SHALL show the rest of the title and the message as formatted markdown, and every option with the chosen one marked. The record SHALL have no control that answers. While the question is still open, its record SHALL NOT be drawn.

#### Scenario: Collapsed, expanded and after relaunch

- **WHEN** a thread asks to choose between "Red" and "Blue" with a markdown context and the user picks "Blue", then asks to confirm with a markdown message and two tabs and the user clicks Cancel, then asks the same choice again and the user clicks Dismiss, and then the app is relaunched
- **THEN** no record is drawn while each card is open; after each answer the record's heading is exactly the question's first line and its outcome is exactly "Blue", then "Cancel", then "Not answered", with no body shown; expanding the first record shows the context's heading and bold text formatted and both options with only "Blue" marked as chosen; expanding the confirmation record shows its message's heading and list item formatted with no "##" or "**" left, no tabs, and "Confirm" and "Cancel" with only "Cancel" marked as chosen; no record has a button named after an option, "Confirm", "Cancel" or "Dismiss"; and after the relaunch the three records show again, collapsed, with the same outcomes
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-records.spec.ts -g "an answered question is kept in the thread, collapsed, and survives relaunch"`
