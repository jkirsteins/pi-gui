# Tasks

All paths are relative to the repository root. Read `design.md` first; it explains every choice below. Write each scenario's test first, see it fail, then implement. Commit and push after each group whose scenarios pass. Run Rust commands with `~/.cargo/bin` on `PATH`.

## 1. Projection wire types in the protocol crate

- [x] 1.1 In `crates/pi-remote-protocol/tests/generated.rs`, add to the TypeScript needles: `"subscribe"`, `"page_request"`, `"transcript_page"`, `export interface Project`, `export interface ThreadSummary`, `export enum ThreadStatus`, `export interface TranscriptEntry`, `export enum EntryKind`, `export interface TranscriptPage`, `export interface StateSnapshot`, `export interface StateChange` and `export type ThreadAction`. See it fail.
- [x] 1.2 In `crates/pi-remote-protocol/src/envelope.rs`, add the types of design.md Decision 7 and replace the `Message` enum with the one there. Each new type gets a one-line doc comment. Export the new types from `src/lib.rs`. Update the two test helpers that build placeholder messages: `tests/frames.rs` `msg(seq)` becomes a `Message::StateChange(StateChange { seq, base: seq.saturating_sub(1), projects: None, threads: vec![], removed_threads: vec![], thread_order: None, transcript: None })`, and `tests/pairing.rs` `hello(id)` becomes `Message::Command { id: id.into(), thread: "t".into(), action: ThreadAction::Stop }`. Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.
- [x] 1.3 In `crates/pi-remote-protocol/tests/readme.rs`: add `(HeadingLevel::H3, "Projection")` to `HEADINGS`. Make `sections` also collect the text under each heading (the `Text` and `Code` events outside the heading). Add a check to `check_readme` that the `Projection` section's text contains each of `subscribe`, `state_snapshot`, `state_change`, `page_request`, `transcript_page`, `command`, `command_result`, `seq` and `base`, with an error naming the missing one. In `readme_check_ignores_headings_inside_code_fences`, add a `### Projection` section to the `valid` text that names all of them, and add two cases that must fail: the `valid` text without the word `base`, and the `valid` text without the `### Projection` section. See `readme_documents_the_protocol_and_threat_model` fail on the current README.
- [x] 1.4 In `crates/pi-remote-protocol/README.md`: under `### Pairing payload` add that the relay URL is the relay's base URL and the phone connects to `<relay URL without a trailing slash>/v1/rooms/<room id>/phone/<phone id>`, where the phone id is the phone's own random 16-byte id (unpadded base64url) and is not part of the payload. Under `### Envelope`, change the list of messages to the new variants. Add a `### Projection` section after `### Envelope` with every rule of design.md Decision 7 and a short JSON example of a `state_snapshot` and a `state_change`. Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope` and `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model` pass, `cargo test -p pi-remote-protocol` passes, and `pnpm exec prettier --check crates/pi-remote-protocol/README.md` passes.

## 2. Crate skeleton, effects and the test harness

- [x] 2.1 Create `crates/pi-remote-core/Cargo.toml` per design.md Decision 1 and add `"crates/pi-remote-core"` to the root `Cargo.toml` members (keep the list sorted). Module layout: `src/lib.rs` (`boltffi::scaffolding!();`, `#![allow(clippy::unsafe_derive_deserialize)]` as in the spike, modules, re-exports), `src/effects.rs` (Decision 2), `src/app.rs` (the `App` named `RemoteCore`, `Event`, `Model`, `update`, `view`), `src/connection.rs` (Decisions 4 and 5), `src/credentials.rs` (Decision 6), `src/mirror.rs` (Decision 8), `src/view.rs` (view model types), `src/demo.rs` (Decision 10), `src/ffi.rs` (Decision 11).
- [x] 2.2 Write `src/effects.rs` with the five effects of Decision 2 and the `Effect` enum with `#[effect(facet_typegen)]`. Write `Event` per Decision 3: shell events first, internal events after them with `#[serde(skip)] #[facet(skip)]`.
- [x] 2.3 Write `tests/common/mod.rs` with `Shell` and `FakeDesktop` per design.md Decision 12. Test files include it with `mod common;`.

## 3. Pairing and stored credentials

