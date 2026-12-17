# Design

## Context

See proposal.md for why. The binding decisions of epic TASK-360 are in `docs/remote-architecture.md` ("Confirmed decisions"). The ones that shape this design:

- The desktop is the source of truth. The phone mirrors what the desktop projects and sends commands. While offline it shows its last view, stale and read-only (decision 1).
- The phone logic is a Rust Crux core, not iOS-specific, so other native pi-gui clients can reuse it (decision 4).
- One shared protocol crate owns wire types, the handshake and framing (decision 5). `crates/pi-remote-protocol` is sans-IO: the caller passes in random seeds and bytes.
- The relay protocol for phones is fixed by TASK-360.3 (`openspec/changes/relay-worker/design.md` in the sibling worktree, one phone per room). The TASK-360.3 lead sent the final phone side on 2026-12-14, and the user approved that design the same day:
  - A room holds one desktop and one phone.
  - The phone connects to `wss://<host>/v1/rooms/<room id>/phone/<phone id>`. The phone id is 16 random bytes made once per pairing, as unpadded base64url, so it matches `[A-Za-z0-9_-]{22}`. A new pairing makes a new id. A phone URL without an id gets HTTP 404. The phone keeps it with the pairing and sends it on every connect. The relay uses it only to tell "same phone, replace the socket" from "another phone, refuse" while a phone socket is open, and forgets it when the socket closes. It is not a credential: Noise still proves the phone.
  - The same phone connecting again replaces its old socket, and the relay closes the old one with 4409 `replaced`. The relay never lets one phone replace a different phone: 4409 only happens for the same phone id.
  - A dead socket (for example of an older pairing) holds the room for at most 15 s without pings.
  - Another phone is refused with 4403 `another phone connected` while a phone socket is open. The client backs off after it.
  - The relay's first message is the text `{"type":"presence","desktop":"online"}` or `...:"offline"}`, and more presence messages follow.
  - Binary frames are plain Noise messages of the protocol crate, with no header, both ways, at most 65535 bytes (else 4413).
  - The phone starts a new handshake after each `online`.
  - The phone sends the text `ping` as soon as the socket opens, then every 5 s, and ignores `pong`. A relay spike showed that a client that sent nothing yet may never see a close the relay sends to a hibernating socket. A phone silent for 15 s is closed with 4408.
  - Rate limit: 100 messages at once, then 50 per second (else 4429). 4401 is for desktop auth only.
  - The phone closes its socket when the desktop refuses the Noise handshake, so another phone can take the slot.
- The desktop already pushes state to windows as numbered changes with catch-up after a gap (`openspec/specs/state-pushes/spec.md`): each push has a sequence number, a change names the push it applies to, and a window that sees another base ignores the change and asks for a full push. A paired phone is one more such view (epic, "Repository context"). The projection rules below copy that model.

## Goals / Non-Goals

Goals: the scenarios in `specs/remote-client-core/spec.md` and the two modified scenarios in `specs/remote-protocol/spec.md`.

Non-goals (each is also in the left-out list at the end):

- No real WebSocket, keychain, clock or random source in the crate. The shell (or a later Rust middleware) performs the effects.
- No desktop side of the projection. TASK-360.5 builds it against the wire types and the README rules.
- No cards, new threads or push registration payloads (TASK-360.9, .11, .12).
- No iOS app, xcframework, Swift package or Xcode build (TASK-360.8).
- No CI work and no non-macOS builds. The Linux `cargo check` only proves acceptance criterion 7; nothing is built or shipped for Linux.

## Pre-design spikes

All spikes ran on 2026-12-14 on this Mac (macOS 27, Apple silicon, Rust 1.95.0) in throwaway folders `/tmp/pi-core-spike/` and `/tmp/ts-spike/`, with a path dependency on this worktree's `crates/pi-remote-protocol` (read only).

