## ADDED Requirements

### Requirement: Sidebar drag reorder uses the action helper

Dragging a pinned thread or a project folder to a new place SHALL run through the action helper. The new order SHALL show at once and SHALL stay while main is slow. A progress status "Saving order..." SHALL show in the Threads section header while main has not answered. When main fails, the old order SHALL come back and the error SHALL show as an alert under the Threads section header.

#### Scenario: A held pinned reorder moves the row at once and a failure puts the old order back

- **WHEN** threads A and B are pinned with B first, main's `reorderPinnedSessions` handler is held and set to fail with "forced reorder failure", and the user drags B below A
- **THEN** the pinned section shows A, B while main has received one reorder call and answered none
- **AND** a status named "Saving order..." is shown in the Threads section header
- **AND** the pinned section still shows A, B after a round trip to main while the handler is held
- **WHEN** the handler is released
- **THEN** the pinned section shows B, A
- **AND** an alert containing "forced reorder failure" and not "Error invoking remote method" is shown under the Threads section header
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-ordering.spec.ts -g "a held pinned reorder moves the row at once and a failure puts the old order back"`

#### Scenario: A held project reorder moves the folder at once, keeps main's order, and a failure puts the old order back

- **WHEN** two empty project folders Alpha and Beta show in that order, main's `reorderWorkspaces` handler is held, and the user drags Beta onto Alpha's folder row
- **THEN** the folder rows show Beta, Alpha while main has received one reorder call and answered none
- **AND** a status named "Saving order..." is shown in the Threads section header
- **WHEN** the handler is released
- **THEN** the folder rows still show Beta, Alpha, main's `workspaceOrder` starts with Beta's id, and no "Saving order..." status is shown
- **WHEN** the handler is held again and set to fail with "forced project reorder failure", the user drags Beta back below Alpha, and the handler is released
- **THEN** the folder rows show Beta, Alpha
- **AND** an alert containing "forced project reorder failure" is shown under the Threads section header
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-ordering.spec.ts -g "a held project reorder moves the folder at once, keeps main's order, and a failure puts the old order back"`

### Requirement: Forking a thread uses the action helper

The fork dialog's "Fork thread" button SHALL run through the action helper. The button SHALL be disabled and show "Forking" at once. When main fails or reports an error, the dialog SHALL stay open and show the error in its error area (`fork-modal-error`). When the fork succeeds, the dialog SHALL close.

#### Scenario: A held fork shows progress at once and a failure keeps the dialog open with its error

- **WHEN** the user opens the fork dialog from an assistant message, main's `forkThread` handler is held and set to fail with "forced fork failure", and the user clicks "Fork thread"
- **THEN** the confirm button is disabled and contains "Forking" while main has received one fork call and answered none
- **WHEN** the handler is released
- **THEN** the dialog is still open, its error area contains "forced fork failure" and not "Error invoking remote method", and the confirm button is enabled
- **AND** no new thread was added to the sidebar
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/fork-from-message.spec.ts -g "a held fork shows progress at once and a failure keeps the dialog open with its error"`

### Requirement: Approving designs uses the action helper

The workflow board's "Approve N designs" button SHALL send each approval through the action helper. While any of them is pending, the button SHALL be disabled with `aria-busy="true"` and a status "Approving..." SHALL show next to it. A failed approval SHALL show its error under the button, in the designs panel. The panel SHALL show submitted approvals' progress and errors until they settle, also after main removed their cards and after the user leaves the thread and comes back.

#### Scenario: Held design approvals show progress at once and a failure shows under the button

- **WHEN** two designs wait for approval on the workflow board, main's `respondToHostUiRequest` handler is held and set to fail with "forced approval failure", and the user clicks "Approve 2 designs"
- **THEN** the button is disabled with `aria-busy="true"` and a status named "Approving..." is shown in the designs panel while main has answered no approval call
- **WHEN** the handler is released
- **THEN** an alert containing "forced approval failure" is shown in the designs panel
- **AND** both designs are still listed
- **WHEN** main's handler is then set to run and hold only its answer, and the user clicks "Approve 2 designs" again
- **THEN** after main has removed both design cards from its state, and while it has answered neither of these approvals, the designs panel still shows a status named "Approving..."
- **WHEN** the user opens another thread and then the workflow thread again, while main has still answered neither approval
- **THEN** the designs panel shows a status named "Approving..." again
- **WHEN** the answers are released
- **THEN** the designs panel is gone
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "held design approvals show progress at once and a failure shows under the button"`

### Requirement: An error has one owner

A thread error recorded by a state request while it runs SHALL be owned by the page that sent it; a reload starts a new page. Main SHALL set `lastErrorShownInline: true` in every reply and push to the owning page, and in no other. Errors recorded later, outside any request, or by a run failure SHALL have no owner. The composer banner SHALL NOT show `lastError` when the flag is true. No message text SHALL be compared.