- [x] 3.1 Write `tests/pairing.rs` with `pairs_from_a_scanned_code_and_reconnects_from_stored_credentials` and `ending_answers_stop_retrying`, exactly as their scenarios say. Record the state after each step to check the order of states, starting with `core.view()` of the new core before `Start` is sent (it must be `Starting`, from the default model). For "requests no retry timer and no new socket", count timers and `Connect`s before and after `Foreground` plus `advance(600_000)`. For (b) give the fake desktop a pairing whose expiry is not after its fixed time. For (c) give the fake desktop the range `{ min: 2, max: 2 }`. For (b), (c) and (d) assert that the socket log has `Close` for that `conn` right after the reply is resolved. In the first test, assert the URL ends with `/phone/` plus an id that matches `[A-Za-z0-9_-]{22}` (check each character; no regex crate) and decodes with `BASE64URL_NOPAD` to the 16 random bytes the shell gave, and that the relaunch from stored credentials uses the same URL. For the end of (d), resolve `Pair` with a new code on the same shell (the shell's random counter has moved on), and assert the new URL's id matches the pattern and differs from the first id. For (d) pair, call `registry.revoke` on the phone key, start a new shell from the stored bytes and connect. For (e) pair, bring the core online with a snapshot that has thread T and T's transcript, then resolve the socket with `Closed { code: 4409 }`; count `Connect`s and timer requests across `advance(600_000)` and `NetworkChanged` (both add nothing), then `Foreground` (exactly one new `Connect` with the same URL), then `Opened` and `Closed { code: 4409 }` on that socket, `advance(600_000)` (nothing), then `Foreground`, `Opened`, `online` presence and the desktop's reply, and assert `Online` and that the storage log has no new `Save`.
- [x] 3.2 Implement `Start`, `Pair`, the connect URL, presence handling, the handshake and its four outcomes, credentials with the phone id, `CloseRule` and `RELAY_CLOSE_RULES` with the entries for 4409 and 4403, and the `InUseElsewhere { retrying }` state with its one try per `Foreground` after 4409, per design.md Decisions 2, 4 and 6. Verify: both checks pass with `node scripts/check-cargo-test.mjs pi-remote-core pairing <test name>`.

## 4. Recovery

- [x] 4.1 Write `tests/connection.rs` with `desktop_offline_and_back_resyncs_without_pairing` and `lost_silent_or_refused_socket_retries_with_backoff_and_jitter`, exactly as their scenarios say. For the restarted desktop, make a new `FakeDesktop` with the same key pair and a copy of the registry. For the waits, report each later attempt's close with `Closed { code: 1006 }` and no `Opened` before it, so no heartbeat starts; the one new timer request after each close is the retry wait, and the test reads its `ms`. Old heartbeat timers of the first socket stay in the harness and must start nothing when they fire. For the silent socket, resolve `Opened`, send no frame, assert one `ping` at once, then `advance` 5000 ms at a time: one `ping` at 5 s and at 10 s, and `Close` for that `conn` at 15 s. For the 4403 run, resolve `Opened` and then `Closed { code: 4403 }` on each refused attempt, and assert the state and view after each step as the scenario says.
- [x] 4.2 Implement the backoff, immediate retry, the 4403 rule of design.md Decision 4 and the heartbeat with the ping on open of design.md Decision 5. Verify: both checks pass with `node scripts/check-cargo-test.mjs pi-remote-core connection <test name>`.

## 5. Mirror, composer and the stale view

- [x] 5.1 Write `tests/mirror.rs` with `thread_list_follows_snapshot_and_changes_and_recovers_from_a_gap`, `open_thread_streams_and_pages_older_entries`, `composer_sends_steers_queues_and_stops` and `unreachable_desktop_keeps_a_stale_read_only_view`, exactly as their scenarios say. Decrypt every binary frame the phone sends with the fake desktop's session to check `subscribe`, `page_request` and `command` frames and to count them.
- [x] 5.2 Implement `src/mirror.rs`, `src/view.rs` and the composer per design.md Decisions 7, 8 and 9. Verify: the four checks pass with `node scripts/check-cargo-test.mjs pi-remote-core mirror <test name>`.

## 6. Demo host

- [x] 6.1 Write `tests/demo.rs` with `demo_host_simulates_a_desktop_inside_the_core`, exactly as its scenario says. Assert over the whole run that the shell got no socket, storage or random request.
- [x] 6.2 Implement `src/demo.rs` and its wiring in `src/app.rs` per design.md Decision 10. Verify: `node scripts/check-cargo-test.mjs pi-remote-core demo demo_host_simulates_a_desktop_inside_the_core` passes.

## 7. FFI object, typegen and portability

- [x] 7.1 Write `tests/ffi.rs` with `a_shell_drives_the_core_through_the_ffi_bridge`, exactly as its scenario says. Decode requests with `bincode::deserialize::<Vec<crux_core::bridge::Request<EffectFfi>>>` and the view with `bincode::deserialize::<ViewModel>`.
- [x] 7.2 Implement `src/ffi.rs` per design.md Decision 11. Verify: `node scripts/check-cargo-test.mjs pi-remote-core ffi a_shell_drives_the_core_through_the_ffi_bridge` passes.
- [x] 7.3 Write `tests/typegen.rs` with `shell_types_generate_swift` per design.md Decision 11. Check that the Swift output contains `ViewModel`, `enum Event`, `SocketOperation`, `SocketEvent`, `StoreOperation`, `StoreOutput`, `RandomOperation`, `TimerOperation` and `RenderOperation`, and does not contain any internal event variant name (for example the socket and timer variants of `Event`; list them in the test). Delete the temporary folder at the end.
- [x] 7.4 Write `scripts/check-remote-core-portable.mjs` per design.md Decision 11. Verify: `node scripts/check-remote-core-portable.mjs` exits 0; it exits 1 after renaming the test function (then restore it). It passes `pnpm exec prettier --check scripts/check-remote-core-portable.mjs` and `pnpm exec eslint scripts/check-remote-core-portable.mjs`.

## 8. Whole-repository checks

- [x] 8.1 Verify: `pnpm check:rust` passes (fmt, clippy with `-D warnings`, all workspace tests), and every `Verified by` command of `specs/remote-client-core/spec.md` and `specs/remote-protocol/spec.md` passes. Review the diff for unused code, duplicate paths and comments that only repeat the code.

## Review fix round 1

Findings from the review of PR #137 at head `467a06f7`. Each fix below was tried in a scratch copy outside the worktree. With all of them applied, every existing `pi-remote-core` and `pi-remote-protocol` test passed, the reviewer's regressions passed, and clippy with `-D warnings` was clean. Write each regression step first, run the scenario's `Verified by` command and see it fail, then make the fix and see it pass. Run Rust commands with `~/.cargo/bin` on `PATH`. Commit and push once after all tasks, with `pnpm check:rust` passing.

- [x] R1.0 Test harness (needed by R1.1). In `crates/pi-remote-core/tests/common/mod.rs`, give `Shell` two new public fields: `pub defer_writes: bool` (initialized `false` in `with_store`) and `pub writes: Vec<Request<StoreOperation>>` (initialized empty). In `run`, in the `Effect::Store(mut request)` arm, right after `let operation = request.operation.clone();`, add: `if self.defer_writes && !matches!(operation, StoreOperation::Load) { self.writes.push(request); continue; }`. Add the method `pub fn finish_write(&mut self, i: usize)`: it removes `self.writes[i]`, sets `self.store` to `Some(value.clone())` for `Save { value }` and to `None` for `Delete` (panic with "a write was expected" for `Load`), pushes the operation to `self.log.stores`, then resolves the request with `StoreOutput::Done` and passes the returned effects to `self.run`. Import `crux_core::Request` if the file does not have it yet.

- [x] R1.1 (finding 1, rule 1: a failing test showed that an old Delete can erase a new pairing's Save) Write the storage slot one operation at a time in the core, so the order is right whatever the shell does.
  - `src/app.rs`, `Model`: add `pub(crate) store_busy: bool` and `pub(crate) store_next: Option<StoreOperation>`.
  - `src/connection.rs`, in `impl Model`, add:
    - `pub(crate) fn write_store(&mut self, operation: StoreOperation) -> Cmd`: if `store_busy`, set `store_next = Some(operation)` (a newer write replaces an older waiting one, because the slot only keeps the last value) and return `Command::done()`. Otherwise set `store_busy = true` and return `Command::request_from_shell(operation).then_send(|_| Event::StoreDone)`.
    - `pub(crate) fn on_store_done(&mut self) -> Cmd`: set `store_busy = false`; if `store_next.take()` is `Some(operation)`, return `self.write_store(operation)`, else `Command::done()`.
  - In `on_reply`, replace both direct storage requests with `self.write_store(...)`: the `Save { value: creds.encode() }` on an accepted pairing, and the `Delete` on `Refused` with stored credentials.
  - In `handle` in `src/app.rs`, add the arm `Event::StoreDone => self.on_store_done(),`. `Event::StoreDone` stays in the `quiet` list of `update` (no render).
  - Regression step in `tests/pairing.rs` `ending_answers_stop_retrying`, case (d): set `shell.defer_writes = true` on the paired shell before the revoke. After the core reaches `Revoked`, assert `shell.writes.len() == 1` and that it is `Delete`. Then do the existing new pairing with a new code, and after it is online assert `shell.writes.len() == 1` (the Save waits). Call `shell.finish_write(0)` (the Delete), then assert `shell.writes.len() == 1` and that it is `Save { .. }`, then `shell.finish_write(0)`. Then start a new `Shell::with_store(shell.store.clone())`, send `Start`, and assert its state is `Connecting`. Adjust the existing assertions of case (d) that read `shell.log.stores` or `shell.store` so they read them after the `finish_write` calls. Why it fails before the fix: the core requests the Save while the Delete is still open, so `writes.len()` is 2.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-core pairing ending_answers_stop_retrying`.

- [x] R1.2 (finding 2, rule 1: a failing test showed that a heartbeat drop of the one try after 4409 changes the state with no render) In `src/connection.rs` `on_heartbeat`, change `return self.drop_socket();` to `return self.drop_socket().and(render());`, with `use crux_core::render::render;`. Only this path of the quiet `HeartbeatDue` event changes the view, so the other paths keep their quiet behaviour.
  - Regression step in `tests/pairing.rs` `ending_answers_stop_retrying`, case (e): at the end, after the core is `Online` again, close the socket with `shell.closed(4409)`, send `Foreground`, resolve `SocketEvent::Opened`, assert the state is `Reconnecting { attempt: 0 }`, save `let renders = shell.log.renders;`, then `shell.advance(15_000)`. Assert the last entry of `shell.log.closes` is that socket's `conn`, the state is `InUseElsewhere { retrying: false }`, and `shell.log.renders > renders`. Why it fails before the fix: the drop runs inside the quiet heartbeat event and nothing after it renders.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-core pairing ending_answers_stop_retrying`.

- [x] R1.3 (finding 3, rule 1: a failing test showed that a change matching the old `seq` applies after a gap) In `src/mirror.rs` `apply_change`, check `resync_sent` first: `if self.resync_sent { return ChangeOutcome::Ignored; }`, then `if !self.fresh || change.base != self.seq { self.resync_sent = true; return ChangeOutcome::NeedsResync; }`. This is design.md Decision 7: after a gap, ignore every change until a snapshot.
  - Regression step in `tests/mirror.rs` `thread_list_follows_snapshot_and_changes_and_recovers_from_a_gap`: right after the change 6 on 5, deliver a change 4 on 3 that renames a thread to "Do not apply yet". Assert the thread list is unchanged (no row has that title) and the desktop reads no further `subscribe` (still exactly one for the gap). Then continue with the snapshot 7 as before. Why it fails before the fix: `base` 3 equals the last applied `seq`, so the change applies.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-core mirror thread_list_follows_snapshot_and_changes_and_recovers_from_a_gap`.

- [x] R1.4 (finding 4, rule 1: a failing test showed that paging stays stuck when a push moves `start` while a page request is open) In `src/mirror.rs` replace the body of `apply_page` with:
  1. If `self.open` is not `page.thread`, return.
  2. Set `self.loading_older = false`. Only one older-page request is open at a time, so any page for the open thread answers it.
  3. If `page.start >= self.start`, or `page.start + page.entries.len() as u32 < self.start` (the page would leave a hole), return without changing entries.
  4. Otherwise keep only the page entries with `index < self.start`, put them in front of `self.entries`, and set `self.start = page.start`.
  - Regression step in `tests/mirror.rs` `open_thread_streams_and_pages_older_entries`: at the end of the test, run a second part with a new shell and desktop from `online_with_thread()`. Send `OpenThread { thread: "t" }`, read its `subscribe` with `desktop.read`, and deliver a snapshot with `seq` 1, the same project and threads, and the transcript page of `t` from 40 with entries 40 to 59. Send `LoadOlder` and read one `page_request` before 40. Deliver a change 2 on 1 whose transcript is the page of `t` from 39 with entries 39 to 59. Then deliver the transcript page of `t` from 20 with entries 20 to 39. Assert `loading_older` is false, `indexes(&shell)` is `(20..=59)`, and a new `LoadOlder` sends one `page_request` before 20. Why it fails before the fix: the page ends at 39 but `start` is 39, so it does not adjoin, is dropped, and `loading_older` stays true.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-core mirror open_thread_streams_and_pages_older_entries`.

- [x] R1.5 (finding 5, rule 1: a failing test showed that a refusal for thread T appears in U's composer) Tie the composer error to its thread.
  - `src/app.rs`, `Model`: change `composer_error` to `Option<(String, String)>`, which holds the thread id and the text.
  - `handle_message`, `CommandResult { id, ok, error }`:
    - Find the pending entry with that id. If there is none, return `Command::done()` and change nothing.
    - Otherwise remove the entry and take its thread. If `ok` is false, set `composer_error = Some((thread, error or "The desktop refused the command."))`. If `ok` is true, clear `composer_error` only when its thread is that thread.
  - `act`, `TooLarge`: set `Some((thread, "Too long to send.".into()))`.
  - `session_end` in `src/connection.rs`: when a pending command belongs to the open thread (`self.mirror.open`), set `Some((open, NOT_CONFIRMED.into()))`. Then clear `commands` as before.
  - `view`: the composer shows the error text only when its thread is the open thread. `OpenThread` and `CloseThread` keep setting `composer_error = None`.
  - Regression step in `tests/mirror.rs` `composer_sends_steers_queues_and_stops`: at the end of the test, run a second part with a new shell from `paired_online`. Deliver a snapshot with idle threads `t` and `u`. Open `t` and deliver a snapshot whose transcript is an empty page of `t`. Send "hello". Open `u` and deliver a snapshot whose transcript is an empty page of `u`. Then deliver `CommandResult { id: "c1", ok: false, error: Some("T is busy") }`. Assert that the open thread is `u` and its composer error is `None`. Why it fails before the fix: the error is global, so `u` shows "T is busy".
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_sends_steers_queues_and_stops`, and `node scripts/check-cargo-test.mjs pi-remote-core mirror unreachable_desktop_keeps_a_stale_read_only_view` still passes.

- [x] R1.6 (finding 6, rule 1: a failing test showed that a demo command stays pending after its result) In `src/app.rs` `act`, record the command before it goes out. The demo host answers inside `transmit`.
  1. Push `(id.clone(), thread.clone())` to `self.commands`.
  2. Call `transmit`.
  3. On `Ok`, raise `command_counter`. On `Err`, remove that id from `self.commands` again, then handle `TooLarge` as in R1.5.
  - Regression step in `tests/demo.rs` `demo_host_simulates_a_desktop_inside_the_core`: after the existing send to an idle thread, assert `shell.view().thread.unwrap().composer.pending` is false. Why it fails before the fix: the demo result is handled before the command is recorded, so the record never goes away.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-core demo demo_host_simulates_a_desktop_inside_the_core`.

- [x] R1.7 (finding 7, rule 3: the README check passed for a Projection section that names `command_result` but not `command`, which the review bar covers) In `crates/pi-remote-protocol/tests/readme.rs` `check_readme`, match whole words instead of substrings. A name counts only when `text.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))` yields a word equal to it. This also stops `sequence` counting as `seq`.
  - Regression step in `readme_check_ignores_headings_inside_code_fences`: add `assert!(check_readme(&valid.replace("transcript_page command ", "transcript_page request ")).is_err());`. Why it fails before the fix: `command_result` contains `command`.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model` passes on the real README. It exits 1 on a copy of the README whose `### Projection` section has every `` `command` `` changed to `` `request` `` (restore the file afterwards).

Refuted findings: none.

## Review fix round 2

Findings from the review of PR #137 at head `7a262af2`, both on lines of round 1. Both fixes were tried in a scratch copy outside the worktree. With them, every `pi-remote-core` test passed, the reviewer's 8 regressions passed, and clippy with `-D warnings` was clean. Each regression step below failed on `7a262af2` and passed with its fix. Write each regression step first and see it fail, then make the fix. Run `cargo fmt -p pi-remote-core` and `pnpm check:rust`, then commit and push once.

- [x] R2.1 (finding 1, rule 1: a failing test showed that a late refusal for thread T erases the refusal U already shows) Keep only the open thread's composer error. A result for any other thread changes no error. Opening or closing a thread already clears the error, so an error stored for a background thread could never be shown anyway. With this rule, every write to the error is for the open thread, so no other thread can overwrite it.
  - `src/app.rs`, `Model`: change `composer_error` back to `Option<String>`, with the doc comment `/// The open thread's composer error; opening or closing a thread clears it.`
  - `handle_message`, `CommandResult`: keep the lookup and removal of the pending entry. After the removal, if `self.mirror.open.as_ref() != Some(&thread)`, return `Command::done()`. Otherwise set `self.composer_error = (!ok).then(|| error.unwrap_or_else(|| "The desktop refused the command.".to_owned()));`. This replaces both the tagged `Some((thread, text))` and the tagged clear.
  - `act`, `TooLarge`: `Some("Too long to send.".into())`.
  - `session_end` in `src/connection.rs`: keep the condition (a pending command belongs to the open thread), and set `Some(NOT_CONFIRMED.into())`.
  - `view`: `error: model.composer_error.clone()`, with no thread filter.
  - Regression step in `tests/mirror.rs` `composer_sends_steers_queues_and_stops`, in its second part (threads `t` and `u`):
    1. Right after the existing send of "hello" in `t`, also send "again" in `t` (this is `c2`).
    2. Keep the existing `c1` refusal and its assertion that `u` shows no error.
    3. Then send "hello U" in `u` (this is `c3`) and deliver `result("c3", false, Some("U is busy"))`. Assert `u` shows "U is busy".
    4. Deliver `result("c2", false, Some("T is busy"))`, and assert `u` still shows "U is busy".
    5. Why it fails before the fix: the one slot takes `(t, "T is busy")`, and the view filters it out for `u`, so `u` shows `None`.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-core mirror composer_sends_steers_queues_and_stops`, and `node scripts/check-cargo-test.mjs pi-remote-core mirror unreachable_desktop_keeps_a_stale_read_only_view` still passes.

- [x] R2.2 (finding 2, rule 1: a failing test showed that a page for an older request unlocks a different request in flight for the same thread, so the next tap sends a duplicate request) At most one older-page request is in flight per open thread, and only its own answer ends it. An answer to a request with `before = b` ends at index `b - 1` (design.md Decision 7). So a page answers the request when `page.start + page.entries.len() == b`.
  - `src/mirror.rs`, `Mirror`: replace `loading_older: bool` with `pub older_in_flight: Option<u32>`, with the doc comment `/// The \`before\` value of the one older-page request in flight.` Every place that sets `loading_older = false` sets `older_in_flight = None`: `begin_session`, `end_session`, `open_thread` and `apply_snapshot`.
  - `older_request`: refuse when `older_in_flight.is_some()` (instead of `loading_older`). On success, set `older_in_flight = Some(self.start)` and return `(thread, self.start)` as now.
  - `apply_page`, the first check: compute `let end = page.start + page.entries.len() as u32;`, and return without any change unless the page is for the open thread and `self.older_in_flight == Some(end)`. Then set `older_in_flight = None` and keep the round 1 merge rules unchanged (no merge when `page.start >= self.start` or the page leaves a hole; otherwise put the entries below `start` in front and set `start`). A page while no request is in flight now changes nothing.
  - `src/app.rs` `view`: `loading_older: model.mirror.older_in_flight.is_some()`. `ThreadView.loading_older` stays a `bool`.
  - Regression step in `tests/mirror.rs` `open_thread_streams_and_pages_older_entries`, at the end of its last part (after the `page_request` before 20 is read):
    1. Send `OpenThread { thread: "t" }` and read its `subscribe`.
    2. Deliver a snapshot with `seq` 3, the same project and threads, and the page of `t` from 60 with entries 60 to 79.
    3. Send `LoadOlder` and read one `page_request` before 60.
    4. Deliver the late page of `t` from 0 with entries 0 to 19 (the answer to the earlier request before 20). Assert `loading_older` is still true, and that a new `LoadOlder` sends nothing.
    5. Deliver the page of `t` from 40 with entries 40 to 59. Assert `loading_older` is false and `indexes(&shell)` is `(40..80)`.
    6. Why it fails before the fix: any page for the open thread clears `loading_older`, even when it is dropped as disjoint.
  - Verify: `node scripts/check-cargo-test.mjs pi-remote-core mirror open_thread_streams_and_pages_older_entries`.

Refuted findings: none.
