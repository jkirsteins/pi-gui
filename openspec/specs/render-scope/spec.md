# render-scope Specification

## Purpose

Which parts of the window re-render for a state push or a key press, and that row time labels keep advancing.

## Requirements

### Requirement: A push re-renders only the changed thread's row

When a state push changes one thread that is not selected, the window SHALL re-render that thread's sidebar row and the rows of the threads it is nested under, whose status marks roll up from it. It SHALL NOT re-render the sidebar rows of other threads or the conversation timeline.

"Render counting is on" means `PI_APP_TEST_RENDER_COUNTS=1`: the page counts committed renders in `__piRenderCounts` under `sidebar`, `timeline`, `composer` and `row:<workspaceId>:<sessionId>`. Reset: set it to `{}`.

#### Scenario: A push for one thread re-renders only that thread's row

- **WHEN** render counting is on, a workspace has five unpinned threads A, B, C, D and E created today, E is selected and idle, the counts are reset, and thread A gets 20 `assistantDelta` events, each followed by a `sessionUpdated` event with status running
- **THEN** thread A's row shows it running (`data-sidebar-indicator="running"`)
- **AND** the count of A's row is at least 1, the counts of the rows of B, C, D and E are 0, and the `timeline` count is 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/render-scope.spec.ts -g "a push for one thread re-renders only that thread's row"`

### Requirement: Typing re-renders neither the sidebar nor the timeline

A key press in the thread composer SHALL NOT re-render the sidebar or the conversation timeline. While threads stream, the sidebar SHALL re-render at most once per state push the window receives.

#### Scenario: Typing while two threads stream

- **WHEN** render counting is on, a workspace has five unpinned threads A, B, C, D and E created today, E is selected and idle, a test wraps main's `webContents.send` for the window to log the time of each state push, a timer in main gives threads A and B an `assistantDelta` and a running `sessionUpdated` event every 15 ms, a page listener counts the state pushes the window receives, the counts are reset together with that listener's count, and 40 characters are typed into the composer with no delay
- **THEN** the composer shows the 40 characters and the `composer` count is at least 20
- **AND** the `timeline` count is 0, the counts of the rows of C and D are 0, and the `sidebar` count is at most the number of pushes the page listener counted
- **AND** each logged push comes at least 48 ms after the one before it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/render-scope.spec.ts -g "typing while two threads stream"`

### Requirement: Row time labels keep advancing

A sidebar thread row's time label (for example "now" or "5m") SHALL advance with the clock even when nothing re-renders the row.

#### Scenario: An idle row's time label advances without a row render

- **WHEN** render counting is on, the window's page clock is installed and paused, thread A was last used now and its row's time label shows "now", the counts are reset, and the page clock runs 5 minutes forward
- **THEN** A's row time label shows "5m"
- **AND** the count of A's row is 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/render-scope.spec.ts -g "an idle row's time label advances without a row render"`
