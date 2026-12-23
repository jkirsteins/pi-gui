## ADDED Requirements

### Requirement: A thread main starts to listen to late shows its output so far and its open question

When main subscribes to a thread's session that it did not listen to before, it SHALL load the thread's transcript from the runtime again instead of keeping its cached copy. When any listener subscribes to a session, the runtime SHALL send it every question of that session that still waits for an answer. So opening such a thread SHALL show its output so far and its open question as a card that can be answered, without Stop and without a restart.

#### Scenario: Opening a thread the desktop missed shows its output so far and an answerable question

- **GIVEN** the scripted model of the phone start scenarios and two threads on the Mac, "Missed" and "Other thread", with "Other thread" shown
- **WHEN** the test hook `sendUnheard` makes main stop listening to "Missed" and has the runtime run the message "go" in it
- **AND** the run waits for the answer to "Which colour?"
- **AND** the user opens "Missed" in the desktop window
- **THEN** the window shows the `step-one` output and the "Which colour?" card
- **WHEN** the user answers the card with "Red (recommended)"
- **THEN** the window shows "All done"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-start-live.spec.ts -g "opening a thread the desktop missed shows its output so far and an answerable question"`
