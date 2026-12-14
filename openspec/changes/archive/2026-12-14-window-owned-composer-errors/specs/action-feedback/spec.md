## ADDED Requirements

### Requirement: A late failed start shows no error on a newer New thread screen

A failed New thread start SHALL show its error only when its answer belongs to the New thread screen it was started from. When the user reopened New thread before the answer came, the newer screen SHALL show no error from that start and SHALL keep its own prompt.

#### Scenario: A start that fails after New thread was reopened shows no error on the new draft

- **WHEN** main's start handler is held and set to fail with "late start failure", the user types "old draft" on the New thread screen and clicks Start thread, then clicks New thread in the sidebar and the prompt is empty, then types "new draft", and the start handler is released
- **THEN** after main's answer has reached the window, the New thread screen shows no composer error banner
- **AND** the prompt still holds "new draft"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-start.spec.ts -g "a start that fails after New thread was reopened shows no error on the new draft"`
