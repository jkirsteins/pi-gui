## Why

On the iPhone, a read-only thread (a worker, a helper or a workflow subtask) does not show which model and effort it runs with. A normal thread shows both in chips next to the message box. The phone already has both values for a read-only thread. The screen just does not draw them.

## What Changes

- The read-only box shows the thread's model and effort as two chips, between the notice and the button. They have the same text and look as in a normal thread.
- The chips only show information. They open no menu, even when the desktop offers models.
- A chip whose value is missing does not show. There is no placeholder.

Not in this change: context use, the desktop app, the remote protocol, changing a worker's model from the phone, and the chips of normal threads.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the read-only box shows the model and effort of its thread.

## Impact

- App: `apps/ios/Pi/Views/ComposerBar.swift`, `apps/ios/Pi/Views/TaskPillRow.swift`, `apps/ios/Pi/Views/ThreadScreen.swift`.
- Tests: `apps/ios/PiUITests/FakeDesktopTests.swift` and its test desktop `crates/pi-remote-node/examples/fake_desktop.rs`.
- No change to the shared core, the remote protocol or the desktop app.
