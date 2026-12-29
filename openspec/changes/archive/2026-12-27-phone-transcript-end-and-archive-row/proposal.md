## Why

The user reported four faults of the phone app on 2026-12-27. Two have a known cause and are fixed here.

1. The thread screen sometimes showed an empty screen, or empty space under the last row, or hid the end of the transcript (and a card) under the composer.
   - The transcript was a lazy stack. A lazy stack guesses the height of rows it has not drawn. The bottom anchor rested on that guess. On the simulator the scroll view then rested 531 to 570 points past the last row after a thread opened, and showed no row at all after a send into a long thread.
   - The view measured the visible part of the transcript as the whole scroll view, with its parts under the header, the composer and the keyboard. So the core saw the view "at the bottom" while up to 132 points (399 with the keyboard) of the end were hidden. It did not pin and showed no jump button.
   - The scroll to the end row stopped 16 points short, because the bottom padding was outside the end row.
2. A swipe to archive a thread made its row draw on top of the row below for a moment. The swipe action was destructive, so the list slid the row away at once. But the row stayed in the core's view until the desktop answered, so the list put it back, on top of the row that had moved up.

The two keyboard faults (the keyboard stuck halfway after a drag, and the composer above a keyboard that does not show) did not reproduce on the simulator. This change does not claim to fix them.

## What Changes

- The phone transcript draws every loaded row in a plain stack. The scroll view is no longer made again on a far jump, because a scroll to the end row is exact now.
- The transcript reports to the core the part that shows between the header and the composer or the keyboard.
- The end row of the transcript holds the bottom padding.
- The row for older entries asks for them when it scrolls into view.
- The phone core takes a thread's row out of the list as soon as it sends the archive. The row comes back when the desktop refuses or the connection is lost. The row has a new field `archive_asks`.
- The thread list's Archive swipe action is destructive only when the archive does not ask first. Changes of the list's rows are animated.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `scroll-anchoring`: what the phone transcript measures, and that its end stays just above the composer.
- `remote-client-core`: an archived row leaves the list at once and returns on a refusal; `archive_asks`.
- `ios-app`: the Archive swipe action and the animated list.

## Impact

- `apps/ios/Pi/Views/ThreadScreen.swift`, `apps/ios/Pi/Views/ThreadListView.swift`.
- `crates/pi-remote-core/src/{archive.rs,header.rs,app.rs,view.rs,mirror.rs}`.
- Tests: `crates/pi-remote-core/tests/archive.rs`, `apps/ios/PiUITests/DesktopE2ETests+TranscriptEnd.swift`, `apps/ios/PiUITests/DesktopE2ETests+Archive.swift`, `apps/desktop/tests/production/ios-app.spec.ts`.
- Cost: the transcript builds every loaded row (a page is 50 entries), not only the rows on screen. This is not measured on a real phone.
