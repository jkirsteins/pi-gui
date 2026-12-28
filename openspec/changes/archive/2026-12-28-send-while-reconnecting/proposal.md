## Why

After a network switch or a return to the app, the phone can hold a dead socket for up to 20 seconds and still show "Online". While it reconnects, the composer is blocked, so the user cannot type or send. This is backlog task TASK-473.13, part of TASK-473 "pi-gui feels local".

## What Changes

- On foreground or a network change, the phone pings a live socket at once. With no frame in 2 seconds it reconnects. The banner shows "Checking" meanwhile.
- A connection attempt that has not opened after 10 seconds is given up and retried with the normal wait. A network change during an attempt starts a new one at once. After a return to the app during an attempt, the retry has no wait. Today such an attempt can hang for 60 seconds.
- The user can type and send while the phone has no connection. The message shows in the transcript with "Sends when connected" and Cancel.
- After the reconnect, waiting messages go out in order, once each, for every thread. A running thread queues them for the next turn.
- A send without an answer at the loss goes out again with the same message id. Today its text is lost.
- Waiting text messages survive an app restart, in a Keychain entry of their own. Messages with attachments wait in memory only.
- After a restart without a connection, the banner says how many messages wait, for example "2 messages send when connected."
- A waiting message never answers a card. One that cannot be sent keeps its text and shows why.
- A failed socket send is reported as a close.

No protocol change, no relay change and no desktop change. The waiting list is in the shared core, but the desktop window does not use it: its connection to main cannot be lost.

Not in this change: "Sending" and "Failed to send" rows with Retry and Edit for every message (TASK-473.7), sending while a send is pending online (TASK-473.6), attachment progress (TASK-473.24), a queued stop, card answer or model change, saved drafts, and the last thread list after an offline restart.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: the link check, the end of a stuck attempt, waiting messages, and a stale view that allows send.
- `remote-reconnect`: a silent socket is found in 2 seconds after foreground or a network change.
- `ios-app`: the composer accepts text while stale, waiting rows show, a failed socket send is a close, and waiting messages have their own Keychain entry.

## Impact

`crates/pi-client-core/src/outgoing.rs`, `crates/pi-remote-core/src/` (`app.rs`, `connection.rs`, `effects.rs`, `effect.rs`, `uploads.rs`, `view.rs`), the generated Swift bindings, `apps/ios/Pi/Shell/` (`Sockets.swift`, `CoreShell.swift`, a new `WaitingKeychain.swift`, a debug label in `Keychain.swift`), `PiApp.swift`, `RootView.swift`, `ComposerBar.swift`, `ThreadScreen.swift`, and `docs/remote-architecture.md`.
