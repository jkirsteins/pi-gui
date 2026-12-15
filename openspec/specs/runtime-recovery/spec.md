# runtime-recovery Specification

## Purpose

Defines what pi-gui does when a runtime process crashes or the user restarts it. Only that family is affected, no history or draft is lost, nothing is ever sent again on its own, the process starts again only when the family is next used, and a family that keeps crashing is not started again until the user asks.

## Requirements

### Requirement: A crashed family stops until its next use

After a family's process exits unexpectedly, the system SHALL start no new process for it until one of its threads is used again. Until then its threads SHALL show "pi stopped unexpectedly", and "Restarting pi..." while a request starts the new process. The dead process's questions SHALL close and its running threads SHALL become idle. Sessions SHALL reopen from their files on next use. History and drafts SHALL be kept.

#### Scenario: A crash during a turn

- **WHEN** thread A has a completed exchange and a draft in its composer, and a tool of A's project extension aborts its runtime process during a turn
- **THEN** A is no longer running, A shows "pi stopped unexpectedly", A's earlier exchange and its draft are still shown, and the app reports no runtime process for A's family
- **AND** after thread B of another family is selected and sent a message, and a new thread is started from New thread, the app still reports no runtime process for A's family and the sidebar lists A as not running
- **AND** a message sent in A gets a reply, the status disappears, and A's family has a runtime process with a new pid
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a runtime crash stops the family until its next use and the running turn ends"`

#### Scenario: Restarting pi shows while the next use starts the process

- **WHEN** thread A's family process has crashed, a test start gate file is created, and a message is sent in A
- **THEN** A's thread view shows "Restarting pi..." while the gate file exists, and thread B of another family shows no status
- **AND** after the gate file is removed the text disappears and the message gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "after a crash the family shows Restarting pi until its new process is ready"`

#### Scenario: A crash ends the family's work and starts nothing

- **WHEN** a family's process exits unexpectedly while main waits on a request to it, one of its threads is running, and another waits on a question
- **THEN** the waiting request rejects with a runtime-exited error, the question is closed, the running thread is marked not running, and no process is started for the family
- **AND** the next request for one of its threads starts exactly one new process and opens only that thread's session in it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a crash ends the family's work and starts no process until the family is used again"`

#### Scenario: A crash ends the processes its family's commands started

- **WHEN** a shell command in thread A has left a background process running, and A's runtime process crashes
- **THEN** the background process is no longer alive
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a background process a shell command left behind ends when its family crashes"`

### Requirement: Interrupted turns get one saved note

Each thread that was running when its family's process crashed or was restarted by the user SHALL get the note "Interrupted: the pi runtime stopped unexpectedly". The note SHALL be saved in the thread's session file by the new process, right before that thread's first request in it. A request for that thread SHALL wait until the note is saved, also when several requests arrive together. A note that no process confirmed as saved SHALL be saved by the next process.

#### Scenario: The note reaches the model and stays

- **WHEN** thread A's turn is interrupted by a runtime crash, a message is then sent in A, and the app restarts
- **THEN** the model's request for that message contains the text "Interrupted: the pi runtime stopped unexpectedly" exactly once
- **AND** before and after the app restart A shows the notice exactly once
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "the interrupted notice is saved in the thread and reaches the model"`

#### Scenario: The note is saved once, before the thread's first request

- **WHEN** thread A was running when its family's process crashed; two requests for A arrive together and start a new process, which exits before it answers the note; a later request for A starts a third process, which saves the note and then crashes; and a further request for A starts a fourth process
- **THEN** neither of the two requests reaches the second process before its note, the third process receives the note for A before A's request, and the fourth process receives no note
- **AND** a thread of the family that was not running gets no note
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "the interrupted note is saved once, before the thread's first request in a new process"`

### Requirement: Queued messages are never sent again on their own

When a family's process crashes or is restarted by the user, the system SHALL move each of its threads' queued messages that the user wrote into that thread's composer draft: their texts appended to the draft text in queue order, each separated by a blank line, and their attachments added to the composer's attachments and saved like any composer attachment. The queue SHALL then be empty. Nothing SHALL be sent until the user sends it. A thread in a pausing or paused tree SHALL instead keep its queue for Resume.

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

### Requirement: A crash stays inside its family

The system SHALL leave the runtime processes, requests and threads of other families untouched when one family's process crashes. pi-gui's shared MCP servers SHALL keep running through the crash and keep serving every family, the restarted one included.

#### Scenario: Another family keeps working after a crash

- **WHEN** thread A's runtime process aborts while thread B of another family is open
- **THEN** B's runtime process keeps its pid, B shows no runtime status, and a message sent in B gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a crash in one family leaves another family working"`

#### Scenario: A crash leaves shared MCP servers working

- **WHEN** an app-wide shared MCP test server whose tool reports its process id is switched on, threads A and B of two families have each called that tool, and A's runtime process crashes
- **THEN** the MCP hub's server keeps its process id, a call from B still succeeds and reports that process id, and after A's family has restarted a call from A also reports it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a family runtime crash leaves shared MCP servers and other families' calls working"`

### Requirement: A crashed workspace runtime restarts

The system SHALL start a new workspace runtime on the next request after it exits unexpectedly, under the same crash-loop guard as a family. Requests that were waiting on it SHALL be rejected, so their callers show their usual error.

#### Scenario: The workspace runtime restarts after a crash

- **WHEN** the workspace runtime exits unexpectedly while a runtime snapshot request waits on it, and main then asks for another snapshot
- **THEN** the waiting request rejects with a runtime-exited error, a new workspace runtime is started, and the second snapshot is answered by it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a crashed workspace runtime restarts and its waiting requests are rejected"`

### Requirement: A family that keeps crashing is not started again

The system SHALL refuse to start a family's process after three unexpected exits in a row with no completed turn in that family between them. Its threads SHALL then show "The pi runtime keeps crashing" with a Restart button, and requests for them SHALL fail without starting a process. Restart SHALL reset the count, and the next request SHALL start a process. A completed turn SHALL reset the count. Exits main asked for, including Restart pi, SHALL NOT count.

#### Scenario: The guard trips and Restart recovers

- **WHEN** thread A has a completed exchange, a crash file is created that makes A's project extension abort its runtime process at every session start, A's process then crashes, and a message is sent in A twice
- **THEN** after the third crash A shows "The pi runtime keeps crashing" with a Restart button, the app reports no runtime process for A's family, and a further message sent in A starts none
- **AND** after the crash file is removed and Restart is clicked, the text disappears and a message sent in A gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a family that keeps crashing stops restarting and offers Restart"`

#### Scenario: Three crashes in a row refuse further starts

- **WHEN** a family's process exits unexpectedly three times, each started by a request, with no completed turn between the exits
- **THEN** the next request fails with a crash-loop error and no fourth process is started, until Restart resets the count and the next request starts one
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "three crashes in a row with no completed turn refuse further starts until Restart"`

#### Scenario: A completed turn resets the count

- **WHEN** a family's process crashes twice, a turn then completes, and it crashes twice more
- **THEN** a request after each of the four crashes starts a new process
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a completed turn resets the crash count"`

#### Scenario: Exits main asked for are not crashes

- **WHEN** a family's process exits after main asked it to stop, for an archived family or for quit
- **THEN** the family shows no status, no thread is marked for an interrupted note, no queued message is moved, and the crash count is unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "an exit main asked for is not a crash"`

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
