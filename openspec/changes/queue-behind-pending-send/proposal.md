## Why

While a send is pending, the user cannot send the next message. On the desktop, Enter does nothing. On the phone, the send button is off until the desktop answers, and during an upload nothing can be sent at all. A send can be pending for many seconds: pi starts up, or a picture uploads over a slow network.

Only lifting this block would be wrong. Tests on today's code show that main can then hand the second message to pi before the first, lose a file that was added in between, and delete text typed since.

Backlog task: TASK-473.6.

## What Changes

- The next message can be sent while an earlier one is pending, on the desktop and on the phone. It shows at once as "Sending", and the message box is empty again.
- Messages of one thread reach pi in the order they were sent, also when some come from the phone. Other threads do not wait, except that the phone still uploads the files of one message at a time.
- Each message carries only its own files. Files, text and a queued-message edit that the user adds later stay as they are.
- When a message fails, it stays in its thread with its reason and the next one still goes out.
- Commands that only the window handles, like `/tree`, run at once. A shell or extension command holds the next message only until it runs, not until it ends.
- On the phone, a message whose upload the desktop refuses becomes a failed message in its thread. Today its files go back into the message box, which can now hold the next message.
- With a desktop older than protocol version 16, the phone keeps today's rules for messages with files: no other send during the upload, and a refused upload gives the files back.

Not in this change: cancel or edit of a message that waits on the desktop, parallel uploads, marks on attachments (TASK-473.24), queue rows and card answers (TASK-473.23), Stop, the rules of Retry and Edit, and pi's own queue.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `composer-send`: a pending send no longer blocks the next one; the order of messages in main. "A pending send does not block the next one" replaces "A send is pending until main takes the message".
- `shared-client-core`: the guard against late drafts covers every pending send.
- `remote-client-core`: sending during an upload, and what a refused upload leaves.
- `ios-app`: the send button while a message is pending.

## Impact

- Desktop main: `electron/conversation/app-store-composer.ts`, `electron/application/app-store.ts`, `electron/ipc/register-desktop-ipc.ts`.
- Session driver: `packages/pi-sdk-driver/src/session-supervisor.ts` reports the start of a shell command. The comment of `onAccepted` in `packages/session-driver/src/types.ts` says so.
- Desktop window: `use-session-composer.tsx`, `use-slash-menu.tsx`, `composer-panel.tsx`, `action-tracker.ts`, `use-desktop-actions.ts`.
- Shared core: `crates/pi-client-core` `drafts.rs` and `outgoing.rs`, `crates/pi-client-wasm/src/client.rs`.
- Phone core: `crates/pi-remote-core` `app.rs`, `uploads.rs`, `waiting.rs`. Phone app: `ComposerBar.swift`.
- No protocol change and no change of saved data.
