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

### Requirement: A send is pending until main takes the message

A send SHALL count as pending from the click or Enter until main answers it, or, for a send to a thread that was not running when the send started, until the thread shows as running, whichever comes first. While pending, the Send button SHALL be disabled with `aria-busy="true"` and show the status "Sending..." after 150 ms. A second Send or Enter on that thread SHALL then run nothing and SHALL leave the composer's text, attachments and annotations as they are.

#### Scenario: A held send shows progress and a second send runs nothing

- **WHEN** main's draft-save handler is held (so main's saved draft for the thread stays empty), main's send handler is held, the user types "first message" and double-clicks "Send message", then types "second message" and presses Enter; then the send handler is released; then the first send's turn ends and main answers that send
- **THEN** main's send handler has been called exactly once
- **AND** the "Send message" button is disabled, has `aria-busy="true"` and shows a status whose name starts with "Sending"
- **AND** the composer still shows "second message"
- **AND** after the handler is released the "first message" shows in the thread and no status whose name starts with "Sending" is shown
- **AND** after main has answered the first send, the composer still shows "second message"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a held send shows progress and a second send runs nothing"`

### Requirement: A double click on Send never stops the run

The second click of a double click on the Send/Stop button SHALL NOT stop a run, also when the button turned into "Stop run" between the two clicks. A single click on "Stop run" SHALL stop the run as before.

#### Scenario: A send stops being pending once the thread runs, and a double click does not stop it

