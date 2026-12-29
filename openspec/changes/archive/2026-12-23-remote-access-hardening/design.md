## Context

Backlog task TASK-360.13 (epic TASK-360, the iOS companion app). Its five acceptance criteria are the scope: a compatibility policy with version tests, a threat model with linked tests, paging of a 5000-entry thread, reconnect tests for five situations, and a 100-room relay load test with a recorded result.

Decisions from the user, binding:

- Compatibility policy: releases keep accepting every older protocol version. A minimum is raised only for a change that cannot be made backward compatible, and only to a version that shipped in an earlier release of both the app and the desktop.
- No end-to-end tests (epic rule of 2026-12-17). Checks are cargo tests, desktop unit tests and Workers-runtime tests for the relay. No Electron e2e, no live relay, no real desktop, no screenshots. No iOS UI test is needed here.
- No new user-facing features. Behaviour changes only where a test exposes a real gap. A gap found here is fixed here.

What exists today (read in the code, not assumed):

- `pi-remote-protocol`: `SUPPORTED_VERSIONS` is 1 to 4 (`src/lib.rs`). `respond` picks the highest common version or replies `incompatible` (`src/handshake.rs`). The README's "Version negotiation" still says "This crate supports version 1 only". The README has a short "Threat model" section about the relay only. `tests/readme.rs` checks README headings with `pulldown_cmark`.
- `pi-remote-core`: the connection is a state machine over effects (`src/connection.rs`). Time is simulated already: the core asks the shell for `TimerOperation { ms }` and reads no clock. The test shell in `tests/common/mod.rs` keeps fake timers and fires them in `Shell::advance(ms)`. `FakeDesktop.versions` sets a synthetic desktop range. `tests/screen.rs` already shows "Update needed" in both directions during a first pairing.
- Paging: `Mirror::older_request` (`src/mirror.rs`) allows one `page_request` at a time, for the entries before the lowest held index, and only on `Event::LoadOlder`. The desktop answers with pages of `PAGE_SIZE = 50` (`apps/desktop/electron/remote/phone-projection.ts`).
- `pi-remote-node`: the bridge is a state machine too (`src/bridge.rs`). It gets the time from `Env::now_ms` and asks for timers by id (`BridgeOutput::Timer`). `tests/bridge.rs` drives it with a `Rig`. `BridgeInput::Resume` is the Mac wake (`powerMonitor.on("resume")` in `apps/desktop/electron/main.ts`).
- Relay: limits in `apps/relay/src/limits.ts` (`MAX_FRAME_BYTES` 65535, `RATE_BURST` 100, `RATE_PER_SECOND` 50, heartbeat timeout 15 s). Tests start `wrangler dev` through `apps/relay/test/wrangler-dev.mjs` and use the clients in `apps/relay/scripts/relay-client.mjs`.

## Goals / Non-Goals

**Goals:** the five acceptance criteria of TASK-360.13, and the one gap the spikes found (Decision 2).

**Non-Goals:**

- Padding handshake replies to one length (TASK-374). The threat model names it as a residual risk.
- A faster check of a live but dead socket on foreground or on a network change. Today a silent socket is found within 20 seconds by the heartbeat (Decision 6). This is a possible follow-up, not a gap the criteria name.
- Desktop-side tests of the page size and of the trimming in `phone-projection.ts`. Criterion 3 asks for cargo tests of the core's paging.
- A bridge-side version test. The update screen is the phone's. The protocol tests already prove the desktop's `incompatible` reply.
- Any iOS shell or Electron shell change.

## Decisions

### 1. The compatibility policy text

In `crates/pi-remote-protocol/README.md`, in "Version negotiation", replace the sentence "This crate supports version 1 only (`SUPPORTED_VERSIONS`)." with "This crate supports versions 1 to 4 (`SUPPORTED_VERSIONS`). See Compatibility policy." Then add this section right after "Version negotiation", word for word:

```markdown
### Compatibility policy

Every app and desktop release accepts every protocol version in `SUPPORTED_VERSIONS` of the crate it was built from. Today that is versions 1 to 4. The phone sends its range in `Hello`, and the desktop picks the highest version that both sides know.

- A release keeps every older protocol version. A new version raises only `SUPPORTED_VERSIONS.max`. So a new app works with an old desktop, and an old app works with a new desktop. A sender uses a message of a newer version only when `Session::version()` allows it (see Envelope).
- The minimum is raised only for a change that cannot be made backward compatible. It is then raised only to a version that shipped in an earlier release of both the app and the desktop. So a user who updates one side still overlaps with the last release of the other side.
- When the ranges do not overlap, the phone shows "Update needed" and says which side to update. A paired phone keeps its pairing and connects again by itself when the desktop comes back with a range that overlaps.
- The minimum has never been raised. Every release so far accepts version 1.
```

