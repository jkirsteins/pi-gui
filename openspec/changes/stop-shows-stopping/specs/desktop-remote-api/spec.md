## ADDED Requirements

### Requirement: A phone stop gets one true answer

Main SHALL answer a phone's `stop` once, when the stop is done: `ok` true when it worked, otherwise `ok` false with the reason, also when main keeps the failure as the thread's error instead of throwing it. Until then main SHALL still answer other commands.

#### Scenario: A phone stop is answered when it is done, and a failed one says why

- **WHEN** phone access is connected to a local relay, a Rust test phone in interactive mode has subscribed, thread Alpha runs, the test holds the runtime's cancel call, and the phone sends `stop` for Alpha
- **THEN** the phone gets no `command_result` for the stop while the call is held
- **AND** a `queue` sent meanwhile gets its `command_result` with `ok` true
- **WHEN** the held call fails with "forced stop failure"
- **THEN** the phone gets one `command_result` for the stop, with `ok` false and an error that contains "forced stop failure"
- **WHEN** the phone sends `stop` again and the test lets the real cancel call run
- **THEN** the phone gets `ok` true, and the window shows Alpha not running
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone stop is answered when it is done, and a failed one says why"`