#### Scenario: A failed send shows its error once, under the composer

- **WHEN** the user sends `/name` with no title in a thread
- **THEN** the text "Add a thread title after /name." is shown exactly once in the window, inside the alert area under the composer (`composer-action-errors`)
- **AND** the composer error banner is not shown
- **WHEN** the user then clicks "Attach files" and cancels the file dialog, and main has answered
- **THEN** the error still shows exactly once, in `composer-action-errors`, and the composer error banner is not shown
- **WHEN** a run failure with the message "Provider rejected the request" then arrives for that thread
- **THEN** the composer error banner shows "Provider rejected the request"
- **WHEN** the user sends `/name` with no title again, and then sends `/tree extra`, which the window refuses itself
- **THEN** the composer error banner shows "/tree does not take arguments."
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-error-owner.spec.ts -g "a failed send shows its error once, under the composer"`

#### Scenario: Another window on the same thread shows the error in its banner

- **WHEN** two windows show the same thread, main's `submitComposer` handler is set to run and hold only its answer, and the user sends `/name` with no title from the first window
- **THEN** the second window shows "Add a thread title after /name." in its composer error banner
- **AND** once the first window has received main's state push with that error, while main's answer is still held, the first window shows the error neither in a composer error banner nor in `composer-action-errors`, and it still shows the "Sending..." status
- **WHEN** the answer is released
- **THEN** the first window shows "Add a thread title after /name." in `composer-action-errors` and shows no composer error banner
- **AND** the second window still shows it in its composer error banner and has no `composer-action-errors`
- **AND** the first window hid its banner before any inline alert with that text existed, which proves the banner does not decide by text
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/multi-window.spec.ts -g "a send error shows inline in the sending window and in the banner of another window on the same thread"`

#### Scenario: After a reload the banner shows the error the old page owned

- **WHEN** the user sends `/name` with no title, the error shows in `composer-action-errors`, and the user reloads the window
- **THEN** the composer error banner shows "Add a thread title after /name." and `composer-action-errors` is not shown
- **WHEN** main then pushes a state change that keeps the error (the thread is renamed by a session event)
- **THEN** the composer error banner still shows the error
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-error-owner.spec.ts -g "after a reload the banner shows the error the old page owned"`

#### Scenario: An error belongs to the window whose open request recorded it

- **WHEN** a request from window 7 records an error while it runs, a task that request started records an error after the request answered, and work outside any request records an error
- **THEN** recording the first error returns owner 7, and recording the other two returns no owner, so the window gets no `lastErrorShownInline` for them and the banner shows them like a run failure
- **AND** the request's answer carries the first error as `actionError`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/action-error-scope.spec.ts -g "an error belongs to the window whose open request recorded it"`

### Requirement: The main flows react at once while main is slow

With every main IPC handler slowed by 2 seconds, each step of the main flows SHALL show its reaction and its pending state before main answers that step's call. "Before main answers" means the slowed handler has received a new call on that step's channel and its answer count for that channel has not changed since the step started. A thread's draft SHALL show once main has answered the switch to that thread; showing it before that answer is out of scope here (TASK-281.27).

#### Scenario: The main flows react at once and show pending states while main is slow

- **WHEN** a scripted model streams "Hello " and then waits, threads Alpha and Bravo exist, and every main IPC handler is slowed by 2 seconds
- **AND** the user types a draft in Alpha, switches to Bravo and back to Alpha, switches to Bravo and sends a message, waits for the stream, stops the run, opens Settings, picks the Dark theme, goes back, types a draft, restarts the app, slows main again, and switches threads
- **AND** after every thread switch, the walkthrough waits until main has answered the switch and the composer is no longer busy before it checks a draft or types, including before it types the message in Bravo and before any typing after the restart
- **THEN** a thread switch shows the new thread's title in the header before main answered the switch
- **AND** after main answered the switch back to Alpha and the composer is no longer busy, the composer shows Alpha's draft
- **AND** the send shows the Send button with `aria-busy="true"` and a status "Sending..." before main answered the send
- **AND** "Hello " shows in the transcript while the Stop button is shown
- **AND** the stop shows the Stop button with `aria-busy="true"` and a status "Stopping..." before main answered the stop, and the Send button comes back afterwards
- **AND** Settings shows the settings surface before main answered the view change, and the Dark choice is checked with its group busy and a status "Saving theme..." before main answered the theme change
- **AND** after the restart the composer shows the draft typed before it, the theme is Dark, and a thread switch shows the new title before main answered it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-main-walkthrough.spec.ts -g "the main flows react at once and show pending states while main is slow"`