The check is a new test `readme_states_the_compatibility_policy_and_the_supported_range` in `crates/pi-remote-protocol/tests/readme.rs`. Add `fn check_policy(readme: &str) -> Result<(), String>`:

1. Use the existing `sections(readme)`. Find the level-3 section titled "Compatibility policy", else `Err`.
2. Collapse every run of whitespace in its text to one space (`text.split_whitespace().collect::<Vec<_>>().join(" ")`).
3. Require these needles in the collapsed text: `SUPPORTED_VERSIONS`, `format!("versions {} to {}", SUPPORTED_VERSIONS.min, SUPPORTED_VERSIONS.max)`, `every older protocol version`, `backward compatible`, `earlier release of both the app and the desktop`. A missing needle is `Err` naming it.
4. Require that `readme` does not contain `version 1 only`.
5. Require the threat model link. `sections()` drops link targets, so read the raw Markdown: take the text from the line `## Threat model` up to the next line that starts with `## ` (or the end), and require that it contains `](../../docs/remote-threat-model.md)`. The link line is the one in Decision 8.

The test calls `check_policy` on the real README and expects `Ok`. Then it expects `Err` for `readme.replace("versions 1 to 4", "versions 1 to 3")`, for `readme.replace("### Compatibility policy", "")` and for `readme.replace("../../docs/remote-threat-model.md", "../../docs/other.md")`. Import `SUPPORTED_VERSIONS` from `pi_remote_protocol`.

### 2. A paired phone keeps its pairing and socket on an incompatible desktop

Spike result (see Spikes): a paired phone that meets an incompatible desktop shows "Update needed" correctly. But `on_reply` then closes the socket, and nothing ever connects again: foreground and network change do nothing while `waiting` is false. When the advice is "Update pi-gui on your Mac", the user updates the Mac and the phone still shows "Update needed" until the app is killed. This is a real gap.

Fix, in `crates/pi-remote-core/src/connection.rs`, `Model::on_reply`, branch `Err(InitiatorError::Incompatible(i))`: after setting `self.state`, return `Command::done()` when `self.creds.is_some()`, else `self.close_socket()` as today.

Why this and not a retry on foreground: the socket stays open with its heartbeat. When the updated desktop signs in, the relay sends `online` presence, and the existing `on_desktop_online` runs a new handshake. Recovery needs no user action and no new code path. A pairing attempt (no credentials) still closes, so the scenario "A bad code, a refused pairing, an incompatible desktop ..." of `remote-client-core` keeps passing unchanged. A spike ran the whole `pi-remote-core` test suite with this fix: every test passed.

The test is `a_paired_phone_shows_update_needed_both_ways_and_recovers_by_itself` in a new file `crates/pi-remote-core/tests/versions.rs` (`//!` doc line, `mod common;`). For each of the ranges `(5, 5)` and `(0, 0)`:

1. `let mut desktop = FakeDesktop::new(); let mut shell = paired_online(&mut desktop);` Send `Event::OpenThread { thread: "t".into() }`, `desktop.read(&shell)`, and deliver a snapshot with project `p`, thread `t` and a page of T with one user entry.
2. Note `saves`, the length of `log.stores`, `log.closes` and `log.connects`.
3. `shell.presence(false)`. Make `let mut newer = desktop.restarted(); newer.versions = VersionRange { min, max };`. `shell.presence(true)`. `shell.handshake(&mut newer)` is `Err(Refusal::Incompatible(_))`.
4. Assert the state `ConnectionView::Incompatible { phone: VersionView { min: SUPPORTED_VERSIONS.min.into(), max: SUPPORTED_VERSIONS.max.into() }, desktop: VersionView { min: min.into(), max: max.into() } }`, the banner title "Update needed", tone error, and the detail built with `format!` from `SUPPORTED_VERSIONS` as the scenario says. Assert `screen == ScreenView::Threads`, the view is stale, T's entry is still there, and the four composer flags are false.
5. `shell.send(Event::Foreground)`. Assert `log.closes`, `log.connects` and `log.stores` did not grow.
6. `shell.presence(false)`, `let mut fixed = desktop.restarted();` (versions `SUPPORTED_VERSIONS`), `shell.presence(true)`. `shell.handshake(&mut fixed)` is `Ok(false)`. The state is online. `fixed.read(&shell)` is `[Message::Subscribe { thread: Some("t".into()) }]`. `log.stores` did not grow.

Write the test first and see step 5 or 6 fail before the fix.

### 3. The relay cannot change the version ranges

Add `a_relay_cannot_change_the_version_ranges` to `crates/pi-remote-protocol/tests/versions.rs`, with the helpers of `tests/common` (`keypair`, `secret`):

