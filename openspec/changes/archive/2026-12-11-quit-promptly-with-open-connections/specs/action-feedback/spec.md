## ADDED Requirements

### Requirement: Starting a thread shows its progress until the thread opens

From the click on Start thread until the new thread opens, the New thread surface SHALL show that the start is in progress. The Start thread button SHALL be disabled, SHALL have `aria-busy="true"`, and SHALL be named "Starting thread...". The prompt SHALL keep its text until the thread opens. This SHALL hold however long main takes to start the thread, including while pi is still starting.

#### Scenario: A start held while pi starts shows its progress, then the thread opens

- **GIVEN** the app starts with every pi runtime held before it reports ready (`PI_APP_TEST_RUNTIME_START_GATE`), and the user has typed a prompt on the New thread surface
- **WHEN** the user clicks Start thread
- **THEN** the button named "Starting thread..." is disabled and has `aria-busy="true"`, and the prompt still holds the typed text
- **AND** after the runtimes are released, the thread opens: the conversation composer is visible and no button is named "Starting thread..."
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts -g "a start held while pi starts shows its progress, then the thread opens"`
