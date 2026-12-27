## Why

On the phone, a card holds only its heading and options. Its context lives in the transcript, in the question record above the card. On 2026-12-27 the phone showed a subtask lead's "Does this capture what you want?" card in an epic workflow thread with no record above it, so the user could not answer from the phone (TASK-518). Also, when later messages push the record up, the card gives no hint where its context is.

## What Changes

- The desktop keeps the phone's copy of a workflow thread or entry point current when it writes a mirrored question record into it. Today it writes the record without listening to that thread, so a thread that the desktop has not opened since start keeps a stale transcript, and the phone never gets the record.
- The phone core tells the shell which transcript entry holds the open card's context. It gets a `ShowCardContext` event that stops following the bottom and asks the shell to scroll to that entry.
- The iOS card bar gets a "Show context" button. It shows only when the card's record has context and is loaded. A tap scrolls the transcript to the record.
- The phone protocol does not change. The card holds no context.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-api`: a mirrored question record reaches the phone as soon as it is written, also for a thread that the desktop has not opened since start.
- `remote-client-core`: the card view names the entry of its record's context, and a new event scrolls to it.
- `ios-app`: the card bar has a "Show context" button.

## Impact

- `apps/desktop/electron/application/app-store.ts`: the workflow owner's `appendQuestionRecord` host function.
- `crates/pi-client-core/src/viewport.rs`, `crates/pi-remote-core/src/{app.rs,view.rs,effects.rs}`: card view field, scroll field, event.
- `apps/ios/Pi/Views/{CardBar.swift,ThreadScreen.swift}`: the button and the scroll.
- Tests: `apps/desktop/tests/core/epic-workflow.spec.ts`, `crates/pi-remote-core/tests/cards.rs`, `apps/desktop/tests/production/ios-app.spec.ts`, `apps/ios/PiUITests/DesktopE2ETests.swift`.