1. Registry with `secret(3)` added, expiry 61000. Keep `let before = registry.clone();`.
2. `initiate(&keypair(1), &keypair(2).public, SUPPORTED_VERSIONS, Some(&secret(3)), [7; 32])`. Flip bit 0 of the last byte of `first`. `respond(&keypair(2), SUPPORTED_VERSIONS, &mut registry, 1_000, [8; 32], &first)` has `reply` `None` and outcome `Err(Refusal::Handshake)`. `registry == before`.
3. Initiate again with seed `[9; 32]`. `respond` with seed `[10; 32]` is accepted. Flip bit 0 of the last byte of the reply. `init.finish(&reply)` is `Err(InitiatorError::Handshake)`.

A spike ran exactly these steps and got these results. This test exists so the threat model can link the claim "the relay cannot force an older version".

### 4. The 5000-entry paging test

Add `a_thread_of_5000_entries_loads_older_entries_page_by_page` to `crates/pi-remote-core/tests/mirror.rs`. The fake desktop plays the real desktop's page size, 50.

1. `paired_online`, open T, `desktop.read(&shell)` returns `[Subscribe { thread: Some("t") }]`.
2. Deliver a snapshot whose transcript is `page("t", 4950, entries 4950..5000)`, assistant entries with text `e<index>`.
3. `desktop.read(&shell)` is empty. The view's thread has 50 entries and `has_older`.
4. Loop: send `Event::LoadOlder` twice. `desktop.read(&shell)` must be exactly one `Message::PageRequest { thread: "t", before }` with `before` equal to the lowest index in the view. The view shows `loading_older`. Deliver `Message::TranscriptPage(page("t", before - 50, entries (before - 50)..before))`. The view now holds 50 more entries, indexes `before - 50 .. 5000` in order, and `loading_older` is false. Count the rounds.
5. Stop when the lowest index is 0. Assert 99 rounds, indexes `0..5000`, `!has_older`, and that one more `LoadOlder` makes `desktop.read` empty.

Every frame of the run goes through `desktop.read`, so steps 1, 3, 4 and 5 together prove the last AND of the scenario. A spike ran this loop: 99 pages, 5000 entries, `has_older` false.

### 5. Reconnect tests: fake time and the suspend helper

The state machines already take simulated time, so no production change is needed for it. Phone core: the shell owns the timers (`Shell::advance`). Bridge: the test owns `TestEnv.now` and fires timers by id with `Rig::timer`.

One helper is new, for an app suspended by iOS. Add to `Shell` in `crates/pi-remote-core/tests/common/mod.rs`:

```rust
/// The app is suspended for `ms`: no timer fires and no event arrives. On resume every overdue timer fires at once, in deadline order.
pub fn suspend(&mut self, ms: u64) {
    self.now += ms;
    for timer in &mut self.timers {
        timer.deadline = timer.deadline.max(self.now);
    }
    self.advance(0);
}
```

Moving each overdue deadline to `now` matters: `advance` sets `now` to each fired timer's deadline, so an old deadline would move the clock back and fire the whole heartbeat chain of the hour. iOS runs an overdue `Task.sleep` at once on resume (the shell's timer in `apps/ios/Pi/Shell/CoreShell.swift`), which is what this models.

"The phone is back online" is one helper in the new file `crates/pi-remote-core/tests/reconnect.rs`:

```rust
/// Runs the handshake after `online` presence and checks the scenario's "back online".
fn back_online(shell: &mut Shell, desktop: &mut FakeDesktop, saves: usize, title: &str)
```

It asserts `shell.handshake(desktop) == Ok(false)`, the state online, `desktop.read(shell) == [Subscribe { thread: Some("t") }]`, then delivers a snapshot with T's page whose one entry has the text `title`, and asserts the view is not stale, T's last entry has that text, and `shell.saves() == saves`. The caller sends the `online` presence first.

A second helper in `reconnect.rs` waits for an outcome without guessing the exact millisecond:

```rust
/// Advances fake time in 100 ms steps until `done` holds; panics when it does not hold after `limit_ms`.
fn advance_until(shell: &mut Shell, limit_ms: u64, done: impl Fn(&Shell) -> bool)
```

The setup helper `online_with_t(attested: bool) -> (Shell, FakeDesktop)` pairs, opens T and delivers a first snapshot. With `attested` it pairs like `paired_with_key` in `tests/connection.rs`: open, challenge, `AttestOutput::Attested`, then presence and handshake. Copy that helper into `reconnect.rs`; do not move it. Only the redeploy test uses `attested: true`.

Core tests in `crates/pi-remote-core/tests/reconnect.rs`, all with jitter 0 (the default of `Shell`):

