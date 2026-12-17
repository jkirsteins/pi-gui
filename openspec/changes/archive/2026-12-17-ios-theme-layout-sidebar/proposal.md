## Why

The iOS companion app looks like a walking skeleton, and its thread list does not look like the desktop sidebar. The Back button in a thread screen does not work (TASK-360.27): the connection banner sits over the navigation bar and takes the taps on Back.

This is TASK-360.31, a work-in-progress step of the iOS epic TASK-360. TASK-360.32 (composer) and TASK-360.33 (transcript and cards) build on it.

## What Changes

- **Thread list as the desktop sidebar.** A header per project, the threads in the desktop's order, and on each row the status mark, the title, the backlog task and the stage badge. A tap opens the thread.
- **Back.** The banner moves under the navigation bar, so Back returns to the thread list.
- **Layout.** On pairing, the thread list and a thread screen, no element overlaps another or leaves the window, on the default simulator. Every hittable button, text field, link and switch on pairing, every thread row, and every button in a thread screen's navigation bar is at least 44 x 44 points.
- **Core rows.** The Rust core gives each thread row its status mark and stage badge.

Not changing: the composer, transcript and cards (TASK-360.32, TASK-360.33). No wire protocol change and no desktop change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the thread list as the desktop sidebar, a working Back button, and a layout and touch-size check.
- `remote-client-core`: each thread row carries the sidebar's status mark and stage badge.

## Impact

- `crates/pi-remote-core`: `view.rs`, `mirror.rs`, `tests/mirror.rs`.
- `apps/ios`: views under `Pi/Views` and `Pi/Theme`, UI tests under `PiUITests`, `scripts/ios.mjs`, `README.md`.
