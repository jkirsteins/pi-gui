## ADDED Requirements

### Requirement: An older failed send never keeps a newer failed send's text out

When a send fails or is rejected, its text SHALL go back into the composer if the composer is empty or holds only text that the rollback of an older send put back. It SHALL NOT replace text the user typed, and it SHALL NOT replace text that the rollback of a newer send put back.

#### Scenario: An older failed send and a newer rejected send

- **WHEN** the controlled test driver keeps a send waiting after the thread shows running, the user sends "first attempt" and the send button turns to "Stop run", main's send handler is then held and set to fail with "forced send failure", the user types "second attempt" and presses Enter, the first send then fails with "forced late send failure" and the composer shows "first attempt", and then the held send is released
- **THEN** the alert area under the composer shows "forced send failure"
- **AND** the composer shows "second attempt"
- **AND** main's saved draft for the thread becomes "second attempt"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "an older failed send and a newer rejected send"`

#### Scenario: A newer rejected send does not replace text the user retyped

- **WHEN** the steps of "An older failed send and a newer rejected send" run up to the composer showing "first attempt", the user then changes the composer text to "editing first attempt" and back to "first attempt", and then the held send is released
- **THEN** the alert area under the composer shows "forced send failure"
- **AND** after main's answer has reached the window, the composer still shows "first attempt"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a newer rejected send does not replace text the user retyped"`
