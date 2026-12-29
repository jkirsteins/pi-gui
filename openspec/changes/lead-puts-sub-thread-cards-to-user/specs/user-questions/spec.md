## ADDED Requirements

### Requirement: A choice card can name the subtask and the thread it is about

The driver SHALL let the sender of a choice card give it a subtask (ID and title) and the label of a thread. The card and its record SHALL carry both, while the card is open, when it closes and after the session is opened again. A card with neither SHALL carry neither.

#### Scenario: A card that names the thread it is about keeps its labels on reopen

- **WHEN** after a first user message in a thread, an extension opens the choice "Approve design: A" with the options "Approve" and "Send back", the subtask "TASK-1.2" "Second" and the label "Reviewer", the user picks "Approve", and then the session is closed and opened again
- **THEN** while the session is open and after it is opened again, the transcript holds exactly one question record, with that title and those options, the subtask "TASK-1.2" "Second", the label "Reviewer" and the outcome "Approve"
- **AND** after the answer the catalog marks no question open for the thread
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "a card that names the thread it is about keeps its labels on reopen" packages/pi-sdk-driver/test/question-records.test.mts'`

## MODIFIED Requirements

### Requirement: A record says how its question ended

The system SHALL give each closed question one outcome: the option the user picked, "answered in text", or "not answered". For a confirmation the options are "Confirm" and "Cancel", and the Cancel button counts as picking "Cancel". A reply the user typed that closes the question with no pick is "answered in text", and its record reads "Answered in text". Every other close is "not answered": Dismiss, Stop, an abort by the extension, a timeout, archiving the thread, and a question still open when its session closes.

#### Scenario: Each way a question ends

- **WHEN** questions are closed by picking an option, by Confirm, by Cancel on a confirmation, by a close without an answer, by a reply in text on a card that names a subtask and a thread, by the extension aborting its own question, and by a timeout
- **THEN** their outcomes are, in order: that option, "Confirm", "Cancel", not answered, answered in text, and not answered for the last two; the record of the card with the reply keeps the subtask and the thread it names, live and after a reload; and the extension's confirm call returns false for Cancel
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "each way a question ends has its outcome" packages/pi-sdk-driver/test/question-records.test.mts`

#### Scenario: Open when the session closes

- **WHEN** a thread with a saved conversation asks to choose, the user does not answer, the transcript is read, and then the session is closed and opened again
- **THEN** while the session is open the record has no outcome, and after it is opened again the same record reads not answered
- **Verified by:** `pnpm --filter @pi-gui/session-driver run build && pnpm --filter @pi-gui/pi-sdk-driver run build && node --test --test-name-pattern "a question left open when the session closes reads not answered" packages/pi-sdk-driver/test/question-records.test.mts`

### Requirement: The first answer to a card wins

Main SHALL let only the first answer to an open question card act, from a window (Send, a quick answer, Dismiss or Cancel) or from the phone. The first answer SHALL claim the card before anything is delivered. A later answer SHALL change nothing. A window answer that loses SHALL act as an answer to a closed card does today. A phone answer that loses SHALL get `ok` false with a message that names the winner. An answer that leaves the card open SHALL give the claim back.

#### Scenario: The first answer wins and a later one changes nothing

- **WHEN** a fake conversation host that records every driver call holds a running thread with the open choice "Which database?" with the options "Postgres" and "SQLite", the phone answers "Postgres" with the text "phone text" and its queue write is held, and while it is held the window sends "SQLite" with the text "desk text", the window clicks Dismiss, and the phone answers option 1; then the write is released
- **THEN** the window's send fails with "This question was closed before your answer reached it. Your message was not sent.", its Dismiss changes nothing, the second phone answer gets `ok` false with "Answered on the phone: Postgres", and the first gets `ok` true
- **AND** the host recorded exactly one queue write, "phone text", and one response, the value "Postgres"
- **WHEN** after that the window sends the option "SQLite" alone and the phone answers option 1
- **THEN** the window's send records no driver call and the phone gets `ok` false with "Answered on the phone: Postgres"
- **WHEN** on a new card of an idle thread the window sends "SQLite" while the runtime's response is held, and the phone answers option 0 and then dismisses
- **THEN** both phone commands get `ok` false with "Answered on the desktop: SQLite", and the host recorded one response, the value "SQLite"
- **WHEN** on a new card of the running thread the window sends the text "neither" alone while its queue write is held, and the phone answers option 0
- **THEN** the phone gets `ok` false with "Answered on the desktop in text."
- **WHEN** on a new card the phone answers option 0 with a text whose queue write the driver refuses with "the driver refused it"
- **THEN** the phone gets `ok` false with "the driver refused it", the card is still open, and a window send of "SQLite" then answers it
- **WHEN** a card is closed by Stop and the phone then answers it
- **THEN** the phone gets `ok` false with "This card is already closed."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/card-answer-race.spec.ts -g "the first answer wins and a later one changes nothing"`

## REMOVED Requirements

### Requirement: A question can be recorded in another thread

**Reason**: pi-gui no longer copies a question into a thread that did not ask it, so nothing writes such a record. Records written before are still read and shown, with their subtask.

**Migration**: See "A choice card can name the subtask and the thread it is about".
