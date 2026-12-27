## ADDED Requirements

### Requirement: The card bar's Show context button scrolls to the card's record

The card bar SHALL show a "Show context" button when the card view has a `context`, and no button when it has none. A tap SHALL send `ShowCardContext`. When `scroll.to_context` rises, the transcript SHALL scroll so the top of the record at `context` is in view.

#### Scenario: The simulator app scrolls from the card to its long context

- **WHEN** a pi-gui desktop in e2e test mode has a thread "Alpha", a project tool that asks a choice with the heading "Which database?", the options "Postgres" and "SQLite" and a context of 80 lines "Line 1" to "Line 80", and a scripted model that calls it after "start", and the app on a new simulator pairs through a local relay
- **AND** the window sends "start" in Alpha and the app opens Alpha
- **THEN** the card bar shows "Which database?" and the button "Show context", and the record's heading "Which database?" is not hittable
- **WHEN** the app taps "Show context"
- **THEN** within 10 seconds the record's heading "Which database?" is hittable
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app scrolls from the card to its long context"`
