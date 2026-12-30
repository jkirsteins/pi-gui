## ADDED Requirements

### Requirement: A phone message gets one true answer

Main SHALL answer a valid `send`, `steer` or `queue` with `ok` true only after pi took the message or the thread's queue holds it, and without waiting for the reply to end. When the message was not taken, the answer SHALL be `ok` false with the reason. An error after pi took the message SHALL NOT change the answer.

#### Scenario: A phone message is answered when it is taken, and a failed one says why

- **GIVEN** the phone command handler on a real conversation owner with a fake driver that holds each call
- **WHEN** the phone sends "one" to an idle thread
- **THEN** there is no answer while the driver has not accepted it, and `ok` true comes once the driver reports it accepted, while the driver's call is still open
- **WHEN** that call then rejects with "stream broke"
- **THEN** no other answer comes, and a repeat of the same id gets `ok` true with no second driver call
- **WHEN** the driver rejects "two" with "No API key found" before accepting it
- **THEN** the answer is `ok` false with an error that contains "No API key found", and the same id sent again makes a second driver call
- **WHEN** the phone sends `queue` "three" to a running thread
- **THEN** `ok` true comes only after the driver's queue write ends, and a queue write that rejects with "queue broke" gives `ok` false with an error that contains "queue broke"
- **AND** an older phone's `send` with the command id `c1` that the driver rejects also gets `ok` false with the reason
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/message-ids.spec.ts -g "a phone message is answered when it is taken, and a failed one says why"`

#### Scenario: The app answers the phone when pi takes the message, and a crash before that fails it

- **GIVEN** the app with a project extension whose `input` hook waits for a gate file on the text "hold me" and kills its own process on the text "crash me", and a scripted reply to "hold me" that streams one part and then pauses
- **WHEN** a test phone sends "hold me" to an idle thread
- **THEN** it gets no `command_result` for 1 second
- **WHEN** the gate file is written
- **THEN** it gets `ok` true while the reply is still paused
- **WHEN** the reply is released, the thread is idle, and the phone sends "crash me"
- **THEN** it gets exactly one `command_result` for that id, with `ok` false and a non-empty error
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "the app answers the phone when pi takes the message, and a crash before that fails it"`

#### Scenario: The driver reports when pi took a message

- **WHEN** a driver session with real pi gets a message whose reply is held
- **THEN** `onAccepted` is called once while `sendUserMessage` is still open
- **WHEN** an extension's `input` hook holds the next message
- **THEN** `onAccepted` is not called until the hook ends
- **WHEN** the model has no API key
- **THEN** `sendUserMessage` rejects with "No API key found", and `onAccepted` is not called
- **WHEN** the key is back, an extension's `agent_settled` hook holds the end of a run, and a message is sent with `onAccepted`
- **THEN** `sendUserMessage` rejects with the busy error code, `onAccepted` is not called, and after the hook ends the message is not in the session
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "the driver reports when pi took a message" packages/pi-sdk-driver/test/message-ids.test.mts`
