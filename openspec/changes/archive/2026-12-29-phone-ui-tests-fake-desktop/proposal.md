# Phone UI tests without a desktop

## Why

An iPhone UI test can see projects and threads only when a real desktop app runs beside it. So the thread list and the thread screen lost their UI tests when the phone demo was removed. New tests are slow and hard to write.

## What Changes

- A small test program on the Mac plays the desktop and the relay. It serves one project, enough threads to scroll, one running thread, one thread that needs the user, and a transcript. It accepts a sent message and shows it back.
- `ios.mjs test` starts the program, gives the tests its pairing, and the program ends with the run.
- Three UI tests run in the normal test command: the thread screen's subtitle, the large "Threads" title that shrinks on scroll, and a sent message that shows in the thread.
- No change to the app, its core or its build. No new test switch.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the UI tests get a fake desktop, and three UI tests use it.

## Impact

- New: `crates/pi-remote-node/examples/fake_desktop.rs`, `apps/ios/PiUITests/FakeDesktopTests.swift`, `apps/ios/scripts/fake-desktop.test.mjs`.
- Changed: `apps/ios/scripts/ios.mjs`, `apps/ios/README.md`.
- No new dependency. The first `ios.mjs test` in a worktree also builds the program for the Mac.
