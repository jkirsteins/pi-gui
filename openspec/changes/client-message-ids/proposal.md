## Why

A message has no id from its sender. The driver links a queued message to pi's user message by exact text. When pi changes the text (a prompt template, an extension, an attached file), the message stays in the queue list after pi took it. The desktop also cannot see that the phone sent the same message twice. The next slices of epic TASK-473 (sending row, retry, resend after a reconnect) need an id to match against. This change is backlog task TASK-473.12.

## What Changes

- The shared Rust core makes one id for each message the user sends in an open thread: send, steer and queue, on the desktop and on the phone. The id is `m-` and 32 hex characters, from 16 random bytes of the surface.
- The id goes with the message through IPC or the remote protocol to main, the driver and pi. The queue entry and the transcript entry have the same id on both surfaces, also after a restart.
- The driver writes the id onto pi's own user message object. pi saves it in the session file. The id is removed before each model request.
- The driver takes a message out of the queue by its id, never by its text.
- A repeated id is sent once. The repeat gets the normal accepted answer. When a send fails, its id is free again, so a later retry can use it.
- Protocol version 16: the phone sends the message id as the command id, and transcript entries carry `message_id`. Older phones and older desktops work as before.

What the user sees during a send does not change. One visible fix: a queued message whose text pi changes now leaves the queue when pi takes it.

Not in this change: the sending row, Failed, Retry and Edit (TASK-473.7); the real outcome of a send (TASK-473.3); the automatic resend after a reconnect (TASK-473.13); an id for the first message of a new thread; the race of a queue edit with delivery (TASK-349, TASK-299).

## Capabilities

### New Capabilities

- `message-ids`: one id per sent message, the same id in the queue and the transcript, matching by id, and one send per id.

### Modified Capabilities

- `shared-client-core`: the core makes the message id on both surfaces.
- `remote-protocol`: version 16 with message ids; the version 15 requirement no longer states the current range.
- `remote-client-core`: send, steer and queue use the message id as the command id from version 16.
- `desktop-remote-api`: transcript entries carry the message id from version 16.

## Impact

- Rust: `crates/pi-client-core` (new `message_id.rs`), `crates/pi-client-wasm` (`send_begin`), `crates/pi-remote-core` (`app.rs`, `effects.rs`, `uploads.rs`), `crates/pi-remote-protocol` (`lib.rs`, `envelope.rs`, `README.md`, `generated/`).
- Driver: `packages/session-driver` types, `packages/pi-sdk-driver` (new `compat/pi-message-id.ts`, `session-supervisor.ts`, `session-supervisor-utils.ts`, `process/protocol.ts`).
- Desktop: `contracts/client-core.ts`, `contracts/ipc.ts`, new `contracts/message-id.ts`, `use-session-composer.tsx`, preload and IPC validation, `application/app-store.ts`, `main.ts`, the composer and timeline owners, new `conversation/sent-messages.ts`, `remote/phone-commands.ts`, `remote/phone-projection.ts`, `remote/phone-view.ts`, `runtime/runtime-driver.ts`.
- Saved data: a user message in a pi session file gets one extra field, `clientMessageId`. Old files stay valid. pi's terminal app ignores the field.
- pi is not patched.
