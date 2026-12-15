## MODIFIED Requirements

### Requirement: A window that misses a push catches up

Each push SHALL carry a per-window sequence number, and a change SHALL name the push it applies to. A window that gets a change for another push than its last one SHALL ignore it and ask main for a full push. Main SHALL answer with one full push, unless it already sent a newer one. Main SHALL also send a full push first to a new window and after a renderer crash.

#### Scenario: A window that misses a push catches up with a full push

- **WHEN** a window shows thread A of a workspace with threads A, B and C, a test wraps main's `webContents.send` for that window so that it drops the next state push and logs the kind of each later one, then thread B is renamed to "Missed title" by a `sessionUpdated` event, and 200 ms later thread C is renamed to "After the gap"
- **THEN** the window's sidebar shows "Missed title" and "After the gap"
- **AND** the log shows a change and, after it, a full push
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/delta-state-pushes.spec.ts -g "a window that misses a push catches up with a full push"`

#### Scenario: A window whose renderer crashed gets a full push after it loads again

- **WHEN** a window shows thread A of a workspace with threads A and B, a test wraps main's `webContents.send` for that window to log the kind of each state push, the log is cleared, the test crashes the window's renderer with `webContents.forcefullyCrashRenderer()` and waits until main has seen the window's `render-process-gone` event, and then thread B is renamed to "Renamed after the crash" by a `sessionUpdated` event
- **THEN** with no reload by the test, the window's sidebar shows "Renamed after the crash"
- **AND** the first push in the log is a full push
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/delta-state-pushes.spec.ts -g "a window whose renderer crashed gets a full push after it loads again"`
