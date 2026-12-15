## ADDED Requirements

### Requirement: Invoke reply encoding in main is timed by channel

When the probe is on, main SHALL time the encoding of every reply to an `ipcMain.handle` invoke as a section `ipc.encode:<channel>`. This SHALL include error replies. The renderer SHALL receive the same result or error as without the probe. When the probe is off, main SHALL leave Electron's reply path unchanged.

#### Scenario: Invoke reply encoding is timed by channel

- **WHEN** the probe is on with a summary interval of 500 ms, and the test replaces main's `app:ping` handler through `ipcMain.removeHandler` and `ipcMain.handle` with one that returns a prebuilt payload of 50,000 items, and the renderer calls `window.piApp.ping()`, and a main summary that lists `ipc.encode:app:ping` is written
- **AND** the test then does the same with a payload of 400,000 items, and a later main summary that lists `ipc.encode:app:ping` is written
- **AND** the test then replaces the handler with one that throws `Error("lag probe test error")`, and the renderer calls `window.piApp.ping()` again
- **THEN** the renderer receives both payloads whole: 50,000 and 400,000 items, each with the same last item as the payload in main
- **AND** the third call rejects with a message that contains `lag probe test error`
- **AND** a main summary written after the third call lists `ipc.encode:app:ping` with at least 1 call
- **AND** the `ipc.encode:app:ping` total in the summary after the large call is more than 0 and at least 3 times the total in the summary after the small call
- **AND** a main `block` record has `ipc.encode:app:ping` with a self time of at least 100 ms, and that self time is at least half of the block's delay
- **AND** the main summaries list `state.copy` with at least one call in total
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "invoke reply encoding is timed by channel"`

#### Scenario: The reply path is left alone when the probe is off

- **WHEN** the app starts without `PI_GUI_LAG_PROBE`, the test replaces main's `app:ping` handler through `ipcMain.removeHandler` and `ipcMain.handle` with one that returns `String(event._replyChannel.sendReply)`, and the renderer calls `window.piApp.ping()`
- **THEN** the renderer receives `function sendReply() { [native code] }`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "the reply path is left alone when the probe is off"`

### Requirement: The full state copy in main is timed

When the probe is on, main SHALL time each call of `copyStateSharingChildren` as a section `state.copy`. When the probe is off, the copy SHALL run without timing. The copy it returns SHALL not change.

#### Scenario: The full state copy is timed as state.copy

- **WHEN** the probe core runs with a fake clock, `copyStateSharingChildren` is called once with a state that has one workspace while no probe is active, then the probe is made the active probe and the function is called once more, each `structuredClone` call advances the fake clock 40 ms, and the next summary is written
- **THEN** the summary lists `state.copy` with exactly 1 call and a total self time of 40 ms
- **AND** both returned copies equal the state
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts -g "the full state copy is timed as state.copy"`