- `after_mac_sleep_and_wake_the_phone_handshakes_again`: (a) `presence(false)`, assert desktop offline, stale, T kept, no close; `presence(true)`; `back_online` with `desktop.restarted()`. (b) In a new run, while online, `presence(true)` with no offline before; `back_online` with `desktop.restarted()`.
- `after_a_relay_redeploy_the_phone_reconnects_and_asserts`: `closed(1001)`; state `Reconnecting { attempt: 1 }`, stale, T kept; `advance(500)` makes one new connect to the same URL as the first; `Opened`; `challenge`; `log.attests` has two entries, the pairing's `Attest` and now an `AttestOperation::Assert`; `attested(AttestOutput::Asserted { assertion: vec![1] })`; `presence(false)` gives desktop offline; `presence(true)`; `back_online`.
- `after_a_network_switch_the_phone_reconnects`: (a) `closed(1006)`; `send(Event::NetworkChanged)` makes one connect at once; `Opened`; `advance(1000)` starts no other connect; `presence(true)`; `back_online`. (b) In a new run, `send(Event::NetworkChanged)` while online makes no connect; `advance_until(20_000, a close of the current conn was requested)`; then `advance_until(1000, one new connect)`; `Opened`, `presence(true)`, `back_online`.
- `after_a_long_time_in_the_background_the_phone_reconnects`: (a) `suspend(3_600_000)` makes no new connect; `closed(4408)`; `send(Event::Foreground)` makes one connect at once; `Opened`, `presence(true)`, `back_online`. (b) In a new run, `suspend(3_600_000)` makes no new connect; then `advance_until(20_000, a close of the current conn was requested)`; then `advance_until(1000, one new connect)`; `Opened`, `presence(true)`, `back_online`. Use `advance_until` here, not `advance(20_000)`: after a resume the close comes about 15 seconds in, and its 500 ms retry would fire inside a 20-second `advance`.

Bridge tests, added at the end of `crates/pi-remote-node/tests/bridge.rs` with its helpers (`Rig`, `saved_with_paired`, `reply_of`, `connect_of`, `timer_of`). Add one helper there:

```rust
/// A known phone opens a session on `conn` without a secret and sends `subscribe` for T; returns the bridge's outputs for that frame.
fn reconnect_phone(rig: &mut Rig, conn: u32, phone: &StaticKeypair, seed: u8) -> Vec<BridgeOutput>
```

"The bridge has the phone back" is: `reconnect_phone` returns `[Phone { connected: true }, Received { message: <subscribe for T> }]`, ignoring a trailing `Saved` output. Each test starts with `Rig::new("wss://relay.test", Some(saved_with_paired(&phone)))`, `sign_in()` and `reconnect_phone(&mut rig, 1, &phone, 11)`.

