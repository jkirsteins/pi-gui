## MODIFIED Requirements

### Requirement: A send is pending until main takes the message

A send SHALL count as pending from the click or Enter until main answers it, or, for a send to a thread that was not running when the send started, until the thread shows as running, whichever comes first. While pending, the Send button SHALL be disabled with `aria-busy="true"` and show the status "Sending..." after 150 ms. A second Send or Enter on that thread SHALL then run nothing and SHALL leave the composer's text, attachments and annotations as they are.

#### Scenario: A held send shows progress and a second send runs nothing

- **WHEN** main's draft-save handler is held (so main's saved draft for the thread stays empty), main's send handler is held, the user types "first message" and double-clicks "Send message", then types "second message" and presses Enter; then types "/tree " and presses Enter; then types "/tree" and presses Enter while the slash menu is open; then types "second message" again and the send handler is released; then the first send's turn ends and main answers that send
- **THEN** before the release, main's send handler has been called exactly once
- **AND** the "Send message" button is disabled, has `aria-busy="true"` and shows a status whose name starts with "Sending"
- **AND** after each Enter the composer still shows the typed text
- **AND** the thread tree dialog did not open
- **AND** after the handler is released the "first message" shows in the thread and no status whose name starts with "Sending" is shown
- **AND** after main has answered the first send, the composer still shows "second message"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a held send shows progress and a second send runs nothing"`

### Requirement: A failed send shows its error under the composer

When a send fails, the composer SHALL show the sent text again under the existing rules, and an alert with the error, without Electron's "Error invoking remote method" prefix and with a Dismiss button, SHALL show in the alert area directly under the composer. This SHALL also hold when the failure comes after the thread already showed as running.

#### Scenario: A rejected send keeps its text and shows the error under the composer

- **WHEN** an older send, "first attempt", to a thread that shows as running has not been answered yet, main's send handler is held and set to fail with "forced send failure", the user types "second attempt" and sends it, the older send then fails and the composer shows "first attempt", and the held send is released
- **THEN** the composer shows "second attempt"
- **AND** the alert area under the composer shows an alert containing "forced send failure" and not containing "Error invoking remote method"
- **AND** clicking the alert's Dismiss button removes the alert
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "an older failed send and a newer rejected send"`

#### Scenario: A send that fails after the thread showed running still shows its error

- **WHEN** main's send handler is held, the user sends "late failure text" to an idle thread, the handler is released, the thread shows as running, and pi then fails the send with "forced late send failure"
- **THEN** while the handler is held a status whose name starts with "Sending" is shown
- **AND** while the thread shows as running and before the failure, the button is "Stop run" and no status whose name starts with "Sending" is shown
- **AND** after the failure the composer shows "late failure text"
- **AND** the alert area under the composer shows an alert containing "forced late send failure"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a send that fails after the thread showed running still shows its error"`

## REMOVED Requirements

### Requirement: An older failed send never keeps a newer failed send's text out

**Reason**: The test of its scenario "A newer rejected send does not replace text the user retyped" is removed as redundant.

**Migration**: "A failed send's text replaces only an older failed send's text" has the same rule. A Rust test now checks that typed text stays.

## ADDED Requirements

### Requirement: A failed send's text replaces only an older failed send's text

When a send fails or is rejected, its text SHALL go back into the composer if the composer is empty or holds only text that the rollback of an older send put back. It SHALL NOT replace text the user typed, and it SHALL NOT replace text that the rollback of a newer send put back.

#### Scenario: An older failed send and a newer rejected send

- **WHEN** the controlled test driver keeps a send waiting after the thread shows running, the user sends "first attempt" and the send button turns to "Stop run", main's send handler is then held and set to fail with "forced send failure", the user types "second attempt" and presses Enter, the first send then fails with "forced late send failure" and the composer shows "first attempt", and then the held send is released
- **THEN** the alert area under the composer shows "forced send failure"
- **AND** the composer shows "second attempt"
- **AND** main's saved draft for the thread becomes "second attempt"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "an older failed send and a newer rejected send"`

#### Scenario: A failed send does not replace text the user typed

- **WHEN** the user sends "one", types "newer" before the answer, and the send then fails with "No API key"
- **THEN** the composer's text stays "newer"
- **AND** in a second run where the user types nothing after the send, the composer's text is "one" again
- **Verified by:** `node scripts/check-cargo-test.mjs pi-client-wasm client_core a_failed_send_is_kept_when_its_text_cannot_go_back`
