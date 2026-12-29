## Why

On the iPhone thread screen, the user cannot close the keyboard by dragging the transcript down, as they can in Messages. The card also sits pinned inside the composer. When the keyboard is open on a short screen, the card's options get squeezed into a tiny inner scroll area. There the user cannot see or tap the proposed replies (backlog task TASK-360.45, part of the iOS companion epic TASK-360).

## What Changes

- The transcript closes the keyboard interactively: a downward drag pulls the keyboard down with the finger and closes it.
- The card leaves the composer (and the read-only box). It becomes the last item in the transcript, drawn at full height with every option and no scroll area of its own.
- Scrolling the transcript up moves the card out of view. Scrolling back to the bottom brings the whole card back.
- When the keyboard opens, or a card arrives, while the transcript is at the bottom, it stays at the bottom, so the card stays in view.
- The debug seam that fakes stale, pending and many-option cards for UI tests moves from `ComposerBar` to `ThreadScreen`, because the card no longer goes through the composer. It gains two values, `read-only` and `late-card`, so UI tests can show a card on a read-only thread and a card that arrives after the thread opens.

Not changing: the card's look, its chevron and close buttons, the option rows, the composer's controls and the Rust core.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the card moves from the composer into the end of the transcript, and the transcript closes the keyboard on a downward drag.

## Impact

- `apps/ios/Pi/Views/ThreadScreen.swift`, `CardBar.swift`, `ComposerBar.swift`, `TaskPillRow.swift` (`ReadOnlyBox`).
- `apps/ios/PiUITests/DemoTests+Composer.swift`, `DemoTests.swift`.
- No change to `crates/pi-remote-core` or the protocol.
- TASK-360.34 (phone composer attachments) also edits `ComposerBar.swift`. Whichever lands second merges `jk` and resolves the conflict.
