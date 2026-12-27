## 1. Transcript end

- [x] 1.1 Reproduce on the simulator with a real desktop: log the scroll geometry, record the screen, and find the cause.
- [x] 1.2 Write `DesktopE2ETests.testTranscriptEndStaysAboveComposer` and its Playwright test. See it fail on the old view ("the transcript ends 570 points above the composer").
- [x] 1.3 In `ThreadScreen.swift`: a plain stack, the geometry without the inset parts, the bottom padding in the end row, the older row asks on scroll visibility, no scroll view restart on a far jump.
- [x] 1.4 Run the new test and "the simulator app jumps to the latest, keeps a drag during a stream and lands a send at the bottom".

## 2. Archive row

- [x] 2.1 Record the swipe on the simulator with the desktop's answer held, and find the cause.
- [x] 2.2 Write the core tests in `crates/pi-remote-core/tests/archive.rs`. See them fail.
- [x] 2.3 In the core: the row leaves the list while its archive waits or was taken, `archive_asks`, and the cleanup on a change and on a snapshot.
- [x] 2.4 In `ThreadListView.swift`: the destructive role only for an archive that does not ask, and the animation by row ids.
- [x] 2.5 Write `DesktopE2ETests.testArchivedRowLeavesTheListAtOnce` and its Playwright test, and run it.

## 3. Close

- [x] 3.1 Run `pnpm check`, `node apps/ios/scripts/ios.mjs lint`, `cargo test -p pi-remote-core -p pi-client-core`, `pnpm check:rust` and the OpenSpec validation.
