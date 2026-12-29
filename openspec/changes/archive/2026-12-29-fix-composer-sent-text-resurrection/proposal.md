## Why

On desktop, text the user sent can come back into the composer. A second Enter can then send it twice. This breaks P5 of epic TASK-473: a late echo never brings sent text back.

The cause is in the shared client core (`crates/pi-client-core/src/drafts.rs`, `DraftSync`). The window saves the draft 350 ms after typing. Main stores it and queues a state push with a new sync nonce and the source "persist". If the user presses Enter before that push arrives, `clear_for_submit` empties the composer and marks every local edit as acknowledged. When the push arrives, `host_snapshot` sees a new nonce and no pending edit, so it adopts the old text. Main then clears its draft without a new nonce, so the window never corrects it.

A core test proves this on current `jk` (see design.md). The phone is not affected: its composer never adopts a draft from the host.

## What Changes

- After a send, the core ignores a host draft update of the source "persist", "state" or "command" when its text is the text just sent to the same thread. The composer stays empty.
- The guard is bounded. In another thread, or from another source (for example "extension-editor-text"), a host draft equal to the sent text is still adopted.
- The guard ends when the composer text changes, for example when the user types.
- The fix is in `crates/pi-client-core` only. No TypeScript or Swift logic changes.

## Capabilities

### New Capabilities

### Modified Capabilities

- `shared-client-core`: the core keeps sent text out of the composer when a draft update from before the send arrives late.

## Impact

- Code: `crates/pi-client-core/src/drafts.rs`, a new test file `crates/pi-client-core/tests/draft_submit.rs`.
- Desktop window: gets the fix through `crates/pi-client-wasm`, with no TypeScript change. Its existing draft spec must still pass.
- Phone: the phone core does not call `DraftSync`. Its existing test suite must still pass.
- Out of scope: main process changes (main still clears the draft without a new nonce; the core guard makes that harmless), other epic slices.
