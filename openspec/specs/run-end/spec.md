# run-end Specification

## Purpose

TBD - created by archiving change fix-stuck-working-after-final-reply. Update Purpose after archive.

## Requirements

### Requirement: A finished thread shows as finished and stays so

When main rebuilds a thread's record from a thread list or snapshot it read earlier, it SHALL use the status of the newest session event it applied for that thread since it last started listening to it, if any. So within 2 seconds of the final reply, with no model call or tool running, the header, the transcript's Working row, the composer's Stop button and the sidebar spinner SHALL leave the Working state, and stay so when an older state refresh finishes later.

#### Scenario: A refresh that read the thread list during the run does not bring Working back

- **GIVEN** the desktop app with a scripted model and one thread, and the model's reply to "go" streams "Done. What's next?" and then stays open until the test releases it
- **WHEN** the user sends "go" and the composer shows "Stop run"
- **AND** the test calls the test hook `holdStateRefreshes`, then releases the reply
- **THEN** within 2 seconds of the release the composer's `send` button has the label "Send message", `.chat-header__status` does not contain "Working", the transcript has no `timeline-working` row, and the thread's sidebar row does not have `data-sidebar-indicator="running"`
- **AND** the test hook `stateRefreshHeld` returns true, because the refresh main runs after the sent message's turn read the thread list and now waits
- **WHEN** the test calls the test hook `releaseStateRefreshes` and waits until the renderer applied the replies
- **THEN** the same four checks still hold, and the thread's record from `window.piApp.getState()` has the status `idle`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/run-end.spec.ts -g "a refresh that read the thread list during the run does not bring Working back"`

#### Scenario: A run end applied while a refresh finishes its last steps does not bring Working back

- **GIVEN** the desktop app with a scripted model and one thread, and the model's reply to "go" streams "Done. What's next?" and then stays open until the test releases it
- **WHEN** the user sends "go" and the composer shows "Stop run"
- **AND** the test calls the test hooks `holdSessionEvents` and `holdStateRefreshes`, then releases the reply
- **AND** the test waits until the test hook `stateRefreshHeld` returns true, because the refresh main runs after the sent message's turn has done every step and waits right before it writes the state
- **THEN** the composer still shows "Stop run", because main has not applied the run's end yet
- **WHEN** the test calls the test hook `releaseSessionEvents`
- **THEN** the composer's `send` button has the label "Send message"
- **WHEN** the test calls the test hook `releaseStateRefreshes` and waits until the renderer applied the replies
- **THEN** the composer's `send` button has the label "Send message", `.chat-header__status` does not contain "Working", the transcript has no `timeline-working` row, the thread's sidebar row does not have `data-sidebar-indicator="running"`, and its record from `window.piApp.getState()` has the status `idle`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/run-end.spec.ts -g "a run end applied while a refresh finishes its last steps does not bring Working back"`

#### Scenario: Opening a thread whose run ends during the opening does not bring Working back

- **GIVEN** the desktop app with a scripted model and two threads, "Missed" and "Other thread", with "Other thread" shown
- **AND** the model's first reply to "go" is a `bash` call of `echo hi` that stays open until the test releases it, and its reply after the tool result is "Done. What's next?"
- **WHEN** the test hook `sendUnheard` makes main stop listening to "Missed" and runs "go" in it, and the scripted server has received that request
- **AND** the test calls the test hook `holdSelectionHydrations`, clicks the "Missed" row, and waits until the test hook `selectionHydrationHeld` returns true
- **AND** the test releases the reply
- **THEN** main's selected transcript contains "Done. What's next?" and the summary "Used 1 tool", and the composer's `send` button has the label "Send message"
- **WHEN** the test calls the test hook `releaseSelectionHydrations` and waits until the renderer applied the replies
- **THEN** the composer's `send` button has the label "Send message", `.chat-header__status` does not contain "Working", the transcript has no `timeline-working` row, the "Missed" sidebar row does not have `data-sidebar-indicator="running"`, and its record from `window.piApp.getState()` has the status `idle`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/run-end.spec.ts -g "opening a thread whose run ends during the opening does not bring Working back"`

### Requirement: The turn snapshot does not hold the end of a run or the next message

pi-gui's turn capture extension SHALL start a run's closing snapshot in its `agent_settled` handler without waiting for it. So a slow closing snapshot SHALL not delay `runCompleted`, and a message sent right after the final reply SHALL start its run at once. The next run's opening snapshot SHALL wait for that closing snapshot, so the two stay in order.

#### Scenario: A slow closing capture holds neither the end of the run nor the next message

- **GIVEN** a driver with a scripted model, a turn capture observer that holds every boundary with a closing and no opening until the test releases it, and a test extension that records each `before_agent_start`
- **WHEN** the user message "first" runs and its final reply ends
- **THEN** the driver sends `runCompleted` for that run within 1 second, while the observer still holds the closing boundary
- **WHEN** the user message "second" is sent while the closing boundary is still held
- **THEN** the test extension records a second `before_agent_start` within 1 second, while the closing boundary is still held
- **AND** the observer has not received the second run's opening boundary yet
- **WHEN** the test releases the held boundary
- **THEN** the observer receives the second run's opening boundary, and the second run ends with `runCompleted`
- **AND** the observer received the boundaries in this order: the first opening, the first closing, the second opening, the second closing
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/turn-capture.test.mts "a slow closing capture holds neither the end of the run nor the next message"`

### Requirement: Slow end-of-run steps are logged

pi-gui SHALL append one JSON line with `at`, `workspaceId`, `sessionId`, `step`, `source` and `durationMs` to `<user data folder>/logs/end-of-run.jsonl` for each end-of-run step of 500 ms or more. The steps are each extension handler of `agent_end`, `agent_before_settle` and `agent_settled` (step: the event, source: the extension), and main's time from the run's end event to publishing the thread's new state (step `window-state`, source `main`).

#### Scenario: Slow end-of-run handlers are logged with their step, extension and duration

- **GIVEN** the desktop app with a scripted model and a workspace with the project extension `.pi/extensions/slow-end-of-run.ts`, whose `agent_end`, `agent_before_settle` and `agent_settled` handlers each wait 600 ms and return nothing
- **WHEN** the user sends "go" in a thread and the reply ends, and the composer shows "Send message"
- **THEN** `logs/end-of-run.jsonl` in the user data folder has three lines whose `source` ends with "slow-end-of-run.ts": one each with `step` "agent_end", "agent_before_settle" and "agent_settled"
- **AND** each of the three has `durationMs` of at least 600 and the thread's `sessionId` and `workspaceId`
- **AND** every line in the file has `durationMs` of at least 500
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/run-end.spec.ts -g "slow end-of-run handlers are logged with their step, extension and duration"`

#### Scenario: A run end that reaches the window late is logged

- **GIVEN** the desktop app with a scripted model and one thread, the model's reply to "go" stays open until the test releases it, and the workspace has the project extension `.pi/extensions/settle-marker.ts`, whose `agent_settled` handler writes a marker file in a test folder and returns
- **WHEN** the user sends "go" and the composer shows "Stop run"
- **AND** the test calls the test hook `holdSessionEvents` and releases the reply
- **AND** the test waits until the marker file exists, because pi has settled the run, and the driver creates the run's end event right after the `agent_settled` handlers return
- **AND** the test waits 1 second from then and calls the test hook `releaseSessionEvents`
- **THEN** the composer shows "Send message"
- **AND** `logs/end-of-run.jsonl` in the user data folder has a line with `step` "window-state", `source` "main", `durationMs` of at least 900, and the thread's `sessionId`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/run-end.spec.ts -g "a run end that reaches the window late is logged"`
