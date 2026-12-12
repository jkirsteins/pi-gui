# Spec Delta

## ADDED Requirements

### Requirement: A running action can end its pending state early

An action SHALL be able to end its pending state before its request to main settles. From then on its busy mark and indicator SHALL be gone, and the same action SHALL be able to start again. If the request later fails, the failure SHALL show as the action's inline error, unless a newer start of the same action is pending then. A later success SHALL change nothing.

#### Scenario: A released action frees its key and still reports a late failure

- **WHEN** an action starts and ends its pending state early, the same action is started again and succeeds, and then the first action's request answers with the error "late failure"
- **THEN** right after the early end the action's status is idle and its indicator is not shown, also after 150 ms
- **AND** the second start runs its work
- **AND** after the first request's answer the action's status is failed with "late failure"
- **AND** a second action that ends its pending state early and then succeeds stays idle
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-tracker.spec.ts -g "a released action frees its key and still reports a late failure"`

### Requirement: Composer actions use the shared action lifecycle

Every composer request to main for the open thread SHALL use the shared action lifecycle: send, stop, picking, adding and removing attachments, and editing, cancelling the edit of, deleting and steering a queued message.

#### Scenario: Every composer call to main goes through the action runner

- **WHEN** the source of the composer hook is parsed
- **THEN** it does not reference `updateSnapshot`
- **AND** every call of `cancelCurrentRun`, `submitComposer`, `pickComposerAttachments`, `addComposerAttachments`, `removeComposerAttachment`, `editQueuedComposerMessage`, `cancelQueuedComposerEdit`, `removeQueuedComposerMessage` and `steerQueuedComposerMessage` on the desktop API is made directly in the body of the `run` function of a request passed to the action runner, so it starts only when the runner starts the action
- **AND** each of these nine methods is called at least once
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-action-calls.spec.ts -g "every composer call to main goes through the action runner"`

### Requirement: Stop gives feedback on the Stop button

Stop ("Stopping...") SHALL mark the Send/Stop button busy and show its indicator there while pending, and show its error in the alert area under the composer. A pending send SHALL never block Stop.

#### Scenario: A held stop shows progress, runs once and reports a failure while a follow-up send is pending

- **WHEN** a thread is running, main's send handler is held, main's stop handler is held and set to fail with "forced stop failure", the user sends a follow-up with Enter, clicks "Stop run", and then presses Enter in the empty composer; then the stop handler is released; then main's stop handler is held again without a failure and the user clicks "Stop run"
- **THEN** after the click and the Enter main's stop handler has been called exactly once
- **AND** while held the "Stop run" button has `aria-busy="true"` and shows a status whose name starts with "Stopping"
- **AND** after the failing release the button is still "Stop run" and an alert containing "forced stop failure" is shown in the alert area under the composer
- **AND** after the second stop is released the button is "Send message" and no status whose name starts with "Stopping" is shown
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a held stop shows progress, runs once and reports a failure while a follow-up send is pending"`

### Requirement: Attachment actions give feedback in the composer

Picking files ("Adding attachments...") SHALL mark the "Attach files" button busy, disable it, show its indicator there and run once while pending. Removing an attachment ("Removing attachment...") SHALL disable that attachment's remove button, mark it busy and run once while pending. Their errors SHALL show in the alert area under the composer.

#### Scenario: Picking and removing attachments show progress and errors in the composer

