## MODIFIED Requirements

### Requirement: Queued messages are never sent again on their own

When a family's process crashes or is restarted by the user, the system SHALL move each of its threads' queued messages that the user wrote into that thread's composer draft: texts appended to the draft in queue order, separated by blank lines, and attachments added to the composer's saved attachments. The queue SHALL then be empty, and nothing SHALL be sent until the user sends it. A thread in a pausing or paused tree SHALL instead keep its queue for Resume.

#### Scenario: Queued messages go back to the composer and are not sent

- **WHEN** thread A is running a turn, has the draft "draft", and has the queued messages "first" and "second", where "second" carries an image attachment, and A's runtime process crashes
- **THEN** A's queue is empty, A's composer holds "draft", "first" and "second" in that order, each separated by a blank line, and the app reports no runtime process for A's family, and the composer shows the image attachment
- **AND** after the app quits and launches again, A's composer still shows the image attachment
- **AND** after the composer is cleared and the message "barrier" is sent, the scripted model has received exactly one request for A since the crash, and no user message in it is "first" or "second"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "queued messages go back to the composer after a crash and are not sent"`
