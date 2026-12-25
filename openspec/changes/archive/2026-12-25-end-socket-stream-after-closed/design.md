## Context

`Model::connect` (`crates/pi-remote-core/src/connection.rs`) issues `Command::stream_from_shell(SocketOperation::Connect { conn, url })`. The shell resolves that one request id again and again with `SocketEvent`s. The last one is `Closed { code }`. The connection counter `conn` already makes stale events harmless: `on_socket` ignores an event when `conn != self.conn || !self.live`.

`CoreFfi` (`src/ffi.rs`) wraps `crux_core::bridge::Bridge<RemoteCore>`. The bridge keeps a registry of open requests, keyed by `EffectId`.

The iOS shell (`apps/ios/Pi/Shell/Sockets.swift`) reports `Closed` when the socket fails or closes. When the core sends `SocketOperation::Close { conn }`, the shell forgets the connection and reports nothing more for it.

## Findings (spikes)

Spike crate: `/tmp/spike-382`, path dependency on this worktree's `pi-remote-core`, crux_core 0.20.0.

1. **crux's registry never frees a stream.** In `crux_core-0.20.0/src/bridge/registry.rs`, `resume` removes an entry only when it has turned into `ResolveSerialized::Never`. Only a `Once` does that. A `Many` stays forever, even after its receiver is gone (then it returns `FinishedMany`, but the entry stays). `Bridge`'s registry is `pub(crate)`, so it has no count or removal from outside.
2. **The leak is real today.** Through `Bridge<RemoteCore>`: load stored credentials, then 5 times resolve the connect id with `Closed { code: 1006 }` and send `Event::NetworkChanged`. Resolving each of the 5 old connect ids with `Opened` afterwards returns `Ok(())`. The bridge still holds all of them.
3. **Ending the command in the core cannot fix it.** A stream that stops after `Closed` drops its receiver, but by finding 1 the bridge entry stays. So the fix must be in the FFI layer.
4. **crux_core 0.20.0 is the newest release** (crates.io lists 0.20.0, 0.19.0, ...). No upgrade fixes it.
5. **An own registry over `Core` works.** The public API is enough: `Core::process_event`, `Core::resolve(&mut impl Resolvable<&[u8]>, &[u8])`, `Core::view`, `EffectFFI::serialize::<BincodeFfiFormat>()`, the public variants of `ResolveSerialized`, `FfiFormat`, `bridge::Request` and `EffectId`. A wrapper that implements `Resolvable<&[u8]>` calls the `Once` or `Many` closure. Results:
   - 100 cycles of `Closed { code: 1006 }` then `NetworkChanged`: 1 socket stream held at the end (crux's bridge would hold 101).
   - Opened, then heartbeat timers resolved until the core sends `Close`: 0 socket streams held.
   - A late `Closed` on the dropped id returns an empty list, and the view's connection state does not change.
6. **Dropping the entry ends the core's command.** The `Many` closure owns the channel sender (`command/context.rs`, `stream_from_shell`). `then_send` runs `stream.for_each(...)` (`command/builder.rs`). When the entry drops, the sender drops, the stream ends and the command task finishes. No change in `connection.rs` is needed.
7. **A test can see the command end.** `Command::is_done()` is public. Spike `/tmp/spike-382/tests/cmd.rs`: `RemoteCore::default().update(Event::Start, ..)`, then `update(Event::Loaded(Some(creds)), ..)` returns the connect command. Take its `Effect::Socket` request from `cmd.effects()` and resolve it with `Closed { code: 1006 }`. Then `cmd.is_done()` is `false` while the request is held and `true` after `drop(request)`. `Core` itself has no public task count, so the check runs on the command the app returns, not inside `Core`.

## Goals / Non-Goals

Goals:

- The FFI object holds the stream of a connection only while it is open.
- The bytes in and out of the FFI object stay the same as with crux's `Bridge`.

Non-Goals:

- No change to `connection.rs`, the shells, the protocol or the relay.
- No general fix for other stream effects. Socket connect is the only stream the core uses.
- No upstream patch to crux_core.

## Decisions

### 1. `CoreFfi` owns a small request table instead of `Bridge`

`src/ffi.rs`:

```rust
type Format = BincodeFfiFormat;

struct Open {
    resolve: ResolveSerialized<Format>,
    /// The connection of a socket connect stream; `None` for every other request.
    socket: Option<u32>,
}

struct Requests {
    open: HashMap<u32, Open>,
    next_id: u32,
}

pub struct CoreFfi {
    core: Core<RemoteCore>,
    requests: Mutex<Requests>,
}
```

- `update(data)`: decode the event with `Format::deserialize`. On error return an empty list. Else `core.process_event(event)`, then `self.register(effects)`.
- `resolve(id, data)`: lock `requests`. Look up `id`; when missing return an empty list (the core does not run). Call `core.resolve(&mut Output(&mut open.resolve), data)`. Remove the entry when the result is an error, when it is now `ResolveSerialized::Never`, or when `open.socket.is_some()` and `Format::deserialize::<SocketEvent>(data)` is `Ok(SocketEvent::Closed { .. })`. Unlock, then `self.register(effects)` on success, or return an empty list on error.
- `register(effects)`: for each effect, note `Connect { conn, .. }` as `socket: Some(conn)` and collect the `conn` of each `Close { conn }`. Call `effect.serialize::<Format>()`. Issue the next id. Store the entry unless it is `Never`. Push `Request { id: EffectId(id), effect }`. After the loop, remove every entry whose `socket` is one of the collected `Close` conns. Serialize the `Vec<Request<EffectFfi>>` with `Format::serialize`. On a serialize error return an empty list.
- `view()`: `Format::serialize` of `core.view()`.
- Ids ascend with `wrapping_add` and step over ids still open, as crux's `issue_id` does. An old id is never reused.
- `struct Output<'a>(&'a mut ResolveSerialized<Format>)` implements `Resolvable<&[u8]>`. `Never` gives `ResolveError::Never`. `Many(f)` calls `f`. `Once` is swapped for `Never` with `std::mem::replace` and then called. A closure error maps to `ResolveError::FinishedMany` for `Many` and `ResolveError::Never` for `Once`.

Why: crux's registry cannot be reached or changed (finding 1). This keeps the exported API and the wire format, and it uses only crux's public API. About 100 lines.

Alternatives rejected:

- A stream in the core that stops after `Closed`: it does not free the bridge entry (finding 3).
- Drop older socket streams when a new connect registers: it leaves the last stream after a final close, so a closed connection still holds one.
- A patched crux_core: a fork to maintain for a small leak.

### 2. A Rust-only count for tests

A plain `impl CoreFfi` block, not under `#[boltffi::export]`, adds:

```rust
/// How many socket connect streams the object holds; for tests.
#[must_use]
pub fn socket_streams(&self) -> usize
```

It counts entries with `socket.is_some()`. The shells do not see it.

### 3. Tests

The connect command check goes in `tests/connection.rs`. It drives `RemoteCore::default()` and `Model::default()` through `crux_core::App::update`, with the stored credentials from `paired_online`.


`crates/pi-remote-core/tests/ffi.rs` gets `mod common;` and uses `paired_online(&mut FakeDesktop::new()).store` for the stored credentials bytes. A helper starts a `CoreFfi`, sends `Event::Start`, resolves the store load with `StoreOutput::Loaded { value: Some(creds) }` and returns the connect request id. Other requests the tests do not need stay open; the count only covers socket streams.

## Review bar

The scenario checks prove, through the FFI object's bytes API:

- the number of socket streams the object holds after shell-reported closes and after a core-sent close;
- that a late output for a dropped stream returns an empty list and leaves the view bytes unchanged;
- that the app's connect command ends once its stream request is dropped (on the command itself, through `Command::is_done()`).

The existing `a_shell_drives_the_core_through_the_ffi_bridge` test and the `connection` and `reconnect` suites prove that the wire format and the reconnect rules did not change. They run in CI with the rest of the crate.

Not verified (accepted risk):

- The Swift and Kotlin shells are not run. They use the same exported API and bytes.
- Memory is not measured. The count of held socket streams stands in for it.
- That the core's command task finished is shown by the spike (finding 6), not by a scenario check. `Core` has no public count of its tasks.

## Risks / Trade-offs

- `ffi.rs` now copies a small part of crux's `Bridge`. A crux upgrade must recheck it. The exact version pin `=0.20.0` makes that a deliberate step.
- `resolve` decodes a socket output twice (once in the core, once to spot `Closed`). The cost is small next to the socket I/O.
