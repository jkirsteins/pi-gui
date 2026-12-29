## ADDED Requirements

### Requirement: The open thread says Stopping until its run ends

Within 100 ms of Stop, the working line of the transcript and the status in the thread header SHALL say "Stopping..." instead of "Working...", as long as the core says the thread is stopping. During that time every Stop button of the thread SHALL be disabled. The message box SHALL stay usable.

#### Scenario: A stopping thread says so at once, and a failed stop says Working again

- **WHEN** a thread is running, main's stop handler is held and set to fail with "forced stop failure", and the user clicks "Stop run"
- **THEN** `timeline-working` and `.chat-header__status` both read "Stopping..." at most 100 ms after the click, measured in the page from the click event to the change of the text
- **AND** the "Stop run" button is disabled, and after Enter in the empty message box main has got one stop request
- **AND** text typed in the message box stays there, and the button then reads "Send message" and is enabled
- **WHEN** the text is removed and the handler is released
- **THEN** both places read "Working" again, the "Stop run" button is enabled, and an alert under the composer contains "forced stop failure"
- **WHEN** main's stop handler is held again without a failure, the user clicks "Stop run", and the handler is released
- **THEN** no "Stopping..." and no `timeline-working` is shown, and the button is "Send message"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a stopping thread says so at once and a failed stop says Working again"`

#### Scenario: The Stop button shown while a task is prepared takes one click

- **WHEN** an extension prepares a task while the thread runs, main's stop handler is held, and the user clicks the "Stop run" button next to "Preparing task"
- **THEN** that button is disabled while the stop is held, and main has got one stop request
- **AND** after the release the thread no longer runs, and the user's draft is still there
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/extension-draft-actions.spec.ts -g "Stop remains available while an extension saves the running task's protected draft"`