| #   | Assumption                                                                                                                                                                                                                                     | Versions                                                        | Result                                                                                                                                                                                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `pi_remote_protocol::Session` and `Initiator` are `Send + Sync`, so a Crux `Model` can hold them (Crux middleware needs a `Send + Sync` model).                                                                                                | snow 0.10.3                                                     | Holds: a compile-time `assert_send`/`assert_sync` check passed.                                                                                                                                                                                                                                                              |
| 2   | Custom Crux operations work for a socket (one stream request resolved many times), secure storage, randomness and a timer, with `#[effect(facet_typegen)]` and `Facet` derives on the operation types.                                         | crux_core 0.20.0, facet 0.46.5                                  | Holds. `Command::stream_from_shell(SocketOperation::Connect{..})` stayed alive across many `Core::resolve` calls. `request_from_shell` for random bytes, storage and timer, `notify_shell` for socket sends.                                                                                                                 |
| 3   | A test can drive the whole pairing through `Core::process_event` and `Core::resolve` with fixed random bytes and a fake desktop that runs `pi_remote_protocol::respond`, and can fire timers by hand (deterministic time).                     | crux_core 0.20.0                                                | Holds. The core decoded the `PIR:` code, built `wss://relay.test/v1/rooms/room1/phone`, ran `initiate` with a seed from the random effect, `finish`ed the desktop's reply, decrypted a `StateSnapshot`, and saved credentials; two timer resolves gave two ticks. The `testing` feature of crux_core is not needed for this. |
| 4   | A stream request can be resolved many times through the FFI bridge, with the JSON format and with the default bincode format through a `#[boltffi::export]` struct.                                                                            | crux_core 0.20.0, boltffi 0.32.1, bincode 1.3.3                 | Holds. The socket request id was resolved with `Opened` and then a presence text, and the core's next request (random bytes) came back. Bincode `Request<EffectFfi>` and the view model decode in Rust.                                                                                                                      |
| 5   | facet typegen writes Swift for the event, the view model and every custom operation, and leaves out event variants marked `#[serde(skip)] #[facet(skip)]`.                                                                                     | crux_core 0.20.0 feature `facet_typegen`, facet_generate 0.19.1 | Holds. All five operation types and `ViewModel` were in the Swift output; `enum Event` had only the shell variant, with serialize index 0. The `#[effect(facet_typegen)]` code is behind the crate's own `facet_typegen` feature: without it, `register_app` does not compile (`Effect: Export` missing).                    |
| 6   | The core compiles for a non-Apple target.                                                                                                                                                                                                      | target `x86_64-unknown-linux-gnu` (rustup, 2 s download)        | Holds. `cargo check --lib --target x86_64-unknown-linux-gnu` of the spike (crux_core, boltffi scaffolding, the protocol crate) finished in 21 s. Note: on Apple targets the tree has `core-foundation-sys` (through crux_core's `chrono` and `iana-time-zone`), so a crate-name deny list would be wrong.                    |
| 7   | typeshare generates TypeScript and Swift for the projection types: newtype variants of an adjacently tagged enum that hold structs, `Option<Vec<_>>`, unit-only string enums, a unit variant in a tagged enum. Decoders ignore unknown fields. | typeshare 1.0.5, typeshare-core 1.13.4                          | Holds. `{"type":"state_snapshot","content":StateSnapshot}`, string enums such as `ThreadStatus.Idle = "idle"`, `{"type":"stop"}` for a unit variant. A `state_change` with an unknown field decoded.                                                                                                                         |
| 8   | The desktop's thread statuses.                                                                                                                                                                                                                 | `packages/session-driver/src/types.ts:27`                       | `SessionStatus = "idle" \| "running" \| "failed"`.                                                                                                                                                                                                                                                                           |

## Decisions

### 1. Crate, dependencies and features

- `crates/pi-remote-core/`, package `pi-remote-core`, added to the root `Cargo.toml` members. Workspace edition, rust-version, license and publish.
- `[lib] crate-type = ["lib", "staticlib", "cdylib"]`, as in the spike, so TASK-360.8 can pack it.
- Dependencies: `crux_core = "=0.20.0"`, `facet = "=0.46.5"`, `boltffi = "=0.32.1"`, `serde = { version = "1", features = ["derive"] }`, `serde_json = "1"`, `data-encoding = "2"`, `pi-remote-protocol = { path = "../pi-remote-protocol" }`.
- Feature `facet_typegen = ["crux_core/facet_typegen"]`.
- Dev dependencies: `bincode = "=1.3"` (the version crux_core already uses).
- `[[test]] name = "typegen"`, `required-features = ["facet_typegen"]`, so plain `cargo test` and `cargo clippy --all-targets` skip it, and the portability script runs it with the feature.
- No source is copied from the Crux examples. The FFI object is written new on the documented `Bridge` API, so TASK-368 (license notice for copied Crux sources) stays limited to the spike.

### 2. Effects

The `Effect` enum (`#[effect(facet_typegen)]`) has exactly five variants. Every operation and output type derives `Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq`; enums with data have `#[repr(C)]`.

| Variant  | Operation                                                                                                                                                          | Output                                                                                              | Used for                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `Render` | `RenderOperation`                                                                                                                                                  | -                                                                                                   | after every state change                                       |
| `Socket` | `SocketOperation::Connect { conn: u32, url: String }` (stream), `SendText { conn, text }`, `SendBinary { conn, bytes: Vec<u8> }`, `Close { conn }` (notifications) | `SocketEvent::Opened`, `Text { text: String }`, `Binary { bytes: Vec<u8> }`, `Closed { code: u16 }` | the one relay WebSocket                                        |
| `Store`  | `StoreOperation::Load`, `Save { value: Vec<u8> }`, `Delete`                                                                                                        | `StoreOutput::Loaded { value: Option<Vec<u8>> }`, `Done`                                            | one secure slot for the credentials                            |
| `Random` | `RandomOperation { len: u32 }`                                                                                                                                     | `Vec<u8>`                                                                                           | phone key (32), phone id (16), handshake seed (32), jitter (4) |
| `Timer`  | `TimerOperation { ms: u32 }`                                                                                                                                       | `()`                                                                                                | retry wait, heartbeat, demo tick                               |

- `conn` is a counter in the model, raised for every new connect. The core ignores socket events, random bytes and timers that belong to an old connection or an old timer generation. So no request is ever cancelled, and a late answer is harmless.
- The shell reports `Closed { code }` for every end of the socket, including errors (it uses 1006 when there is no code).
- The relay close codes with their own rule are one named constant table in `src/connection.rs`:

  ```rust
  pub enum CloseRule { Replaced, OtherPhone }
  pub const RELAY_CLOSE_RULES: &[(u16, &str, CloseRule)] = &[
      (4409, "replaced", CloseRule::Replaced),
      (4403, "another phone connected", CloseRule::OtherPhone),
  ];
  ```

  `Replaced` ends retrying (Decision 4): another connection of this same phone holds the room, and retrying on its own would make the two replace each other in a loop. `OtherPhone` shows `InUseElsewhere` and keeps the normal backoff, with an immediate retry on foreground or a network change. The relay lead suggested making 4403 final until foreground; the task lead kept the backoff. Reason: the usual 4403 case is a dead socket of an older pairing, which frees the room within 15 s while the app is already in the foreground. A foreground-only retry would leave the user stuck there. The backoff cannot loop, because 4403 never displaces the other phone. Every code not in the table is a lost socket.

- Time is only timers. The core never needs the current time: `initiate` takes no time, and the heartbeat counts timer ticks.
- A random answer with the wrong length counts as a failed connect attempt (backoff).

### 3. Events

Shell events come first in `Event`, so their serialize index is stable, and are the only ones in the generated Swift:

`Start`, `Pair { code: String }`, `StartDemo`, `Foreground`, `NetworkChanged`, `OpenThread { thread: String }`, `CloseThread`, `LoadOlder`, `Send { text: String }`, `Steer { text: String }`, `Queue { text: String }`, `Stop`.

Internal events follow, each with `#[serde(skip)] #[facet(skip)]`: storage answers, random answers (tagged with `conn` or the timer generation), socket events (tagged with `conn`), and timer firings (tagged with a kind and a generation).

### 4. Connection states

The view model's `connection` is one of:

| State                                                       | Meaning                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Starting`                                                  | before `Start` has loaded storage                                                                                                                                                                                                                                                          |
| `Unpaired`                                                  | no credentials and no pairing in progress                                                                                                                                                                                                                                                  |
| `Connecting`                                                | first attempt since `Start` or `Pair`: socket opening, or handshake in flight                                                                                                                                                                                                              |
| `Online`                                                    | the desktop accepted the handshake                                                                                                                                                                                                                                                         |
| `DesktopOffline`                                            | the socket is open and the relay says no desktop is there                                                                                                                                                                                                                                  |
| `Reconnecting { attempt: u32 }`                             | after a lost socket, a failed attempt or a desktop restart, until the next accepted handshake. `attempt` is the number of failed attempts in a row (0 while the handshake after a desktop restart is in flight)                                                                            |
| `InUseElsewhere { retrying: bool }`                         | another connection holds the room. `retrying: false` after `Replaced` (4409: another connection of this phone, for example another copy of the app with the same credentials), with no automatic retry. `retrying: true` after `OtherPhone` (4403: another phone), with the normal backoff |
| `Incompatible { phone: VersionView, desktop: VersionView }` | no common protocol version; `VersionView { min: u32, max: u32 }`                                                                                                                                                                                                                           |
| `Revoked`                                                   | the desktop refused a phone that had stored credentials                                                                                                                                                                                                                                    |
| `Demo`                                                      | the demo host runs                                                                                                                                                                                                                                                                         |

Separately, `pairing_error: Option<PairingError>` with `InvalidCode` and `Refused`.

Transitions:

- `Start` (only in `Starting`): `Store::Load`. Credentials that decode -> `Connecting` and connect. Nothing, or bytes that do not decode -> `Unpaired`.
- `Pair { code }` is accepted only without stored credentials (`Unpaired`, `Revoked`) or in `Demo` (which it ends). Otherwise it is ignored. A code that `PairingPayload::decode` refuses sets `pairing_error = InvalidCode` and changes nothing else. A valid code clears `pairing_error`, asks for 32 random bytes for the phone key (`StaticKeypair::from_private`), then 16 random bytes for the phone id (unpadded base64url, 22 characters), then connects. The pending pairing, with its key and phone id, lives in memory only until the desktop accepts.
- URL: the payload's relay URL with one trailing `/` removed, plus `/v1/rooms/<room id>/phone/<phone id>`. Every connect of a pairing uses the same phone id. The desktop (TASK-360.6) puts the base URL of the relay in the payload; the README says so.
- `Opened`: send `ping` at once and start the heartbeat (Decision 5). The core waits for presence.
- Presence `offline` -> `DesktopOffline`. Any session or handshake is dropped (see "session end" below). The socket stays open.
- Presence `online` (also while online, because a new desktop process may be there): drop any session, ask for a 32-byte seed, call `initiate` with `SUPPORTED_VERSIONS` and, while pairing, the secret; send the first message. The label is `Connecting` if nothing was lost since `Start`/`Pair` and the core was never online; otherwise `Reconnecting`.
- A binary frame while a handshake is in flight goes to `Initiator::finish`:
  - `Ok(session)` -> `Online`, failed-attempt count reset to 0. While pairing: `Store::Save` of the credentials, and the pending pairing becomes the stored credentials. Then the core sends `Subscribe { thread: <open thread> }` as its first frame (the desktop treats the phone as present only from its first decrypted frame, see the protocol README).
  - `Err(Incompatible)` -> `Incompatible`, `Close { conn }` at once, no retry. Nothing is saved; stored credentials stay.
  - `Err(Refused)` with stored credentials -> `Revoked`, `Store::Delete`, `Close { conn }` at once, no retry. While pairing -> `Unpaired` with `pairing_error = Refused`, `Close { conn }` at once, no retry. Closing at once frees the room's phone slot for another phone.
  - `Err(Handshake)` -> `Close { conn }`, then lost socket.
- A binary frame while online goes to `Session::decrypt`. `Refused` (the session closes itself) -> close the socket, lost socket. A binary frame at any other time is ignored.
- Text frames other than presence (for example `pong`) are ignored, but every frame counts for the heartbeat.
- `Closed` with a `Replaced` code, for the current `conn`, in any connected state -> session end, then `InUseElsewhere { retrying: false }`. No retry timer, and the heartbeat stops (its timers belong to the old `conn`).
- `Closed` with an `OtherPhone` code, for the current `conn` -> session end, then `InUseElsewhere { retrying: true }` and a backoff wait as after a lost socket (it counts as a failed attempt). The state stays `InUseElsewhere { retrying: true }` through the waits and the connect attempts that follow, until an attempt gets its first presence message (the relay accepted this phone, so the normal states apply again) or closes with a code outside the table (then `Reconnecting { attempt }`). `Foreground` and `NetworkChanged` during its waits connect at once, as in Decision 5.
- `Closed` with any other code, or a lost socket decided by the core (it sends `Close { conn }` first) -> session end, then backoff (Decision 5). The states `InUseElsewhere`, `Incompatible`, `Revoked` and `Unpaired` stay where they are and ignore socket events of old connections.
- `Foreground` in `InUseElsewhere { retrying: false }`: connect once with a new `conn`, state `Reconnecting { attempt: 0 }`. If the handshake is accepted, the state is `Online` and normal recovery applies again. If this socket closes before an accepted handshake, with any code, the state goes back to `InUseElsewhere { retrying: false }` with no retry. So each foreground report tries exactly once, and the connection that is replaced by it goes to `InUseElsewhere { retrying: false }` in its turn, with no loop. `NetworkChanged` there does nothing. Pairing again is not needed: credentials stay stored.
- The core opens a new socket only when its previous socket is closed or was given up with `Close { conn }`. If the relay still holds a half-open old socket of this phone, the new socket replaces it and the 4409 arrives for the old `conn`, which the core ignores.
- Session end, in every case above: the session and any handshake are dropped, the mirror is marked not fresh (stale), any pending older-page request is dropped, and every command waiting for a result gets the error "Not confirmed: the connection was lost." (Decision 9).
- `StartDemo` is accepted only without stored credentials (`Unpaired`, `Revoked`); it closes nothing because there is no socket then. `Pair` and `StartDemo` are ignored in `InUseElsewhere`, because credentials are stored.

What a desktop approval prompt (TASK-360.6) would need from the core, if TASK-360.6 adds one: a state such as "waiting for approval" between the first handshake message and the reply, and a reply timeout. A phone device name would be an optional field on `Hello` (the protocol README allows optional fields there) and a field on `Pair`. Neither is in this change.

### 5. Backoff, immediate retry and heartbeat

- Attempt `n` is the number of failed attempts in a row (a lost socket after being online counts as the first). Cap `c = min(30000, 1000 * 2^(n-1))` ms, half `h = c / 2`. The core asks for 4 random bytes, reads them as a little-endian `u32` `r`, and waits `h + r % (h + 1)` ms, so the wait is in `[c/2, c]` ("equal jitter"). With `r = 0` the waits are 500, 1000, 2000, 4000, 8000, 15000, 15000 ms. During the wait the state is `Reconnecting { attempt: n }`, except after a 4403, where it is `InUseElsewhere { retrying: true }` (Decision 4).
- When the wait ends, the core connects with a new `conn`. A socket that closes before an accepted handshake is the next failed attempt.
- `Foreground` or `NetworkChanged` during a wait (also in `InUseElsewhere { retrying: true }`): connect at once and raise the timer generation, so the old timer does nothing. The attempt count stays. `Foreground` in `InUseElsewhere { retrying: false }` tries once (Decision 4). In every other state these events do nothing.
- Heartbeat: on `Opened` the core sends the text `ping` at once, counts it, and starts a 5000 ms timer that repeats for that `conn`. A counter of pings sent since the last received frame is reset to 0 by every received frame (presence, `pong`, binary). Each tick: if the counter is 3, close the socket and treat it as lost; otherwise send `ping` and count up. So with total silence the pings go out at 0, 5 and 10 s and the socket is dropped at 15 s. A healthy socket gets presence at once and a `pong` for each ping, so it never reaches 3. Every 5 s ping also keeps the relay from closing the phone with 4408.

### 6. Credentials

JSON in the one storage slot, from a private serde struct: `{"relay_url": String, "room_id": String, "phone_id": String, "desktop_key": PublicKey, "phone_key": String}`. `phone_id` is the 22-character text used in the URL. Stored bytes without `phone_id` do not decode and count as no credentials; there is no migration, because nothing is released. `PublicKey` uses its own base64url serde form; `phone_key` is the unpadded base64url of the 32 private-key bytes (`data_encoding::BASE64URL_NOPAD`). The shell keeps the bytes in the keychain (TASK-360.8); the core never sees the keychain.

### 7. Projection wire types (in `crates/pi-remote-protocol/src/envelope.rs`)

All `#[typeshare]`, `Serialize, Deserialize, Debug, Clone, PartialEq, Eq`, no `deny_unknown_fields`, integers `u32` (typeshare refuses `u64`). They stay in `envelope.rs`, so the existing generator test reads one file.

```rust
pub struct Project { pub id: String, pub name: String }
#[serde(rename_all = "snake_case")] pub enum ThreadStatus { Idle, Running, Failed }   // also Copy
pub struct ThreadSummary {
    pub id: String, pub project_id: String, pub title: String, pub status: ThreadStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub stage: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub backlog_task: Option<String>,
    pub needs_you: bool,
}
#[serde(rename_all = "snake_case")] pub enum EntryKind { User, Assistant, Tool }       // also Copy
pub struct TranscriptEntry { pub index: u32, pub kind: EntryKind, pub text: String, pub streaming: bool }
pub struct TranscriptPage { pub thread: String, pub start: u32, pub entries: Vec<TranscriptEntry> }
pub struct StateSnapshot {
    pub seq: u32, pub projects: Vec<Project>, pub threads: Vec<ThreadSummary>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub transcript: Option<TranscriptPage>,
}
pub struct StateChange {
    pub seq: u32, pub base: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub projects: Option<Vec<Project>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] pub threads: Vec<ThreadSummary>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")] pub removed_threads: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub thread_order: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")] pub transcript: Option<TranscriptPage>,
}
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum ThreadAction { Send { text: String }, Steer { text: String }, Queue { text: String }, Stop }
#[serde(tag = "type", content = "content", rename_all = "snake_case")]
pub enum Message {
    Presence { online: bool },                                  // unchanged placeholder
    Subscribe { #[serde(default, skip_serializing_if = "Option::is_none")] thread: Option<String> },
    StateSnapshot(StateSnapshot),
    StateChange(StateChange),
    PageRequest { thread: String, before: u32 },
    TranscriptPage(TranscriptPage),
    Command { id: String, thread: String, action: ThreadAction },
    CommandResult { id: String, ok: bool, #[serde(default, skip_serializing_if = "Option::is_none")] error: Option<String> },
    PushRegistration { token: String },                         // unchanged placeholder
}
```

Rules (the README's new `### Projection` section states them for TASK-360.5):

- Phone to desktop: `subscribe`, `page_request`, `command`. Desktop to phone: `state_snapshot`, `state_change`, `transcript_page`, `command_result`.
- The phone's first frame of every session is `subscribe`. The desktop answers every `subscribe` with a full `state_snapshot`. It includes `transcript`, the latest page of the subscribed thread, when `thread` is set. After that, changes carry a `transcript` part only for that thread.
- Every push has a `seq`. A change's `base` is the `seq` of the desktop's last push to this phone. The phone applies a change only when `base` equals the `seq` of its last applied push. Otherwise it ignores the change and sends one `subscribe`, and ignores further changes until a snapshot arrives. A snapshot is always applied.
- Applying a change: `projects`, when present, replaces the project list. Each entry of `threads` replaces the thread with the same id in place, or is appended. Ids in `removed_threads` are removed. `thread_order`, when present, is the full new order; threads it does not name keep their relative order after the named ones. `transcript`, when its `thread` is the open thread, replaces every entry with `index >= start` by its `entries`; for any other thread it is ignored.
- Transcript entries are numbered from 0. In a page, `entries[i].index == start + i`. `page_request { thread, before }` asks for entries just before `before`; the desktop chooses the page size and answers `transcript_page` with entries up to `before - 1`. `start == 0` means there are no older entries.
- `command` carries an id chosen by the phone. The desktop answers each one with `command_result`; `error` is a short text for the user when `ok` is false.
- Every message must fit the protocol's 65519-byte plaintext limit. The desktop trims what it sends; splitting and large threads are TASK-360.13.
- Desktop batching: at most one push per 50 ms per phone, as for windows. The relay closes a socket above 50 messages per second.

These variants are added inside protocol version 1. The README's rule "a new variant comes only with a new protocol version" protects released peers; no peer of version 1 is released yet (the desktop side is TASK-360.5), so the version stays 1.

### 8. Mirror and view models

The model holds a `Mirror`: `projects`, `threads` (in desktop order), `seq`, `fresh: bool` (a snapshot of the current session was applied), `resync_sent: bool`, the open thread id, its `transcript` entries with their `start`, and `loading_older: bool`. `src/mirror.rs` implements the rules of Decision 7 as plain functions on it, used by both a real session and the demo host.

`ViewModel` (all `Facet, Serialize, Deserialize, Clone, Debug, PartialEq`):

```rust
pub struct ViewModel {
    pub connection: ConnectionView, pub pairing_error: Option<PairingError>, pub stale: bool,
    pub projects: Vec<ProjectView>, pub thread: Option<ThreadView>,
}
pub struct ProjectView { pub id: String, pub name: String, pub threads: Vec<ThreadRow> }
pub struct ThreadRow { pub id: String, pub title: String, pub status: ThreadStatusView,
    pub stage: Option<String>, pub backlog_task: Option<String>, pub needs_you: bool }
pub enum ThreadStatusView { Idle, Running, Failed }
pub struct ThreadView { pub id: String, pub title: String, pub status: ThreadStatusView,
    pub entries: Vec<EntryView>, pub has_older: bool, pub loading_older: bool, pub composer: ComposerView }
pub struct EntryView { pub index: u32, pub kind: EntryKindView, pub text: String, pub streaming: bool }
pub enum EntryKindView { User, Assistant, Tool }
pub struct ComposerView { pub can_send: bool, pub can_steer: bool, pub can_queue: bool, pub can_stop: bool,
    pub pending: bool, pub error: Option<String> }
```

- `stale` is false only in `Online` with `fresh`, and in `Demo`. So both kinds of `InUseElsewhere` keep the last view, stale and read-only.
- Projects keep snapshot order; each holds its threads in mirror order. A thread whose project is unknown is not shown.
- `thread` is `Some` only when the open thread is in the mirror. `has_older` is `start > 0`.
- The view types are separate from the wire types, because the wire types use typeshare and the shell types use facet.
- `OpenThread { thread }` sets the open thread, clears the transcript and, when online, sends `subscribe` with it. `CloseThread` clears both and sends `subscribe` with no thread. Offline, opening a thread shows it without entries.
- `LoadOlder`, when `has_older`, not `loading_older` and not stale: send `page_request { thread, before: start }` and set `loading_older`. A `transcript_page` for the open thread whose last index is `start - 1` is put in front and clears `loading_older`; any other page is ignored.

### 9. Composer

- All actions act on the open thread. Not stale and thread present: idle or failed -> `can_send`; running -> `can_steer`, `can_queue` and `can_stop`. Stale -> all false.
- `Send`, `Steer`, `Queue` with text that is empty after trimming, or when the action is not allowed, do nothing. Otherwise the core sends `command { id: "c<n>", thread, action }`, with `n` a counter from 1 in the model, and records the command as pending. Commands do not block each other.
- `command_result`: remove that pending command. `ok == false` sets the composer error to `error`, or "The desktop refused the command." when it has none. `ok == true` clears the error.
- `pending` is true while any command for the open thread waits.
- A message that `Session::encrypt` refuses as too large sets the error "Too long to send." and records nothing.
- At session end every pending command is dropped and the error becomes "Not confirmed: the connection was lost."

### 10. Demo host

`src/demo.rs` holds `DemoHost`, a pure, deterministic simulated desktop. It keeps desktop-side state (projects, threads, transcripts, `seq`) and speaks the wire messages of Decision 7: `subscribe(thread) -> StateSnapshot`, `page(thread, before) -> TranscriptPage` (20 entries per page; a snapshot's transcript is the last 20 entries), `command(...) -> (CommandResult, Option<StateChange>)`, `tick(open) -> Option<StateChange>`. The core feeds these messages to the same mirror code as a real session, and turns its outgoing messages into demo host calls instead of encrypting them.

- Data: projects `demo-pi-gui` "pi-gui" and `demo-website` "website". Threads: `demo-1` "Add an offline banner" (pi-gui, running, stage `build`, backlog `TASK-12`, 45 entries ending in a streaming assistant entry); `demo-2` "Approve the dark mode design" (pi-gui, idle, stage `design`, backlog `TASK-15`, needs-you); `demo-3` "Fix the contact form" (website, idle, stage `review`); `demo-4` "Update dependencies" (website, failed).
- The needs-you thread stands for an open card. Card content comes with TASK-360.9.
- Tick: a 400 ms timer while the demo runs. Each tick appends the next 3 words of the streaming reply. When the reply is done, the entry stops streaming and the thread becomes idle.
- `send` on an idle thread appends the user entry and starts a fixed streamed reply (thread running, needs-you cleared). `steer` and `queue` on a running thread append the user entry. `stop` ends the streaming entry as it is and sets the thread idle. `send` on a running thread answers `ok: false` with "The thread is running. Steer or queue instead."
- The demo uses only the timer and render effects.

### 11. FFI object, typegen and portability

- `src/ffi.rs`: `#[boltffi::export] pub struct CoreFfi { core: Bridge<RemoteCore> }` (default bincode format), with `new()`, `Default`, and `update(&self, data: &[u8]) -> Vec<u8>`, `resolve(&self, id: u32, data: &[u8]) -> Vec<u8>`, `view(&self) -> Vec<u8>`. On a bridge error they return an empty `Vec` and never panic, because a panic across FFI aborts the app. `lib.rs` has `boltffi::scaffolding!();`.
- `tests/typegen.rs` (`shell_types_generate_swift`): `TypeRegistry::new().register_app::<RemoteCore>()?.build()?` and `.swift(&Config::builder("PiRemoteCoreTypes", dir).build())` into a fresh folder under `std::env::temp_dir()`, then reads every `.swift` file and checks the names.
- `scripts/check-remote-core-portable.mjs` puts `~/.cargo/bin` first on `PATH` (as `scripts/check-cargo-test.mjs` does), runs `rustup target add x86_64-unknown-linux-gnu`, `cargo check --locked -p pi-remote-core --lib --target x86_64-unknown-linux-gnu`, then `cargo test --locked -p pi-remote-core --features facet_typegen --test typegen -- --exact shell_types_generate_swift` and requires `test result: ok. 1 passed;`. It exits 1 with cargo's output on any failure.
- TASK-360.8 packs the xcframework and Swift package with `boltffi pack apple` and the typegen output, as the spike's `check.sh` does.

### 12. Test harness

`tests/common/mod.rs` (shared by the test files) has:

- `Shell`: a `Core<RemoteCore>` and a fake shell. It answers random requests at once: 32-byte and 16-byte requests with `[k; len]` for `k = 1, 2, 3...` (one counter for both), 4-byte requests from a queue of `u32` jitter values the test sets (default 0, little-endian). It answers storage at once from an in-memory slot and logs each operation. It keeps the current socket request, logs every `Connect` URL, sent text, sent binary and `Close`, and keeps timers as `(deadline, request)` on a fake clock. `advance(ms)` fires due timers in deadline order and processes their effects. `socket(event)` resolves the current socket request. The view comes from `core.view()`.
- `FakeDesktop`: a `StaticKeypair`, a `DeviceRegistry`, a `VersionRange`, and the current `Session`. It answers a first handshake message with `respond` (time fixed), and encrypts and decrypts `Message`s.
- Helpers to pair a shell with a desktop and bring it online with a snapshot.

No test uses the network, a real clock or OS randomness.

## Risks / Trade-offs

- The real relay of TASK-360.3 is not merged yet. The core follows its documented protocol, but no test here runs against it. TASK-360.8 runs the app against the deployed relay.
- If a desktop accepts the socket but never answers a handshake, the core waits until the next `online` presence or a lost socket. A handshake reply timeout was left out (not asked).
- In `InUseElsewhere { retrying: false }` the phone waits for the user. If the other connection of this phone goes away, this one does not notice until the next foreground report. That is the price of no replace loop between two connections of one phone.
- In `InUseElsewhere { retrying: true }` a refused phone retries about every 15 s for as long as the other phone stays. In the usual case (a dead socket of an older pairing) the room is free within 15 s, so the first or second retry succeeds. Each try costs one short socket. It recovers by itself when the other phone leaves.
- The heartbeat uses `pong`s as proof of life. If the relay stops answering pings, the core reconnects every 15 s, which is the right result anyway.
- A full snapshot on every open thread costs one list per open. It keeps one rule for the desktop and the phone. Snapshots must stay under the 65519-byte limit; TASK-360.13 handles large threads.
- The wire types may change in TASK-360.5. The mirror is in one module, so field changes stay local.

## Review bar

The scenario checks prove:

- Connection logic and state, through the real `Core` and the real protocol crate: pairing, stored credentials, every connection state, backoff values, immediate retry, heartbeat timeout, resync after a desktop restart, the final states that stop retrying and the socket close after a refused or incompatible reply, the phone id in the URL across pairing and relaunch, the 4409 ending state with its one try per foreground report, and the 4403 state that keeps the backoff.
- Mirror logic: snapshot, changes, gap recovery, transcript streaming and paging, the composer's allowed actions, command frames and results, and the stale read-only view.
- The demo host's behaviour and that it uses only timer and render effects.
- That the FFI object round-trips bincode in Rust and does not panic on bad bytes, that the Swift types of the shell interface generate, and that the core compiles for a non-Apple target.
- That the committed TypeScript and Swift wire types match the Rust types.
- That the protocol README has a `### Projection` section that names the new envelope variants and the `seq` and `base` fields.

They leave out (accepted risks):

- A real WebSocket, keychain, clock and random source, and the real relay.
- Decoding the generated Swift types or the bincode on the Swift side, and any iOS build (TASK-360.8).
- The desktop side of the projection (TASK-360.5), and whether the prose of the README's `### Projection` section states each rule correctly (the check only finds the names).
- Rendering, layout and text of any screen.
- Performance, memory and message sizes near the 65519-byte limit.

## Size

The change has 11 scenarios in `remote-client-core` and 2 modified scenarios in `remote-protocol` (generated types and README), so 13 in total. It stays one change. The two protocol scenarios are existing checks with a few more needles, not new behaviour. The parts depend on each other: the mirror needs the wire types, the stale view needs the connection states, and the demo host needs the mirror. A slice without the connection would not be usable by TASK-360.8. The estimate is about 1500 lines of Rust in `src/` and 1000 in `tests/`, which fits one pull request.

## Left out

- Desktop approval of a new phone and a phone device name in the handshake: TASK-360.6 may add them; Decision 4 says what the core would need.
- Cards and their content: TASK-360.9. The demo shows open cards as threads with the needs-you mark.
- New threads (TASK-360.11) and push registration payloads (TASK-360.12).
- The iOS app, xcframework, Swift package and Xcode builds: TASK-360.8.
- CI work: the epic forbids it; every check runs locally.
- Non-macOS builds and concerns: the Linux `cargo check` only proves acceptance criterion 7.
- The desktop remote API: TASK-360.5.
- Large snapshots, message splitting and a compatibility policy: TASK-360.13.
- Several desktops per phone: out of the epic's MVP. Several phones per room: the relay holds one phone per room.
- An "unpair" or "forget desktop" action on the phone, a stored composer draft, cached transcripts of threads other than the open one, and a handshake reply timeout: not asked for.
- A real socket in Rust (Crux middleware): the shell performs the socket effect; TASK-360.8 picks the implementation.
