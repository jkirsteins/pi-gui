## ADDED Requirements

### Requirement: The phone's queue and transcript are of the same moment

The phone view SHALL read the open thread's queue when the transcript for the same update is ready, not before.

#### Scenario: A message delivered while the transcript loads is not sent to the phone as queued

- **WHEN** a test phone subscribes to thread "A", whose queue holds "first", and "first" leaves the queue and enters the transcript while the phone view waits for the transcript
- **THEN** the snapshot the phone gets has "first" in the transcript, and has no queued message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "a message delivered while the transcript loads is not sent to the phone as queued"`

### Requirement: A phone edit that comes after the delivery is refused

`edit_queued` SHALL name the edited message in its queue change. When the driver refuses the change because the message is delivered, the phone SHALL get `ok` false with "The queued message is gone.", and the transcript entry SHALL stay as it was. This SHALL also hold while the app's own queue still has the message.

#### Scenario: A phone edit of a delivered message is refused

- **GIVEN** a running thread whose queue in main still holds "one" and "two", whose transcript has the entry "one", and a fake driver that has delivered "one": it refuses a queue change that names "one" as the edited message with "The queued message is gone.", and accepts any other queue change
- **WHEN** the phone sends `edit_queued` for "one" with the text "changed"
- **THEN** the `command_result` has `ok` false with the error "The queued message is gone."
- **AND** the driver got one queue change, with the id of "one" as `editedMessageId`
- **AND** the transcript entry still has the text "one"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-queue.spec.ts -g "a phone edit of a delivered message is refused"`
