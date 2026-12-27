# message-ids Specification

## Purpose

A message the user sends has one id that its queue entry and transcript entry share on the desktop and the phone, so it can be matched without comparing text and a repeat is not sent again.

## Requirements

### Requirement: A message has one id in the queue and in the transcript

A message the user sends in an open thread (send, steer or queue, on the desktop or on the phone) SHALL have one id. Its queue entry and its transcript entry SHALL carry that id on both surfaces, also after the app restarts.

#### Scenario: Queued messages keep their ids into the transcript and over a restart

- **WHEN** a test phone on protocol version 16 is subscribed to thread Alpha, Alpha's reply is held, the user queues "desk queued" from the composer, and the phone sends `queue` "phone queued" with the command id `m-` and 32 times `a`
- **THEN** the window's queue and the phone's queue both hold the two messages with the same two ids, "phone queued" has the phone's id, and the id of "desk queued" is `m-` and 32 hex characters
- **WHEN** the reply is released and both messages got their replies
- **THEN** both queues are empty, and the two user entries have the same two ids as `messageId` in the window's transcript and as `message_id` in the phone's transcript
- **WHEN** the app quits and starts again with the same profile, the phone subscribes to Alpha and sends `queue` "phone queued" with the same command id again
- **THEN** both transcripts still have the two ids, the phone gets `ok` true, the model gets no new request, and Alpha has one "phone queued" entry
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "queued messages keep their ids into the transcript and over a restart"`

### Requirement: The driver matches pi's user messages by id

The driver SHALL link a user message that pi starts to a queued message by its id and never by its text. The id SHALL be saved with pi's own message in the session file. It SHALL NOT be in any request to the model.

#### Scenario: Queued messages leave the queue by id when pi changes their text

- **WHEN** a driver session with a held scripted reply has these queued messages with their own ids: a steer that is a prompt template command, a steer whose text an extension's input hook changes, a follow-up with a text file attached, and two follow-ups with the text "same"
- **AND** an extension then sends its own steer with the text "same", and the reply is released
- **THEN** `queuedMessageStarted` comes once for each of the five ids, in the order steers and then follow-ups, and each id is gone from the session's queue from that event on
- **AND** the extension's message starts no queued message, and its transcript entry has no `messageId`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "queued messages leave the queue by id when pi changes their text" packages/pi-sdk-driver/test/message-ids.test.mts`

#### Scenario: The id is saved with the message and never reaches the model

- **WHEN** a driver session gets a direct message with the id A and `sentFrom` "phone", and a direct message with the id B that an extension's `message_end` hook replaces, and both get a reply
- **AND** a new driver opens the same session file, and then forks it with "at" the second user message
- **THEN** in the first driver, the new driver and the fork, `getTranscript` returns `messageId` A and B on the two user messages, and `sentFrom` "phone" on the first only
- **AND** in the new driver `hasUserMessage` is true for A and B and false for another id
- **AND** no context given to the model's stream function has the key `clientMessageId`, also for a message sent after the reopen
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "the id is saved with the message and never reaches the model" packages/pi-sdk-driver/test/message-ids.test.mts`

### Requirement: A message id is sent once

Main SHALL send a message id of a thread to pi at most once while its first send is in progress or was accepted. A repeat SHALL get the first send's answer. A failed send SHALL free its id. Main SHALL remember at least the 100 newest accepted ids until it quits.

#### Scenario: A repeated id is sent once, and a failed send frees its id

- **GIVEN** a conversation owner with a fake driver that records its calls
- **WHEN** a message with the id A is submitted to an idle thread, the same submit comes again before the driver answers, and once more after it answered
- **THEN** the driver got one send, with the message id A, and all three submits end without an error
- **WHEN** a message with the id B is submitted twice to a running thread
- **THEN** the driver's queue holds one message, with the id B
- **WHEN** the driver rejects the send of a message with the id C, and C is then submitted again and the driver takes it
- **THEN** the first submit sets the thread's error, the driver got C two times, and the second submit ends without an error
- **WHEN** the driver answers a direct send with the id D with "Session is already streaming"
- **THEN** D is in the driver's queue once, and a repeat of D changes nothing
- **WHEN** `/name New title` is submitted twice with the id E
- **THEN** the thread is renamed once
- **WHEN** the text of A is submitted with the new id F
- **THEN** the driver gets it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/message-ids.spec.ts -g "a repeated id is sent once, and a failed send frees its id"`

#### Scenario: A repeated phone message gets the accepted answer, and an older phone still sends

- **WHEN** the phone command handler gets a `send` with a message id and one attachment, and gets it again while the attachment is being saved
- **THEN** both get `ok` true, the attachment is taken once, and the host gets one submit with that message id
- **WHEN** a new handler host, as after a restart, says that the thread already has that message, and the same command comes again
- **THEN** it gets `ok` true, its uploads are dropped, and the host gets no submit
- **WHEN** an older phone sends "one" and later "two", both with the command id `c1`
- **THEN** both get `ok` true, and the host gets both submits, with no message id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a repeated phone message gets the accepted answer, and an older phone still sends"`
