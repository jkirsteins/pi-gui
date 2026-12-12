## ADDED Requirements

### Requirement: A long queued thread message stays inside the window

A queued thread message SHALL NOT make the main pane wider than the window, whatever the length of its line. The row SHALL truncate its text inside the composer. This SHALL hold with the side panel closed and with it open.

Why: a wider pane cuts off the top bar, the question card and the composer at the right edge.

#### Scenario: A long queued thread message is truncated and the main pane fits the window

- **WHEN** a thread runs a turn and a queued thread message from "Reviewer: pi-gui landing page" holds one line of about 850 characters
- **THEN** with the side panel closed, and again after the user opens the side panel, the `.main` element's `scrollWidth` is at most its `clientWidth`, and the right edges of `.topbar`, `.conversation--composer` and `.composer__surface` are at most the right edge of `.main`
- **AND** the row's `.queued-composer-message__text` element has a `scrollWidth` greater than its `clientWidth`, and its right edge is at most the left edge of the row's `.queued-composer-message__actions` element
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/queued-messages.spec.ts -g "a long queued thread message is truncated and the main pane fits the window"`
