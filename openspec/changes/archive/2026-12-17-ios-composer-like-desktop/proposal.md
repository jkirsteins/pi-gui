## Why

The phone's composer is a plain text field with text buttons under it. It does not look like the desktop composer, its buttons are smaller than a finger, and it does not show what the thread is doing. The user wants the phone to feel like the same product as the desktop (TASK-360.32, part of epic TASK-360).

The iOS UI test command also creates, cold-boots and deletes a new simulator on every run. That makes every focused UI test slow. The epic workflow now allows one focused UI test per screen scenario, so the command must reuse one simulator.

## What Changes

- `apps/ios/scripts/ios.mjs test` reuses one named simulator per worktree. It creates the simulator on first use, boots it when it is not booted, keeps it booted, and resets the app's data before each run. It never deletes it. A new command `ios.mjs prune-simulators` deletes these simulators when their worktree folder is gone.
- The protocol's `ThreadSummary` gets two optional fields: `model` and `thinking_level`. They use serde defaults and are left out when empty, so the protocol version does not change.
- The desktop fills them from the session's model settings in `phone-projection.ts`.
- A debug-only launch seam, `PI_TEST_COMPOSER`, lets a UI test draw the composer stale or pending, because the demo is never stale and answers at once.
- The core's `ComposerView` gets `model`, `thinking_level`, `running` and `stale`.
- The iOS composer becomes one rounded framed box, like the desktop composer:
  - the card row at the top, as a rounded inset bar with the heading, a chevron that shows or hides the options, and an x that closes the card;
  - a multi-line field that grows, with the desktop placeholder;
  - a bottom row with the model and effort chips (display only), a spinner while the thread runs, a disabled `+` button and a square Send button with an up arrow.
- While the thread runs, the primary button is Stop when there is no input, and Steer with a Queue button next to it when there is input.
- While the view is stale (offline, reconnecting or waiting for a snapshot), the field and buttons are disabled. The command error stays visible above the box.
- A streaming reply shows a small activity mark. A pending command shows a spinner in the Send button, and a pending card answer shows a spinner in the card row.
- Every tappable control in the composer box and the card row has the 44 by 44 point touch size from the theme.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the composer's look and its Steer, Queue and Stop rules; the layout and touch rules cover the composer; the UI test command reuses one simulator.
- `remote-protocol`: `ThreadSummary` may carry the model and the thinking level.
- `desktop-remote-api`: the projection fills the model and the thinking level.
- `remote-client-core`: the composer view carries the model, the thinking level, whether the thread runs, and whether the view is stale.

## Impact

- `apps/ios/scripts/ios.mjs`, `apps/ios/scripts/ios.test.mjs`
- `crates/pi-remote-protocol/src/envelope.rs` and its generated TypeScript and Swift types
- `apps/desktop/electron/remote/phone-projection.ts`
- `crates/pi-remote-core/src/view.rs`, `app.rs`, `demo.rs`
- `apps/ios/Pi/Views/ComposerBar.swift`, `CardBar.swift`, `ThreadScreen.swift` (small edit), a new `StreamingMark.swift`
- `apps/ios/PiUITests/DemoTests.swift`, `LayoutTests.swift`
- Out of scope: model and thinking pickers, attachments (TASK-360.34), the look of the card's answer controls and the transcript (TASK-360.33).
