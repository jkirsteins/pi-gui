## ADDED Requirements

### Requirement: A delivered message is not shown as queued

Once pi starts a queued message, no update to the window or to the phone SHALL show that message as queued. Its transcript entry SHALL appear once, with its attachments.

#### Scenario: A queued message with an image leaves the queue when it is delivered

- **WHEN** a paired test phone is subscribed to thread Alpha, Alpha's reply is held, the user queues "look at this" with an image from the composer, the test starts to record every push to the window and to the phone, and the reply is released
- **THEN** once the next turn started, the queue in the window and the queue on the phone are empty, and the transcript has "look at this" once, with its one image
- **AND** after no recorded push does the window's state, or the phone's state, hold the message in both the queue and the transcript
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a queued message with an image leaves the queue when it is delivered"`

### Requirement: A queue change neither resends nor loses a message

A queue change that still holds a message pi has taken SHALL NOT send that message again. A caller that edits one message SHALL get the error "The queued message is gone." when that message is no longer queued, and the queue SHALL stay as it was. Two queue changes of one thread at the same time SHALL both take effect. When a turn ends before pi started a message it took, the message SHALL go back to the queue and be sent once, unless the user removed it or pressed Stop.

#### Scenario: A queue change after pi took the message does not send it again

- **WHEN** a driver session with a held scripted reply has the queued follow-up "original", the reply is released, and in pi's `turn_start` hook of the next turn, before pi announces the message, the test replaces the queue with the same id and the text "EDITED"
- **THEN** the model gets two requests in total, the last user message is "original", no request holds "EDITED", and `queuedMessageStarted` came once for the id
- **WHEN** the test runs the same steps in a new session, and the queue change names the id as the edited message and also adds the message "extra"
- **THEN** the queue change fails with "The queued message is gone.", the model gets the same two requests, and no request holds "extra"
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a queue change after pi took the message does not send it again" packages/pi-sdk-driver/test/message-ids.test.mts`

#### Scenario: A message pi took but did not start is sent once

- **WHEN** a driver session with a held scripted reply has the queued follow-up "waiting", the reply is released, and pi's preparation of the next turn fails after pi took the message and before pi announced it
- **THEN** the run fails, the message starts the next turn without a new input, the model gets "waiting" in one user message, and `queuedMessageStarted` came once for the id
- **WHEN** the test runs the same steps in a second session, and a queue change that still holds the message comes before the failure
- **THEN** the result is the same
- **WHEN** the test runs the same steps in a third session, and a queue change without the message comes before the failure
- **THEN** the model never gets "waiting"
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a message pi took but did not start is sent once" packages/pi-sdk-driver/test/message-ids.test.mts`

#### Scenario: Removing one message while another is queued keeps the other

- **GIVEN** a conversation owner with a fake driver that answers each queue change after a delay, and a running thread with the queued message "a"
- **WHEN** the user removes "a" and the message "b" is queued before the driver answered, and in a second conversation the same two calls come in the other order
- **THEN** in both, the driver's queue holds "b" once and not "a"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/message-ids.spec.ts -g "removing one message while another is queued keeps the other"`
