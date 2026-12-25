## Why

Each phone connection attempt leaks one socket stream resolver in the FFI bridge (TASK-382, a review note from PR #137). `Model::connect` asks the shell for a stream of socket events. crux_core 0.20.0's `Bridge` keeps a stream resolver until the process ends, even after the connection closed. On a flaky network the phone reconnects often, so the leak grows for the life of the app.

## What Changes

- `CoreFfi` (`crates/pi-remote-core/src/ffi.rs`) stops using crux's `Bridge`. It keeps its own small table of open requests over `crux_core::Core`.
- The table drops the stream of connection N when the shell reports `Closed` on it, or when the core asks the shell to `Close` connection N.
- Dropping the stream also ends the core's command for it: the stream sees its end and the command finishes.
- A late event for a dropped stream is ignored: `resolve` returns an empty list and the core does not run.
- The bytes the shell sends and gets stay the same. Reconnect, backoff, close-code rules and stale-event handling do not change.
- `CoreFfi` gets a Rust-only method `socket_streams()` that counts the socket streams it holds, for tests. It is not exported to the shells.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-client-core`: a new requirement that the FFI object frees the stream of a closed connection.

## Impact

- `crates/pi-remote-core/src/ffi.rs` (rewritten), `crates/pi-remote-core/tests/ffi.rs` (new tests), `crates/pi-remote-core/tests/connection.rs` (adds one test that the connect command ends once its stream is dropped; no behaviour change).
- No change to the Swift or Kotlin shells, the protocol, the relay, or `connection.rs`.
