## Why

Some programs type text for the user, such as text expanders on Windows. JavaScript stores most emoji as two units, and such a program can send the two units as two separate input events. The window gives each edit to the shared core as UTF-8 text, and UTF-8 cannot hold half an emoji. The core gets an "unknown character" mark (U+FFFD) instead of the first half, and the window writes that mark into the composer. The second half then has no partner, so the emoji is lost.

This was reproduced in the real app on macOS. No user has reported it.

## What Changes

- After an edit, the thread composer keeps the text exactly as it was typed, also when that text ends in half an emoji.
- When the second half arrives, the composer shows the whole emoji. The core gets the whole emoji and saves it in the draft.

Not in this change:

- A half that never gets its partner. It is still saved as U+FFFD.
- A test on Windows with a real typing program.
- The Rust core, the phone app, and how drafts are saved and sent.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-client-core`: adds a requirement that the window's composer keeps half an emoji until the other half arrives.

## Impact

- `apps/desktop/contracts/client-core.ts`: one line in `draftEdit`.
- `apps/desktop/tests/core/composer-draft-sync.spec.ts`: one new test.
