# composer-send Specification

## Purpose

TBD - created by archiving change fix-reply-during-open-question. Update Purpose after archive.

## Requirements

### Requirement: A message sent while pi is busy is queued

The system SHALL queue a message the user sends from the composer while pi still runs the thread's turn, also when the app shows the thread as idle. The message SHALL be handled like a message to a running thread: it waits as a follow-up, or, when the thread has an open question, it closes the question and steers the turn. The user SHALL NOT see the error "Session is already streaming".

#### Scenario: Reply while the app shows the thread idle

- **WHEN** a thread's turn runs a tool that waits on a choice shown as a card, the app is then told that the thread is idle while pi still runs the turn, and the user types a reply in the composer and sends it
- **THEN** no error is shown, the card closes, and the reply shows in the thread at once and not as a queued message
- **AND** the model's next request holds the tool's result followed by the reply, and the composer and the thread's saved draft are empty
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-reply.spec.ts -g "a reply answers the question when the app shows the thread idle"`

### Requirement: A failed send keeps its text and its error

When main refuses or fails a message the user sent from the composer, the composer SHALL show the sent text again and the error SHALL be shown, also when main answers later than the composer's draft-save delay. Sending SHALL NOT save the cleared composer as the thread's draft. Main SHALL clear the thread's saved draft when it accepts the message.

#### Scenario: A slow send that fails

- **WHEN** the user types `/name` with no title, waits until main has saved it as the thread's draft, and sends it, and main answers the send one second after it has handled it
- **THEN** after the answer the composer shows `/name`, the error "Add a thread title after /name." is shown, and main's saved draft is `/name`
- **AND** the window sent no draft save of an empty composer after the send
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts -g "a slow send that fails keeps its text and its error"`
