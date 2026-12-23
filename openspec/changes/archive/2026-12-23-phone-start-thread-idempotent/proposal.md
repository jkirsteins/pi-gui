## Why

A phone start of a worktree thread takes about 60 seconds on the desktop. When the connection drops in that time, the phone shows "Not confirmed: the connection was lost." and keeps the text. The user sends it again, and the desktop starts a second thread with its own worktree and task lead. On 2026-12-21 this made three threads from one message (11:52:01, 11:53:17 and 12:14:42).

The phone id of a start is `c<counter>`. The counter starts at `c1` again after every app restart, so the desktop cannot tell a repeat from a new start.

## What Changes

- The phone core makes each start id from 16 random bytes from the shell: `s-` and the bytes in unpadded base64url. An id is never reused, also not after an app restart. Start uploads keep using the start id as their command, so their ids become `<id>-0`, `<id>-1` and so on.
- When the connection drops after the `start_thread` went out, the phone core keeps the start pending and shows no error. When a new session is up, it sends the same `start_thread` again, with the same id and attachments. A drop while the start is still uploading stays as today ("Not sent").
- The phone core gives the start up and shows "Not confirmed: the connection was lost." only when it is replaced, revoked or refused, when the next handshake is incompatible, or when the desktop speaks a protocol version older than 8.
- The desktop remembers the answer of each phone start that passed its checks and has a version 8 id (`s-` and 22 base64url characters), in memory in `phone-start.ts`, so it lasts across phone connections. It keeps at most the 100 newest. A repeated version 8 id starts nothing. It gets the first start's answer: the same thread, or the same error. A repeat that comes while the first start runs waits for it.
- Ids of any other form are never remembered and always start fresh. A phone older than version 8 sends `c1`, `c2` and so on, and starts again at `c1` after an app restart, so its ids repeat for new starts.
- The protocol supports versions 1 to 8. Version 8 means "the desktop answers a repeated version 8 start id with the first answer". Version 7 stays the thread model version of `jk`. The wire format does not change.
- Two starts with the same text still make two threads. There is no text-based dedupe.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: start ids (and so start upload ids) come from random bytes, and a pending start survives a connection loss and is sent again.
- `desktop-remote-api`: a repeated version 8 start id gets the first start's answer and starts nothing. Other ids always start fresh.
- `remote-protocol`: the crate supports versions 1 to 8, and `START_RETRY_SINCE_VERSION` is 8.

## Impact

- `crates/pi-remote-protocol/src/lib.rs`, its README and its `versions.rs` test. The `readme.rs` test reads the range from `SUPPORTED_VERSIONS`, so it passes with the new README and does not change.
- `crates/pi-remote-core/src/app.rs`, `connection.rs`, `effects.rs`, `uploads.rs` and `tests/new_thread.rs`. `tests/pairing.rs`, `tests/screen.rs` and `tests/project_header.rs` assume 7 as the top version and move to 8 (unsupported: 9).
- `apps/desktop/electron/remote/phone-start.ts`, `apps/desktop/tests/unit/phone-start.spec.ts` and `apps/desktop/tests/unit/phone-view.spec.ts`.
- Not changed: the desktop New thread screen, phone sends into existing threads, the iOS views and the generated TypeScript and Swift types.
