## Why

A long message queued from another thread makes the main pane wider than the window. The right side of the pane is then cut off: the top bar's "Workbench" button shows as "Work", and the question card and the composer are clipped. The queued row draws its text on one line (`white-space: nowrap`). Several grid containers in the composer have an implicit `auto` column. An `auto` column grows to the min-content width of its items, so the full width of that one line reaches the pane.

## What Changes

- The composer's grid containers get an explicit `minmax(0, 1fr)` column, so content inside the composer can never make it wider than the pane.
- The queued thread-message row then truncates its text with an ellipsis inside the composer, as it was meant to.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `thread-message-rows`: a long queued thread message stays on one truncated line inside the pane, with and without the side panel.

## Impact

- `apps/desktop/src/styles/main.css` only. No markup or behaviour changes.
- New test in `apps/desktop/tests/core/queued-messages.spec.ts`.
