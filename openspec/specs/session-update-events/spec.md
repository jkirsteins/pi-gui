# session-update-events Specification

## Purpose

TBD - created by archiving change coalesce-delta-session-updates. Update Purpose after archive.

## Requirements

### Requirement: A streaming update that changes nothing sends no session update

When pi reports a streaming update of a message that is not a text delta, such as a thinking delta or a tool-call argument delta, the driver SHALL send a `sessionUpdated` event only when the update changed the session snapshot. A text delta SHALL still send an `assistantDelta` event followed by a `sessionUpdated` event. Every other agent event SHALL send the same driver events as before.

#### Scenario: The lag workload gets at most 0.2 session updates per thinking or tool-call argument delta

- **WHEN** one lag workload run of size smoke streams reasoning chunks and tool-call argument chunks from the scripted model
- **THEN** main's lag probe summaries count `session-event:sessionUpdated` and `session-event:assistantDelta` sections
- **AND** the `sessionUpdated` calls minus the `assistantDelta` calls, divided by the number of reasoning and tool-call argument chunks the scripted model sent, is 0.2 or less
- **Verified by:** `PI_GUI_LAG_WORKLOAD_SIZE=smoke PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/perf/lag-workload.spec.ts`

### Requirement: The newest snapshot reaches the desktop before the run ends

The last `sessionUpdated` event that the driver sends before `runCompleted` SHALL carry the newest state of the session, also when thinking deltas and tool-call argument deltas came after the last text delta.

#### Scenario: The last session update before runCompleted carries the latest state

- **WHEN** a run streams the text "Hello", then 50 thinking deltas, then the text delta " world", then 30 tool-call argument deltas, and then ends with `message_end`, `turn_end`, `agent_end` with stop reason `stop`, and `agent_settled`
- **THEN** the driver sends no `sessionUpdated` event for the thinking deltas and the tool-call argument deltas
- **AND** the driver sends a `runCompleted` event, and the last `sessionUpdated` event before it has the preview "Hello world" and the status `running`
- **AND** the `runCompleted` snapshot has the preview "Hello world"
- **Verified by:** `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/session-update-events.test.mts "the last session update before runCompleted carries the latest state"`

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