- `after_mac_sleep_and_wake_the_bridge_reconnects_at_once`: `rig.env.now += 3_600_000`; `rig.timer(1)` (timer 1 is conn 1's heartbeat, asked for on `Start`) gives at most one `SendText` "ping" and no `Close`; `feed(Resume)` gives `Close { conn: 1 }`, `Phone { connected: false }`, one `Connect` for conn 2, no retry timer (the only `Timer` has `ms` 5000, the heartbeat), and status reconnecting; `closed(1)` and `text(1, ready)` give nothing; `Opened`, challenge and `ready` with `"phone":true` on conn 2; `reconnect_phone(conn 2, seed 12)` has the phone back.
- `after_a_relay_redeploy_the_bridge_reconnects`: queue random 0; `feed(Closed { conn: 1, code: 1001 })` gives `Phone { connected: false }`, status reconnecting and one timer with `ms <= 1000`; firing it connects conn 2 to the same URL; `Opened`, challenge, `ready` with `"phone":false`, then `phone-joined`; `reconnect_phone(conn 2, seed 12)` has the phone back.
- `after_a_network_switch_the_bridge_drops_the_silent_socket_and_reconnects`: fire timer 1, then each time the timer id that the last tick returned (`timer_of`), with no other input; the third tick gives `Close { conn: 1 }`, `Phone { connected: false }` and one retry timer with `ms <= 1000` (queue random 0 first); firing it connects conn 2; `Opened`, challenge, `ready` with `"phone":true`; `reconnect_phone(conn 2, seed 12)` has the phone back.

A spike of the sleep and redeploy bridge sequences gave exactly these outputs.

Existing tests cover the rest, and the scenarios name them: the desktop restart (`desktop_offline_and_back_resyncs_without_pairing` in core, `a_phone_pairs_and_later_reconnects_from_the_reported_registry` in the bridge) and the bridge side of a phone in the background (`a_replayed_handshake_does_not_count_as_a_connected_phone`, which covers `phone-left` and `phone-joined`). The relay side of Mac sleep, the 15-second heartbeat timeout, is covered by the existing relay test "the phone learns within 30 seconds when the desktop stops sending heartbeats".

If a reconnect test fails because of the code and not the test, that is a gap: fix it in the core or the bridge in this change, keep the scenario text, and report it.

### 6. How fast a silent socket is found

The phone core sends `ping` on open and every 5 seconds and drops the socket at the heartbeat after three unanswered pings (`MAX_UNANSWERED_PINGS`). Any text or binary frame resets the count. So a socket that goes silent right after a frame is closed 15 to 20 seconds later. The bridge closes after three silent ticks of 5 seconds (`SILENT_TICKS`), so after at most 15 seconds. The scenarios use these bounds: 20 seconds for the core. A network change or a foreground report does not probe a live socket. This is accepted and listed under Non-Goals.

### 7. The load test

New file `apps/relay/test/load.test.mjs`, one test named "100 rooms in parallel keep their frames apart and the frame size and rate limits hold". It uses `startRelay` from `./wrangler-dev.mjs` and `connectDesktop`, `connectPhone`, `phoneId`, `relayKey`, `startPings` from `../scripts/relay-client.mjs`. The relay starts inside the test, never at import time, because `readme.test.mjs` loads every test file with a pattern that matches no test.

1. Start one relay (development mode, the default). Note the time.
2. Pair rooms 0 to 99 with `Promise.all`: `connectDesktop`, wait for `ready`, `desktop.admit(id)`, `connectPhone(url, key.room, id, { dev: "attest", key: id })`, then the desktop's `phone-joined` and the phone's `presence` online. Right after each socket is made, call `startPings(client)` and keep the stop functions. Without the pings, the relay's heartbeat sweep closes clients with 4408 once a run takes over 15 seconds: the first spike run did exactly that on a cold start.
3. Frames: 1000 bytes; bytes 0 to 3 are the room number and bytes 4 to 7 the sequence number, both big-endian `Uint32`; the rest is 1 for phone frames and 2 for desktop frames. In every room in parallel, send 40 phone frames and 40 desktop frames at once, then read 40 binary frames on each side with `nextBinary` and check room, sequence and fill. Then check that neither side has a binary frame left in `received`. Note the time.
4. Wait 2 seconds so every rate bucket is full again.
5. In parallel: rooms with `n % 3 === 0` send one `new Uint8Array(65536)` from the phone; rooms with `n % 3 === 1` send 200 one-byte frames from the phone in one loop. For each, `phone.closedWithin(20000)` gives `{ code: 4413, reason: "frame too large" }` or `{ code: 4429, reason: "rate limited" }`. Then read the desktop's messages until `phone-left` and count the binary ones: 0 for the 4413 rooms, at least 90 and below 200 for the 4429 rooms. Note the time.
6. Rooms with `n % 3 === 2` run step 3 again with sequence numbers 40 to 79. Then both sockets of each of these rooms have `readyState === WebSocket.OPEN`.
7. Print `RELAY_LOAD_OK rooms=100 pair_ms=<n> forward_ms=<n> limits_ms=<n> control_ms=<n>` with `console.log`. In a `finally`: stop every ping timer, close every socket, `relay.stop()`.

The at-least-90 bound leaves room for a `ping` that lands just before the burst. The upper bound and the close code are the limit.

Recording: run `node apps/relay/test/load.test.mjs` from the repository root, then add a section `## Load test` to `apps/relay/README.md`, after "Develop and test". It says in plain words what the test does (100 rooms, frames, the two limits, the control rooms), the date of the run (`YYYY-MM-DD`), the machine (for example "Apple M1 Max, 10 cores, wrangler 4.173.1"), the command in a `sh` block, and then a `text` block with the `RELAY_LOAD_OK` line the run printed. Paste the real line, not the spike's.

The check is a new test in `apps/relay/test/readme.test.mjs`, named "the readme records a load test run of 100 rooms". It splits the README into `## ` sections as the existing test does, takes "Load test", requires `/\d{4}-\d{2}-\d{2}/`, finds the fenced blocks with the same regex as the "Deployed run" check, finds the block that contains `node apps/relay/test/load.test.mjs`, and requires a line starting with `RELAY_LOAD_OK rooms=100 ` in the next block.

### 8. The threat model document and its check

New file `docs/remote-threat-model.md`. The protocol README gets one line at the end of its "Threat model" section (written in task 1.2, checked by Decision 1): "The full threat model, with the test behind each mitigation, is in [docs/remote-threat-model.md](../../docs/remote-threat-model.md)."

Format rules the check relies on:

- Level-2 headings `## Relay operator`, `## Network attacker`, `## Stolen phone`, `## Leaked pairing QR code`. Each has a short "Who" paragraph, then `### Mitigations` and `### Residual risks`, each a `- ` list.
- Each mitigation is one list item on one line, ending with one or more references, each ``Test: `<path>` `<exact test name>` ``.
- Link no e2e test. Link only the tests below.
- Write each table row below as one list item: the mitigation text, then its references. A row with two tests gets two references.

The content, to write in simplified technical English:

**Intro.** Phone access lets a paired phone drive pi-gui threads, and a prompt can run code on the Mac. This document lists who may attack the remote link, what stops them, and what is left. Protocol details: `crates/pi-remote-protocol/README.md` and `apps/relay/README.md`. The check: `node scripts/check-cargo-test.mjs pi-remote-protocol threat_model the_threat_model_links_every_mitigation_to_an_existing_test`.

**Relay operator.** Who: whoever runs the relay, or someone who broke into it. It can read, drop, delay, replay, reorder and change every byte, and open its own connections to any room.

Mitigations:

| Mitigation                                                                                          | Tests (path, name)                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The relay cannot read frames: a party without the session keys cannot decrypt them.                 | `crates/pi-remote-protocol/tests/frames.rs` `wrongly_keyed_frames_and_replies_are_refused`                                                                                              |
| A changed, replayed or reordered frame is refused and ends the session.                             | `crates/pi-remote-protocol/tests/frames.rs` `tampered_frame_is_refused_and_closes_the_session`; `crates/pi-remote-protocol/tests/frames.rs` `replayed_and_reordered_frames_are_refused` |
| The relay cannot pose as the desktop: a reply made with another desktop key fails.                  | `crates/pi-remote-protocol/tests/frames.rs` `wrongly_keyed_frames_and_replies_are_refused`                                                                                              |
| The relay cannot pose as the phone: the desktop refuses unknown, revoked and forged keys.           | `crates/pi-remote-protocol/tests/pairing.rs` `unknown_or_revoked_device_is_refused`; `crates/pi-remote-protocol/tests/keys.rs` `forged_phone_keys_are_refused`                          |
| A replayed first handshake message does not count as a connected phone.                             | `crates/pi-remote-node/tests/bridge.rs` `a_replayed_handshake_does_not_count_as_a_connected_phone`                                                                                      |
| A replayed pairing message is refused, because its secret is used up.                               | `crates/pi-remote-protocol/tests/pairing.rs` `pairing_secret_is_refused_after_one_use_or_expiry`                                                                                        |
| The relay cannot change the version ranges to force an older version.                               | `crates/pi-remote-protocol/tests/versions.rs` `a_relay_cannot_change_the_version_ranges`                                                                                                |
| A push carries fixed text and the thread id only, and the relay stores and logs no token or thread. | `apps/relay/test/push.test.mjs` `a desktop push reaches apns as a signed request with generic text and nothing is stored or logged`                                                     |
| The relay stores only the App Attest key of the room's last attested phone.                         | `apps/relay/test/relay.test.mjs` `the relay stores only the last attested phone's key and drop deletes it`                                                                              |

Residual risks: the relay sees metadata (IP addresses, connection times, room and phone ids, frame sizes and timing; see "What the relay can see" in the protocol README); handshake replies differ in length, so the relay can tell accepted, refused and incompatible apart (TASK-374); the relay can drop or delay all traffic; the first handshake message has no forward secrecy against a later theft of the desktop private key.

**Network attacker.** Who: anyone on the internet or on the network path, who may know the relay URL and a room id. The hosted relay uses TLS (`wss://`).

| Mitigation                                                                                             | Tests                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only the holder of a room's desktop relay key joins as its desktop.                                    | `apps/relay/test/relay.test.mjs` `a desktop that cannot sign for the room is closed with auth failed`                                                                                                                                                                                                                   |
| A phone must prove itself with App Attest before the relay forwards anything.                          | `apps/relay/test/relay.test.mjs` `missing, invalid, replayed and unpaired proofs are refused with their own reasons`; `apps/relay/test/relay.test.mjs` `a room forwards nothing until a phone has proven itself`                                                                                                        |
| A production relay refuses the development proof.                                                      | `apps/relay/test/relay.test.mjs` `only a development relay accepts the development proof and a test root`                                                                                                                                                                                                               |
| Another phone cannot take the room from the paired phone.                                              | `apps/relay/test/relay.test.mjs` `the same phone replaces its socket and another phone is refused`                                                                                                                                                                                                                      |
| Frames never cross rooms, also with 100 busy rooms.                                                    | `apps/relay/test/relay.test.mjs` `frames pass between the room's desktop and phone only`; `apps/relay/test/load.test.mjs` `100 rooms in parallel keep their frames apart and the frame size and rate limits hold`                                                                                                       |
| A flood is cut off: too large frames and too many messages close the sender, also with 100 busy rooms. | `apps/relay/test/relay.test.mjs` `frames over the size limit are refused with frame too large`; `apps/relay/test/relay.test.mjs` `a client over the message rate is refused with rate limited`; `apps/relay/test/load.test.mjs` `100 rooms in parallel keep their frames apart and the frame size and rate limits hold` |
| A reconnect does not refill a phone's rate bucket.                                                     | `apps/relay/test/relay.test.mjs` `the message rate counts per attested device across reconnects`                                                                                                                                                                                                                        |
| A room can send at most 10 pushes at once.                                                             | `apps/relay/test/push.test.mjs` `the eleventh push of a room is refused and another room still pushes`                                                                                                                                                                                                                  |
| Bytes changed on the path are refused.                                                                 | `crates/pi-remote-protocol/tests/frames.rs` `tampered_frame_is_refused_and_closes_the_session`                                                                                                                                                                                                                          |

Residual risks: blocking the network; TLS ends at Cloudflare's edge, and only the Noise layer protects content beyond it; the rate buckets live in memory and refill when a room's Durable Object sleeps.

**Stolen phone.** Who: someone who holds the user's phone.

| Mitigation                                                                                                                                             | Tests                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Revoke on the desktop cuts the phone off at once and for good.                                                                                         | `crates/pi-remote-node/tests/bridge.rs` `a_revoked_phone_is_cut_off_and_refused`; `apps/relay/test/relay.test.mjs` `drop closes only the matching phone and deletes its key` |
| A revoked key stays refused, even with a new valid pairing secret.                                                                                     | `crates/pi-remote-protocol/tests/pairing.rs` `unknown_or_revoked_device_is_refused`                                                                                          |
| A revoked phone deletes its saved credentials and stops retrying.                                                                                      | `crates/pi-remote-core/tests/pairing.rs` `ending_answers_stop_retrying`                                                                                                      |
| Credentials copied off the phone do not work elsewhere: the relay needs an assertion by the App Attest key, which stays in the phone's Secure Enclave. | `apps/relay/test/relay.test.mjs` `missing, invalid, replayed and unpaired proofs are refused with their own reasons`                                                         |
| A locked phone shows no thread content in a notification.                                                                                              | `apps/relay/test/push.test.mjs` `a desktop push reaches apns as a signed request with generic text and nothing is stored or logged`                                          |

Residual risks: anyone who can unlock the phone can drive the desktop until the user revokes it, because the app has no lock of its own; the keys are stored in the Keychain with `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` (`apps/ios/Pi/Shell/Keychain.swift`), and no automated test checks this; the phone keeps showing its last view while offline.

**Leaked pairing QR code.** Who: someone who sees or photographs the pairing QR code.

| Mitigation                                                                                           | Tests                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The secret works once and for 5 minutes.                                                             | `crates/pi-remote-protocol/tests/pairing.rs` `pairing_secret_is_refused_after_one_use_or_expiry`; `crates/pi-remote-node/tests/bridge.rs` `a_phone_pairs_and_later_reconnects_from_the_reported_registry`                          |
| Closing the QR panel cancels the secret and the relay admit.                                         | `crates/pi-remote-node/tests/bridge.rs` `a_cancelled_pairing_code_is_refused_and_its_admit_ends`                                                                                                                                   |
| A restarted desktop drops every open secret.                                                         | `crates/pi-remote-node/tests/bridge.rs` `a_new_bridge_drops_pending_pairing_secrets`                                                                                                                                               |
| A new phone gets no access until the user allows it on the desktop.                                  | `crates/pi-remote-node/tests/bridge.rs` `a_new_phone_is_held_until_it_is_confirmed`                                                                                                                                                |
| The relay takes a new phone only while the desktop admits its id, and only with a valid attestation. | `apps/relay/test/relay.test.mjs` `bad or unadmitted attestations are refused with attestation invalid or not admitted`; `apps/relay/test/relay.test.mjs` `an admit ends when its time passes or when the desktop admits with ms 0` |

Residual risks: someone who scans first within the 5 minutes reaches the "allow this phone" prompt, and the user must decline it; the prompt shows a name that the phone chooses; the code also holds the desktop public key and the room id, which stay the same after the secret is used, but do not let anyone in.

The check is a new file `crates/pi-remote-protocol/tests/threat_model.rs` (`//!` doc line), test `the_threat_model_links_every_mitigation_to_an_existing_test`. Write `fn check(doc: &str, root: &Path) -> Result<(), String>`:

1. Walk the lines. Toggle a `fence` flag on lines starting with three backticks and skip fenced lines. A line `## X` sets the section to `X` and clears the subsection. A line `### Y` sets the subsection to `Y` and records that the section has `Y`.
2. For a line starting with `- ` in subsection "Mitigations", parse every reference: each `Test: \`` is followed by a path up to the next backtick, then a space and a backtick, then a name up to the next backtick. No reference is `Err` naming the line. Count the items per section.
3. Required: each of the four sections has at least one mitigation item and a "Residual risks" subsection. The lines under "Relay operator" / "Residual risks" contain `TASK-374`.
4. For each reference: `root.join(path)` is a file, else `Err`. Read it. For a `.rs` path it must contain `fn <name>(`. For a `.mjs` path, some occurrence of `"<name>"` must have text before it that, with trailing whitespace trimmed, ends with `test(`. Any other extension is `Err`.

The test reads the document at `concat!(env!("CARGO_MANIFEST_DIR"), "/../../docs/remote-threat-model.md")` with root `concat!(env!("CARGO_MANIFEST_DIR"), "/../..")`, and expects `Ok`. Then it expects `Err` for four copies: the first reference's test name replaced with `no_such_test`; the first reference's path replaced with `crates/no-such-file.rs`; the line `- A mitigation with no test.` inserted after the first `### Mitigations` line; and the text from `## Stolen phone` up to the next `## ` removed.

## Spikes

All spikes ran outside the worktree: the Rust ones in a copy of `HEAD` made with `git archive` in `/tmp/spike-rs`, the relay ones in `/tmp/spike-load` against this worktree's `apps/relay` with the primary checkout's `wrangler` 4.173.1. Machine: Apple M1 Max, 10 cores, Node 26.4.0.

1. **Paired phone on an incompatible desktop.** Before the fix: in both directions the state is incompatible, the banner says "Update needed" with the right advice, the screen is threads and the view is stale. After a foreground report and 10 minutes of fake time the core made no new connect: stuck. With the fix of Decision 2: the next `online` presence for a compatible desktop gives `Ok(false)`, online and `subscribe`. The full `pi-remote-core` suite passed with the fix.
2. **5000 entries.** With pages of 50: 99 page requests, 5000 entries, `has_older` false, one request per double `LoadOlder`.
3. **Core reconnect sequences** (close 1001 then backoff; presence online while online; foreground on a live socket). All end online with `subscribe` for T and no store write. A silent socket was not closed after 15 seconds of fake time but is within 20: the bound in Decision 6.
4. **Bridge reconnect sequences** (late heartbeat then `Resume`; close 1001 then retry). Outputs as written in Decision 5.
5. **Tampered handshake.** A flipped last byte of the first message gives no reply, `Refusal::Handshake` and an unchanged registry. A flipped last byte of the reply gives `InitiatorError::Handshake`.
6. **100 rooms on local workerd.** Without pings, a cold first run lost phones to the 15-second heartbeat sweep. With pings every 5 seconds, three runs all passed: pairing 1.5 to 2.9 s, 8000 frames 1.3 to 3.9 s, limits 0.5 to 1.7 s, control rooms 0.5 to 1.9 s, 10 to 18 s per run including the relay start. 34 rooms closed with 4413 and forwarded 0 frames; 33 rooms closed with 4429 after 100 to 149 forwarded frames; the 33 control rooms stayed open.

## Review bar

The scenario checks prove:

- Logic and state of the phone core and the desktop bridge for the five reconnect situations, the incompatible case and paging, driven by fake time and fake events as the scenarios list them.
- That the handshake refuses a changed message.
- That the relay's forwarding, frame size limit and rate limit hold with 100 rooms in parallel, in the local Workers runtime on one machine.
- That the protocol README states the policy and the current range, that the relay README records a load run, and that every test the threat model names exists.

They leave out, as accepted risks:

- Whether the iOS and Electron shells deliver these events as modelled: URLSession reporting a dead socket after a resume, `scenePhase` foreground, the network monitor, Electron's `powerMonitor` resume, timers during a suspension.
- Real Cloudflare behaviour: the close codes of a redeploy, the hosted relay's capacity, the edge and real network latency.
- Whether each linked test is a sound proof of its mitigation. The check proves only that the test exists. A reviewer judges the fit by reading.
- How the iOS app draws the update screen. The banner text comes from the core's view model, which the checks cover.
- The desktop's page size and trimming, and phone UI performance with 5000 entries in memory.
- The iOS Keychain settings.

## Risks / Trade-offs

- Keeping the socket open for an incompatible paired phone holds one idle relay socket per such phone. The relay uses hibernation and answers `ping` without waking the room, so the cost is small. The gain is recovery with no user action.
- The load test adds about 10 to 20 seconds to `pnpm --filter @pi-gui/relay test`.
- The threat model check proves existence, not relevance. Renaming a linked test breaks the check, which is the point.