- **WHEN** main's send handler is held, the user sends a message to an idle thread, the handler is released, and the thread then shows as running while main has not answered the send yet; then the user sends a follow-up with Enter; then the second click of a double click lands on the button; then the user clicks "Stop run" once
- **THEN** while the handler is held a status whose name starts with "Sending" is shown
- **AND** after the release and before main answers, the button is "Stop run" without `aria-busy="true"` and no status whose name starts with "Sending" is shown
- **AND** the follow-up reaches main (a second call of main's send handler) while the first send is still unanswered
- **AND** after the second click main's stop handler has not been called and the thread still shows as running
- **AND** after the single click main's stop handler has been called once and the button is "Send message"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a send stops being pending once the thread runs, and a double click does not stop it"`

### Requirement: A failed send shows its error under the composer

When a send fails, the composer SHALL show the sent text again under the existing rules, and an alert with the error, without Electron's "Error invoking remote method" prefix and with a Dismiss button, SHALL show in the alert area directly under the composer. This SHALL also hold when the failure comes after the thread already showed as running.

#### Scenario: A rejected send keeps its text and shows the error under the composer

- **WHEN** main's send handler is held and set to fail with "forced send failure", the user types "keep this draft" and sends it, and the handler is released
- **THEN** the composer shows "keep this draft"
- **AND** the alert area under the composer shows an alert containing "forced send failure" and not containing "Error invoking remote method"
- **AND** clicking the alert's Dismiss button removes the alert
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a rejected send keeps its text and shows the error under the composer"`

#### Scenario: A send that fails after the thread showed running still shows its error

- **WHEN** main's send handler is held, the user sends "late failure text" to an idle thread, the handler is released, the thread shows as running, and pi then fails the send with "forced late send failure"
- **THEN** while the handler is held a status whose name starts with "Sending" is shown
- **AND** while the thread shows as running and before the failure, the button is "Stop run" and no status whose name starts with "Sending" is shown
- **AND** after the failure the composer shows "late failure text"
- **AND** the alert area under the composer shows an alert containing "forced late send failure"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a send that fails after the thread showed running still shows its error"`

### Requirement: An older failed send never keeps a newer failed send's text out

When a send fails or is rejected, its text SHALL go back into the composer if the composer is empty or holds only text that the rollback of an older send put back. It SHALL NOT replace text the user typed, and it SHALL NOT replace text that the rollback of a newer send put back.

#### Scenario: An older failed send and a newer rejected send

- **WHEN** the controlled test driver keeps a send waiting after the thread shows running, the user sends "first attempt" and the send button turns to "Stop run", main's send handler is then held and set to fail with "forced send failure", the user types "second attempt" and presses Enter, the first send then fails with "forced late send failure" and the composer shows "first attempt", and then the held send is released
- **THEN** the alert area under the composer shows "forced send failure"
- **AND** the composer shows "second attempt"
- **AND** main's saved draft for the thread becomes "second attempt"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "an older failed send and a newer rejected send"`

#### Scenario: A newer rejected send does not replace text the user retyped

- **WHEN** the steps of "An older failed send and a newer rejected send" run up to the composer showing "first attempt", the user then changes the composer text to "editing first attempt" and back to "first attempt", and then the held send is released
- **THEN** the alert area under the composer shows "forced send failure"
- **AND** after main's answer has reached the window, the composer still shows "first attempt"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a newer rejected send does not replace text the user retyped"`

### Requirement: An edit overtaken by the delivery loses no text

When a queued message or shell command starts while the user edits it, the edit SHALL end, and a late Enter SHALL send nothing and run no command. The composer SHALL show the changed text, a blank line and the draft from before the edit, or only that draft if the text is the same apart from spaces and line breaks at its ends. It SHALL keep the attachments from before the edit and those added during it, but not the delivered ones.

#### Scenario: An overtaken edit gives the drafts and attachments back

- **GIVEN** conversation owners with a fake driver, each with a running thread, the draft "earlier" with the image E, the queued message "queued" with the image Q, and an open edit of "queued"
- **WHEN** the message is delivered and the user changed nothing
- **THEN** the draft is "earlier" and the attachments are E
- **WHEN** in a second conversation the user changed the text to "changed" and added the image N before the delivery
- **THEN** the draft is "changed", a blank line and "earlier", and the attachments are N and E
- **WHEN** in a third conversation the user sends "changed", and the driver refuses the queue change with "The queued message is gone."
- **THEN** the draft and the attachments are the changed text with "earlier" below it and E, the thread has no error, the transcript entry still has the text "queued", and the driver got no other message
- **WHEN** in a fourth conversation the message was delivered, the thread is idle again, and the window sends "changed" as the edit of "queued"
- **THEN** the draft is "changed", a blank line and "earlier", and the driver got no message
- **WHEN** in a fifth conversation the user only put spaces in front of "queued" before the delivery
- **THEN** the draft is "earlier"
- **WHEN** in a sixth conversation the user sends "/name New Title" as the edit of "queued", and the message is delivered while the app waits for the session
- **THEN** the thread is not renamed, and the draft is "/name New Title", a blank line and "earlier"
- **WHEN** in a seventh conversation the queued message is the shell command "!echo hi", and it starts
- **THEN** the draft is "earlier", the attachments are E, and the transcript has no user message for the command
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/overtaken-edit.spec.ts -g "an overtaken edit gives the drafts and attachments back"`

#### Scenario: Text typed just before the delivery stays in the composer

- **WHEN** in the real app a thread's reply is held, the user queues "queued", types the draft "earlier", opens the edit of "queued", waits until the composer shows "queued", types " more", and the reply is released before the window saved the text
- **THEN** the composer shows "queued more", a blank line and "earlier", also one second later, and the edit banner is gone
- **AND** the model got "queued" once and nothing with " more"
- **WHEN** the user presses Enter
- **THEN** the text in the composer is queued as one new message
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/queued-messages.spec.ts -g "text typed just before the delivery stays in the composer"`

### Requirement: A message uses the model picked before it

Model and thinking picks of one thread SHALL apply in the order the desktop got them, from any window and from the phone. A message SHALL wait for the picks of its thread that came before it. A pick that comes after a message SHALL wait until the desktop is done with that message: its run has ended, or it was queued or refused. When such a pick fails, the message SHALL still go out, with the model the thread then has.

#### Scenario: Picks apply in order and a message waits for the picks before it

- **GIVEN** a real session with the scripted models "slow" and "fast", where reading the credentials of "slow" takes 300 ms
- **WHEN** the test picks "slow" and then "fast" without waiting
- **THEN** after both settle the session's model is "fast"
- **WHEN** the test picks "slow", sends a message and picks "fast", all without waiting
- **THEN** the message goes to "slow", and after all three settle the session's model is "fast"
- **WHEN** the test picks a model whose credentials fail and sends a message without waiting
- **THEN** the pick rejects, and the message goes to "fast"
- **Verified by:** `pnpm build:shared && node --test packages/pi-sdk-driver/test/thread-pick-order.test.mts`
