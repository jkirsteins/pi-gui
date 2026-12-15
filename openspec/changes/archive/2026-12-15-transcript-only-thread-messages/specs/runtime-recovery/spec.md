## ADDED Requirements

### Requirement: A thread message waiting at a crash goes with the next run

When a family's process crashes or is restarted by the user, a thread message that is queued, or that a Stop held for the next run, SHALL NOT go into the composer. It SHALL be held out of sight and reach the model with the thread's next run, after that run's first message. It SHALL never be sent on its own.

Why: a thread message shows only in the transcript, and the user did not write it, so it must not land in their draft.

#### Scenario: A thread message waiting at a crash goes with the next run

- **WHEN** thread A runs a turn that waits inside a tool call and has the draft "draft", thread B of the same project sends A the message "Held hand-over 7H" with `send_message_to_thread`, and A's runtime process crashes
- **THEN** A's composer holds exactly "draft", A's view has no `queued-composer-message` row, and A's transcript holds no item that contains "Held hand-over 7H"
- **AND** 2 seconds after the crash, the scripted model has received no request since the crash that contains "Held hand-over 7H"
- **AND** after the composer is cleared and the message "say barrier" is sent in A, the scripted model has received exactly one request for A since the crash; in it the user message "say barrier" is followed by a user message that contains "Held hand-over 7H"; and A's transcript shows a `thread-message-row` element whose `thread-message-preview` reads "Held hand-over 7H", and no `.timeline-item__bubble` element that contains "Held hand-over 7H"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a thread message waiting at a crash goes with the next run and never into the composer"`

#### Scenario: A thread message held by Stop goes with the next run after a crash

- **WHEN** thread A runs a turn whose model never answers, thread B sends A the message "Held through stop 4S" with `send_message_to_thread` and the tool result's status is "queued", the user clicks Stop, and then, before A's next run, A's runtime process is killed
- **THEN** A's composer is empty, A's view has no `queued-composer-message` row, and 2 seconds after the kill the scripted model has received no request since the Stop that contains "Held through stop 4S"
- **AND** after the message "say after stop" is sent in A, the scripted model's request for it holds the user message "say after stop" followed by exactly one user message that contains "Held through stop 4S"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a thread message held by Stop goes with the next run after a crash"`

#### Scenario: A thread message waiting at Restart pi goes with the next run

- **WHEN** thread A has the draft "draft stays" and runs a tool of its project extension that first waits without blocking for a signal file and then busy-loops A's runtime process while a gate file exists; while the tool still waits, thread B sends A the message "Held after restart 8R" with `send_message_to_thread` and the tool result's status is "queued"; the test then creates the signal file, and the user clicks "Restart pi" next to "pi is busy" while the gate file still exists
- **THEN** A is no longer running, A's composer holds exactly "draft stays", A's view has no `queued-composer-message` row, and A's transcript holds no item that contains "Held after restart 8R"
- **AND** 2 seconds after the restart, the scripted model has received no request since the restart that contains "Held after restart 8R"
- **AND** after the composer is cleared and the message "say restarted" is sent in A, the scripted model has received exactly one request for A since the restart; in it the user message "say restarted" is followed by a user message that contains "Held after restart 8R"; and A's transcript shows a `thread-message-row` element whose `thread-message-preview` reads "Held after restart 8R", and no `.timeline-item__bubble` element that contains "Held after restart 8R"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a thread message waiting at Restart pi goes with the next run and never into the composer"`

## MODIFIED Requirements

### Requirement: Queued messages are never sent again on their own

When a family's process crashes or is restarted by the user, the system SHALL move each of its threads' queued messages that the user wrote into that thread's composer draft: their texts appended to the draft text in queue order, each separated by a blank line, and their attachments added to the composer's attachments and saved like any composer attachment. The queue SHALL then be empty. Nothing SHALL be sent until the user sends it.

#### Scenario: Queued messages go back to the composer and are not sent

- **WHEN** thread A is running a turn, has the draft "draft", and has the queued messages "first" and "second", where "second" carries an image attachment, and A's runtime process crashes
- **THEN** A's queue is empty, A's composer holds "draft", "first" and "second" in that order, each separated by a blank line, and the app reports no runtime process for A's family, and the composer shows the image attachment
- **AND** after the app quits and launches again, A's composer still shows the image attachment
- **AND** after the composer is cleared and the message "barrier" is sent, the scripted model has received exactly one request for A since the crash, and no user message in it is "first" or "second"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "queued messages go back to the composer after a crash and are not sent"`

### Requirement: The user can restart a busy family

The system SHALL offer a "Restart pi" button with "pi is busy". Restart pi SHALL kill only that family's runtime process, even while its event loop is blocked, and end its work as after a crash: questions close, running threads become idle and get the note on their next use, and queued messages are handled as after a crash. The family's process SHALL start again on its next use, showing "Restarting pi...". A restart the user asked for SHALL NOT count toward the crash-loop guard.

#### Scenario: Restart pi recovers a blocked family

- **WHEN** thread A has a draft in its composer, a tool of A's project extension busy-loops A's runtime process while a gate file exists, and the user clicks "Restart pi" next to "pi is busy" while the gate file still exists
- **THEN** A is no longer running, A's draft is still shown, the app reports no runtime process for A's family, and thread B of another family keeps its runtime process pid
- **AND** a message sent in A gets a reply, A's family has a runtime process with a new pid, and A shows the notice "Interrupted: the pi runtime stopped unexpectedly"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "Restart pi ends a blocked family's process and recovers it"`

#### Scenario: Restart pi shows Restarting pi while the next use starts the process

- **WHEN** thread A's runtime process is blocked by its project extension while a gate file exists, the user clicks "Restart pi", a test start gate file is created, and a message is sent in A
- **THEN** A's thread view shows "Restarting pi..." while the start gate file exists, and thread B of another family shows no status
- **AND** after the start gate file is removed the text disappears and the message gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "after Restart pi the family shows Restarting pi until its new process is ready"`

#### Scenario: A user restart ends only its family's work, like a crash

- **WHEN** a busy family's process has a running thread and a thread with queued messages, another family is ready, and the user asks to restart the busy family
- **THEN** only the busy family's process is killed and its process groups are ended, the running thread is marked not running, the queued thread's messages are handed back to main's composer, and no process is started for it
- **AND** the other family's process gets no request and is not killed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a user restart kills only its family and ends its work like a crash"`

#### Scenario: Restart pi does nothing for a family that is not busy

- **WHEN** the user asks to restart a family that is ready, and a family that has no process
- **THEN** no process is killed or started and no thread gets an interrupted notice
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a restart request for a family that is not busy does nothing"`

#### Scenario: A user restart does not count toward the crash-loop guard

- **WHEN** a family's process crashes twice and the user then restarts it with Restart pi three times, with a request after each
- **THEN** each of those requests starts a new process, the family is not marked as crashing, and its crash count is still two
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a user restart does not count toward the crash-loop guard"`
