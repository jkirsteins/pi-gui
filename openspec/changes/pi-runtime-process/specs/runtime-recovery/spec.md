# Spec Delta

## Purpose

Defines how pi-gui recovers when a runtime process crashes. Only the crashed family is affected, no history or draft is lost, interrupted work is never re-run on its own, and a family that keeps crashing stops restarting until the user asks.

## ADDED Requirements

### Requirement: A crashed family restarts and its running turns end as interrupted

The system SHALL restart a family's runtime process after it exits unexpectedly, reopen the family's sessions that were in use, and show "Restarting pi..." until the new process is ready. Each turn that was running SHALL end with the inline notice "Interrupted: the pi runtime stopped unexpectedly" and SHALL NOT be sent again. History, drafts and queued messages SHALL be kept.

#### Scenario: A crash during a turn

- **WHEN** thread A has a completed exchange and a draft in its composer, and a tool of A's project extension aborts its runtime process during a turn
- **THEN** A shows the notice "Interrupted: the pi runtime stopped unexpectedly" and is no longer running
- **AND** A's earlier exchange and its draft are still shown, A's family has a runtime process with a new pid, and a message sent in A gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a runtime crash restarts the family and marks the running turn interrupted"`

#### Scenario: Restarting pi shows until the new process is ready

- **WHEN** thread A's family process is ready, a test start gate file is then created, and a tool of A's project extension aborts the process during a turn
- **THEN** A's thread view shows "Restarting pi..." while the gate file exists, and thread B of another family does not show it
- **AND** after the gate file is removed the text disappears, A shows the interrupted notice, and a message sent in A gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "after a crash the family shows Restarting pi until its new process is ready"`

#### Scenario: The interrupted notice is saved and reaches the model

- **WHEN** thread A's turn is interrupted by a runtime crash, a message is then sent in A, and the app restarts
- **THEN** the model's request for that message contains the text "Interrupted: the pi runtime stopped unexpectedly"
- **AND** after the restart A still shows the notice
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "the interrupted notice is saved in the thread and reaches the model"`

#### Scenario: Recovery steps in order

- **WHEN** a family's process exits unexpectedly while one of its threads is running, another has queued messages, and a third waits on a question
- **THEN** pending requests to that process are rejected and the questions are closed
- **AND** every thread of the family is marked restarting until a new process is ready, every session in use is then opened in it, and the running thread gets the interrupted notice, while queued messages are kept
- **AND** no message of the interrupted turn is sent again
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a crash reopens the family's sessions and ends running turns as interrupted without re-running them"`

### Requirement: The user can restart a busy family

The system SHALL offer a "Restart pi" button with "pi is busy". Restart pi SHALL end only that family's runtime process, even while its event loop is blocked, and recover it as after a crash: reopen the sessions in use, and end running turns as interrupted with the saved notice, without sending them again. Drafts and queued messages SHALL be kept. A restart the user asked for SHALL NOT count toward the crash-loop guard.

#### Scenario: Restart pi recovers a blocked family

- **WHEN** thread A has a draft in its composer, and a tool of A's project extension busy-loops A's runtime process while a gate file exists, and the user clicks "Restart pi" next to "pi is busy" while the gate file still exists
- **THEN** A's family has a runtime process with a new pid, A shows the notice "Interrupted: the pi runtime stopped unexpectedly" and is no longer running, and A's draft is still shown
- **AND** thread B of another family keeps its runtime process pid, and a message sent in A gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "Restart pi ends a blocked family's process and recovers it"`

#### Scenario: Restart pi shows Restarting pi until the new process is ready

- **WHEN** thread A's runtime process is blocked by its project extension while a gate file exists, a test start gate file is created, and the user clicks "Restart pi"
- **THEN** A's thread view shows "Restarting pi..." instead of "pi is busy" while the start gate file exists, and thread B of another family does not show it
- **AND** after the start gate file is removed the text disappears and a message sent in A gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "after Restart pi the family shows Restarting pi until its new process is ready"`

#### Scenario: A user restart recovers like a crash, only for its family

- **WHEN** a busy family's process has a running thread and a thread with queued messages, another family is ready, and the user asks to restart the busy family
- **THEN** only the busy family's process is killed, the family is marked restarting until a new process is ready, its sessions in use are reopened, the running thread gets the interrupted notice, and the queued messages are kept
- **AND** no message of the interrupted turn is sent again, and the other family's process gets no request and is not killed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a user restart kills only its family and recovers it like a crash"`

#### Scenario: Restart pi does nothing for a family that is not busy

- **WHEN** the user asks to restart a family that is ready, and a family that has no process
- **THEN** no process is killed or started and no thread gets an interrupted notice
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a restart request for a family that is not busy does nothing"`

#### Scenario: A user restart does not count toward the crash-loop guard

- **WHEN** a family's process crashes twice and the user then restarts it with Restart pi three times
- **THEN** a new process is started after each restart, the family is not marked as crashing, and its crash count is still two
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

The system SHALL restart the workspace runtime after it exits unexpectedly, under the same crash-loop guard as a family. Requests that were waiting on it SHALL be rejected, so their callers show their usual error, and later requests SHALL go to the new process.

#### Scenario: The workspace runtime restarts after a crash

- **WHEN** the workspace runtime exits unexpectedly while a runtime snapshot request waits on it, and main then asks for another snapshot
- **THEN** the waiting request rejects with a runtime-exited error, a new workspace runtime is started, and the second snapshot is answered by it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a crashed workspace runtime restarts and its waiting requests are rejected"`

### Requirement: A family that keeps crashing stops restarting

The system SHALL stop restarting a family automatically after three unexpected exits in a row with no completed turn in that family between them. It SHALL then show "The pi runtime keeps crashing" with a Restart button in the family's threads. Restart SHALL start the process again and reset the count. A completed turn SHALL reset the count. Exits main asked for, including Restart pi, SHALL NOT count.

#### Scenario: The guard trips and Restart recovers

- **WHEN** a project extension aborts its runtime process at every session start while a crash file exists, and the file is created after thread A has a completed exchange
- **THEN** after the third crash A shows "The pi runtime keeps crashing" with a Restart button, and no runtime process runs for A's family
- **AND** after the crash file is removed and Restart is clicked, the text disappears and a message sent in A gets a reply
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a family that keeps crashing stops restarting and offers Restart"`

#### Scenario: Three crashes in a row stop restarts

- **WHEN** a family's process exits unexpectedly three times with no completed turn between the exits
- **THEN** no fourth process is started and the family is marked as crashing, until Restart starts one and resets the count
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "three crashes in a row with no completed turn stop automatic restarts"`

#### Scenario: A completed turn resets the count

- **WHEN** a family's process crashes twice, a turn then completes, and it crashes twice more
- **THEN** the process is restarted after every one of the four crashes
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "a completed turn resets the crash count"`

#### Scenario: Exits main asked for are not crashes

- **WHEN** a family's process exits after main asked it to stop, for an unused family or for quit
- **THEN** no restart happens, no thread gets an interrupted notice, and the crash count is unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-families.spec.ts -g "an exit main asked for is not a crash"`