- **WHEN** main's pick handler is held and set to fail with "forced pick failure", the next file dialog is stubbed to a small PNG, and the user double-clicks "Attach files", and the handler is released; then the pick handler runs normally, the next file dialog is stubbed to a small PNG and the user clicks "Attach files"; then main's remove-attachment handler is held and set to fail with "forced remove failure", the user double-clicks that attachment's remove button, and the handler is released
- **THEN** while the failing pick is held the "Attach files" button is disabled with `aria-busy="true"` and shows a status whose name starts with "Adding attachments", and main's pick handler has been called exactly once
- **AND** after its release no attachment is shown and an alert containing "forced pick failure" is shown in the alert area under the composer
- **AND** after the second pick the attachment is shown
- **AND** while the removal is held the attachment's remove button is disabled with `aria-busy="true"`, and main's remove-attachment handler has been called exactly once
- **AND** after its release the attachment is still shown and an alert containing "forced remove failure" is shown in the alert area under the composer
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "picking and removing attachments show progress and errors in the composer"`

### Requirement: Dropped attachments give feedback in the composer

Files dropped on the composer ("Adding attachments...") SHALL mark the "Attach files" button busy and show its indicator there while pending. A second drop while one is pending SHALL still reach main. A failure SHALL show in the alert area under the composer.

#### Scenario: Dropped attachments show progress, both drops run, and a failure shows under the composer

- **WHEN** main's add-attachments handler is held and set to fail with "forced add failure", and the user drops one PNG file on the composer and then, while that is held, a second PNG file
- **THEN** main's add-attachments handler has been called exactly twice
- **AND** while held the "Attach files" button has `aria-busy="true"` and shows a status whose name starts with "Adding attachments"
- **AND** after release no attachment is shown, no status whose name starts with "Adding attachments" is shown, and an alert containing "forced add failure" is shown in the alert area under the composer
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "dropped attachments show progress, both drops run, and a failure shows under the composer"`

### Requirement: Queued message actions give feedback on their row

Edit ("Editing..."), delete ("Deleting...") and steer ("Steering...") of a queued message SHALL mark that message's row busy, disable the pending action's button and show the indicator in the row, run once while pending, and show their error directly under the row. Cancelling an edit ("Cancelling edit...") SHALL do the same on the "Editing queued message" bar.

#### Scenario: Failed queued actions show progress and the error on their row

- **WHEN** a running thread has three queued follow-ups, and for each of Delete on the first, Steer on the second and Edit on the third in turn: main's handler for that action is held and set to fail with "forced delete failure", "forced steer failure" or "forced edit failure", the user double-clicks the button, and the handler is released
- **THEN** each handler has been called exactly once
- **AND** while each is held only that row has `aria-busy="true"`, its button for that action is disabled, and it shows a status whose name starts with "Deleting", "Steering" or "Editing" respectively
- **AND** after each release all three rows are still shown, no "Editing queued message" bar is shown, and an alert containing that action's failure message is shown directly under that row
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "failed queued actions show progress and the error on their row"`

#### Scenario: A failed cancel of a queued edit shows progress and the error on the editing bar

- **WHEN** a running thread has a queued follow-up, the user clicks its Edit button and the "Editing queued message" bar shows, then main's cancel-edit handler is held and set to fail with "forced cancel failure", the user double-clicks the bar's Cancel button, and the handler is released
- **THEN** main's cancel-edit handler has been called exactly once
- **AND** while held the bar has `aria-busy="true"`, its Cancel button is disabled, and it shows a status whose name starts with "Cancelling edit"
- **AND** after release the bar is still shown and an alert containing "forced cancel failure" is shown directly under the bar
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a failed cancel of a queued edit shows progress and the error on the editing bar"`

### Requirement: Existing composer flows keep working

Moving the composer actions to the shared lifecycle SHALL NOT change what they do once main has taken them: drafts, attachments, annotations, queued messages, steering, stopping and question replies behave as before.

#### Scenario: The existing composer specs still pass

- **WHEN** the existing core specs for composer drafts, composer controls, attachments, image limits, shell commands, queued messages, question replies, stopping, annotations, slash-command attachments and model changes run
- **THEN** they all pass
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts apps/desktop/tests/core/composer-draft-flush.spec.ts apps/desktop/tests/core/composer-controls.spec.ts apps/desktop/tests/core/composer-attachments-while-running.spec.ts apps/desktop/tests/core/composer-drag-drop.spec.ts apps/desktop/tests/core/composer-image-limits.spec.ts apps/desktop/tests/core/composer-shell-commands.spec.ts apps/desktop/tests/core/attach-image.spec.ts apps/desktop/tests/core/clipboard-paste.spec.ts apps/desktop/tests/core/queued-messages.spec.ts apps/desktop/tests/core/question-card-reply.spec.ts apps/desktop/tests/core/stop-running-prompt.spec.ts apps/desktop/tests/core/transcript-annotations.spec.ts apps/desktop/tests/core/slash-command-attachments.spec.ts apps/desktop/tests/core/model-change-keeps-draft.spec.ts`
