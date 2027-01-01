## ADDED Requirements

### Requirement: A send cut off before pi took it is a failed send

When pi's process ends before pi took a message the user sent from the composer, the composer SHALL show the sent text again and the error SHALL be shown.

#### Scenario: A crash before pi took the message gives the text back

- **GIVEN** the app with a project extension whose `input` hook kills its own process on the text "crash me", and a thread that already has one reply
- **WHEN** the user sends "crash me" from the composer
- **THEN** the composer shows "crash me" again, and an alert shows "The pi runtime process exited"
- **AND** the transcript has no user message "crash me"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a send cut off before pi took it gives the text back and shows the error"`
