## Context

A phone start goes like this on `jk`:

- Phone core: `start_thread` in `crates/pi-remote-core/src/app.rs` builds `Message::StartThread` with `id = "c<command_counter + 1>"`, the choices, the picks (model and thinking level, version 6) and empty `attachments`. `Model.starting: Option<String>` holds the id. With New thread attachments it calls `start_thread_upload(message)` in `uploads.rs`. That uploads each draft as `"<id>-<index>"` with the start id as command. `finish_upload` then fills `attachments` with the upload ids and transmits the message. A `command_result` with the start id clears `starting` and opens the thread or shows the error.
- On a session end, `session_end` in `crates/pi-remote-core/src/connection.rs` first calls `abort_upload(NOT_SENT)`. For a start that is still uploading, that shows "Not sent: the connection was lost.", clears `starting` and gives the drafts back. Then it clears any other `starting` and sets `start_error` to `NOT_CONFIRMED` ("Not confirmed: the connection was lost.").
- Desktop: `PhoneView` in `apps/desktop/electron/remote/phone-view.ts` passes each `start_thread` to `handlePhoneStart` in `phone-start.ts`, with `takeAttachments` and `dropAttachments` bound to that view's `PhoneUploads`. `handlePhoneStart` checks the start, then returns `launch()`. That takes the attachments, calls `host.startThread(input)` and answers `commandResult(id, undefined, { thread })`. `main.ts` makes a new `PhoneView` on every phone connection and disposes it on disconnect. A disposed view drops answers that arrive later.

So a lost connection during the roughly 60 seconds of a worktree start loses the answer. The phone shows an error, the user sends again with a new id, and a second thread starts.

## Goals / Non-Goals

**Goals:** the confirmed understanding: unique ids across app restarts, a pending start that survives a connection loss and is sent again with the same id, and a desktop that answers a repeated version 8 id with the first answer while other ids always start fresh.

**Non-Goals:**

- A desktop guard that blocks starts with the same text in a time window. The user rejected it.
- Only changing the phone error text. The user rejected it.
- The desktop New thread screen and phone sends into existing threads. They do not change.
- A connection loss while a start is still uploading. It keeps today's behaviour: "Not sent", the drafts come back, and no `start_thread` goes out.
- Keeping a pending start across a phone app restart. The pending start lives in memory only.
- Keeping the desktop's answer memory across a desktop app restart. See Decision 2.
- iOS view changes. The sheet already shows `pending` and `error` from the view model.

## Decisions

### 1. Phone start ids come from 16 random bytes

The core asks the shell for random bytes, as it does for keys and handshake seeds. The iOS shell fills them with `SecRandomCopyBytes`.

- New type in app.rs:
  ```rust
  pub(crate) struct PendingStart {
      /// None until the shell returns the random bytes of the id.
      pub id: Option<String>,
      /// The `start_thread` to send. `finish_upload` fills in the upload ids; a resend sends it as it is.
      pub message: Message,
  }
  ```
  `Model.starting` becomes `Option<PendingStart>`. `new_thread_view` keeps `pending: self.starting.is_some()`. The `CommandResult` branch matches when `self.starting.as_ref().and_then(|s| s.id.as_deref()) == Some(id.as_str())`.
- `start_thread` runs its checks as today. It builds the message as today, with `id: String::new()`. It sets `starting = Some(PendingStart { id: None, message })`, clears `start_error`, and returns `Command::request_from_shell(RandomOperation { len: 16 }).then_send(Event::StartId)`. It no longer uses or changes `command_counter`.
- New internal event in `crates/pi-remote-core/src/effects.rs`, next to `PhoneKey`, with `#[serde(skip)]` and `#[facet(skip)]` so the generated shell types do not change:
  ```rust
  /// The shell returned random bytes for a thread start id.
  StartId(Vec<u8>),
  ```
- `on_start_id(bytes)`: if `starting` is not a `PendingStart` with `id: None`, do nothing. If `bytes.len() != 16`, set `starting = None` and `start_error = Some("The thread did not start.")`. Else let `id = format!("s-{}", BASE64URL_NOPAD.encode(&bytes))` (24 characters; upload ids add `-<index>`, all below the desktop's 128). Set it as `PendingStart.id` and as the message's `id`. Then, if `self.uploads.has_new_thread_drafts()`, return `self.start_thread_upload(message.clone())`. Else return `self.send_start()`.
- `finish_upload`, branch `Target::Start`: after it fills `attachments`, it stores the filled message in `starting.message`, then transmits as today. Its error handling stays as it is.
- `send_start(&mut self) -> Cmd` transmits a clone of `starting.message`. On `Ok`, it returns the send. On `Err(FrameError::TooLarge)`, it sets `starting = None` and `start_error = Some("Too long to send.")`. On any other error, it keeps `starting` and returns `Command::done()`: the next session sends it.

Random ids need no store, so they are unique after a restart without any saved counter. 128 random bits make a clash between two phones negligible, so the desktop memory is not split by phone.

### 2. The desktop remembers answers in memory, for the life of the app

- `phone-start.ts` gets, at module level:
  ```ts
  export const MAX_REMEMBERED_STARTS = 100;
  const answers = new Map<string, Promise<Message>>();
  ```
  The map lives as long as the main process. `PhoneView` is made new on every phone connection, but every view calls the same `handlePhoneStart`, so the memory lasts across connections. `PhoneStartHost` and `main.ts` do not change.
- `handlePhoneStart`, right after the id check and before any other check: `const retry = RETRY_START_ID.test(id); const known = retry ? answers.get(id) : undefined; if (known) return known;`. The lookup comes first so that a repeat still gets the thread even if the project state changed since the first start. A repeat needs no uploads: the first start already took them.
- Only a start that passes every check is remembered. In place of `return launch();`: `const answer = launch(); if (!retry) return answer; answers.set(id, answer);`, then, while `answers.size > MAX_REMEMBERED_STARTS`, delete the first key (the oldest; a `Map` keeps insertion order), then `return answer;`. `launch()` never rejects. A start refused by a check is not stored. A repeat of it is checked again and gets the same refusal.
- Only ids of the version 8 form are looked up and stored: `const RETRY_START_ID = /^s-[A-Za-z0-9_-]{22}$/;`. A phone older than version 8 sends `c<counter>`, and its counter starts again at `c1` after an app restart. So its ids repeat for new starts and must never be remembered (review fix round 1).
- The map is shared by all tests in one test file. New tests use version 8 ids that no other test uses (R(repeat-a), `s-0000000000000000view-a`, R(fill-0) and so on). The existing tests keep their ids; those are not of the version 8 form, so they are not remembered.
- Memory only, not persisted. A repeat only comes from a phone that lost its connection during one start. A desktop restart in that window is rare, and a restart usually breaks the start anyway. Persisting would need a file, a format and cleanup for little gain. This is an accepted risk: if the desktop restarts after the thread was created but before the phone got the answer, the resend starts a second thread.
- 100 entries cover every realistic retry. One pending start per phone and one phone online at a time means only the newest entry is ever repeated.

### 3. A failed start keeps its failure

A repeat of a failed start gets the same error and does not start again. Reasons:

- The phone resends only after a connection loss. The resend must report what happened to the first start. A silent second try is a new start the user did not ask for.
- A failed worktree start may leave state behind until its cleanup ends. A second try at once can hit it.
- The user can tap Start again. That makes a new id and a new start. This is the explicit retry.
- One rule ("an id gets one answer") is simpler than an exception for failures.

### 4. The phone keeps a start pending until it gets an answer or must give up

- `session_end` (connection.rs) keeps calling `abort_upload(NOT_SENT)` first, so a start that is still uploading behaves as today. Then it keeps `starting` when `self.peer_version >= Some(START_RETRY_SINCE_VERSION)`. Else it does what it does today: `starting.take()` and `start_error = NOT_CONFIRMED`.
- New `give_up_start(&mut self)` in connection.rs: `if self.starting.take().is_some() { self.start_error = Some(NOT_CONFIRMED.into()); }`. Call it in the `CloseRule::Replaced` branch of `on_socket`, in `refused()`, and in the `InitiatorError::Incompatible` branch of `on_reply`.
- Why incompatible gives up although the core now handshakes again after the next `online` presence: a desktop that changed its versions was restarted with a new build, so its answer memory is gone, and a resend could start a second thread.
- The `one_try` branch of `lost()` needs no call: `one_try` is set only by `on_foreground` from `InUseElsewhere { retrying: false }`, which only the replaced close reaches, and that already gave the start up. No new start is possible before the core is online again, because `can_start` needs `Online`.
- `on_reply`, on `Ok(session)`, after it pushes `subscribe`: if `starting` is `Some` and the new session's version is at least `START_RETRY_SINCE_VERSION`, push `send_start()` when the id is `Some` and no upload is running (`!self.uploads.running()`). If the id is `None`, the `StartId` event sends it later. If the new version is lower, call `give_up_start()`.
- The resend sends the stored message, with the same id and the same attachment ids. It does not upload again: the first `start_thread` reached the desktop or was lost on the wire after the uploads were done.
- There is no time limit. The core keeps reconnecting with its backoff (at most 30 seconds between tries) and through "desktop offline". The desktop keeps the answer for its whole run, so a late resend is still safe. A time limit would bring back the duplicate: the user would send again with a new id while the first start may have worked. While the start is pending, the sheet shows its spinner and the user can close it with Cancel, as today. The thread opens when the answer comes.
- The resend does not check `can_start`. The desktop already checks the start, and the mirror is stale until the first snapshot of the new session.

### 5. Protocol version 8 tells the phone that resending is safe

A new phone with an old desktop must not resend: the old desktop has no memory and would start a second thread. On `jk`, versions 5 (`PROJECT_ACTIONS_SINCE_VERSION`), 6 (`NEW_THREAD_OPTIONS_SINCE_VERSION`) and 7 (`THREAD_MODEL_SINCE_VERSION`, PR #228) are taken. This change first used 7; it moved to 8 when #228 merged. So:

- `crates/pi-remote-protocol/src/lib.rs`: `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 8 }`. Keep `THREAD_MODEL_SINCE_VERSION = 7` from `jk`. `START_RETRY_SINCE_VERSION` becomes `8`, with the doc line "The first protocol version whose desktop answers a repeated `start_thread` id with the first answer."
- Version 8 adds no message and no field. The generated TypeScript and Swift do not change.
- The desktop's bridge (`crates/pi-remote-node`) uses `SUPPORTED_VERSIONS`, so a desktop built from this change speaks version 8. The desktop memory (Decision 2) ships in the same build.
- `crates/pi-remote-protocol/README.md`: "Today that is versions 1 to 8.", and after `jk`'s version 7 sentence in the message list: "Version 8 adds no message: a desktop of version 8 answers a repeated `start_thread` id with the first answer, so a phone may send a pending start again after a reconnect."
- These 6 tests fail at version 8 until they change (the version 8 spike below ran them):
  - `crates/pi-remote-protocol/tests/versions.rs` `overlapping_ranges_agree_on_the_highest_common_version`: as its modified scenario says: `range(1, 8)`, the second pair's sessions at version 8, `THREAD_MODEL_SINCE_VERSION` 7, and a new `assert_eq!(START_RETRY_SINCE_VERSION, 8);`.
  - `crates/pi-remote-protocol/tests/readme.rs` `readme_states_the_compatibility_policy_and_the_supported_range`: it builds the expected range from `SUPPORTED_VERSIONS`, so it passes once the README says 1 to 8. The test file does not change.
  - `crates/pi-remote-core/tests/pairing.rs` `ending_answers_stop_retrying` case (c): the unsupported desktop becomes `{ min: 9, max: 9 }`, and the phone range in its assertion becomes 1 to 8.
  - `crates/pi-remote-core/tests/screen.rs` `screen_and_banner_follow_the_connection`: the newer desktop becomes 9 to 9, and the details become "Update this app. It speaks protocol 1 to 8, and the desktop speaks 9 to 9." and "Update pi-gui on your Mac. This app speaks protocol 1 to 8, and the desktop speaks 0 to 0.".
  - `crates/pi-remote-core/tests/project_header.rs` `folding_stays_on_the_phone_and_survives_a_restart`: it asserts the session version `Some(7)`; it becomes `Some(8)`.
  - `crates/pi-remote-core/tests/new_thread.rs` `a_pending_start_is_given_up_when_the_core_stops_reconnecting_or_the_desktop_is_too_old`: the old desktop becomes `VersionRange { min: 1, max: 7 }`, and the incompatible desktop `VersionRange { min: 9, max: 9 }`.
- Some existing scenario texts say "a session of version 6" or "of version 7" for `paired_online`, which now gives version 8. Their checks need that version or higher, so they stay true, and their text is not changed here.

### 6. The renumbering is expressed in the active change

The change was archived in the pull request (`openspec/changes/archive/2026-12-23-phone-start-thread-idempotent`) before #228 merged. The gates check an active change, so the archive is undone: the change folder is back at `openspec/changes/phone-start-thread-idempotent/`, and `openspec/specs/desktop-remote-api`, `remote-client-core` and `remote-protocol` are back to `jk`'s text. The deltas carry the version 8 text. The change is archived again before the merge, which writes the deltas into the main specs.

## Spikes

All spikes ran in throwaway copies outside the worktree. Each copy was deleted afterwards.

- Reconnect paths in the core test harness (copy of the first base, test `spike_reconnect`). A start in P1 sent `start_thread` with id "c1". `presence(false)` gave state `DesktopOffline` and the error "Not confirmed: the connection was lost.". `presence(true)` and `handshake` gave a new session, and `desktop.read` returned that session's `subscribe`. `closed(1006)`, `advance(60_000)` and `connect_and_handshake` gave a second reconnect and a readable session. The test shell's random fill gives a new byte value per request for any length other than 4 (4 is the jitter), so a 16-byte request gives known, distinct bytes.
- `FakeDesktop.versions` is public, and tests already set it. `desktop.registry.revoke(...)` with a new handshake gives `Refused` (`pairing.rs` case (d)), for the revoked case.
- The internal events `PhoneKey`, `Seed` and `Jitter` carry `#[serde(skip)]` and `#[facet(skip)]`. So `StartId` adds nothing to the generated shell types.
- iOS `resolveRandom` in `apps/ios/Pi/Shell/CoreShell.swift` sends empty bytes when `SecRandomCopyBytes` fails. Decision 1 turns that into the error "The thread did not start.".
- `main.ts` makes a new `PhoneView` in `phone.connected` and disposes it in `phone.disconnected`. A disposed view drops later answers (`if (!this.disposed)`). So the memory must live outside the view (Decision 2).
- On a copy of `origin/jk` (`git archive origin/jk`, `pnpm install --frozen-lockfile`):
  - Desktop memory. I added the module-level map of Decision 2 to `phone-start.ts` around `launch()`, and two throwaway tests. `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts apps/desktop/tests/unit/phone-view.spec.ts` passed all 13 tests, the existing ones too. With a start held on a promise, two calls with id "repeat-a" gave equal answers and one start. 100 fill ids gave 100 starts, a repeat of "fill-99" gave none, and "repeat-a" then started again (pushed out). Two `PhoneView`s on `fakeHost` of `phone-fake-host.ts` (start held, the first view disposed before the second got the same id) gave one start, and the only `command_result` sent was `{"type":"command_result","content":{"id":"view-a","ok":true,"thread":"ws:started"}}`.
  - Version 8, rerun on a copy of `origin/jk` b9681ca4f (`git archive origin/jk`, then `git diff <merge base> HEAD -- crates apps` of this branch applied with `git apply --reject`, then `pnpm install --frozen-lockfile`). All behaviour code applied. Only the version-number hunks were rejected: `pi-remote-protocol` `README.md`, `src/lib.rs` and `tests/versions.rs`, and `pi-remote-core` `tests/pairing.rs`, `tests/project_header.rs` and `tests/screen.rs`. With only `lib.rs` set to 1 to 8 and `START_RETRY_SINCE_VERSION = 8`, `cargo test --no-fail-fast -p pi-remote-protocol -p pi-remote-core -p pi-remote-node` failed exactly these 6 tests: `versions` `overlapping_ranges_agree_on_the_highest_common_version`, `readme` `readme_states_the_compatibility_policy_and_the_supported_range`, `pairing` `ending_answers_stop_retrying`, `screen` `screen_and_banner_follow_the_connection`, `project_header` `folding_stays_on_the_phone_and_survives_a_restart`, and `new_thread` `a_pending_start_is_given_up_when_the_core_stops_reconnecting_or_the_desktop_is_too_old` (its 8-only desktop is now compatible). A seventh, `threat_model` `the_threat_model_links_every_mitigation_to_an_existing_test`, failed only before `pnpm install` (missing `@peculiar/x509` for `apps/relay/scripts/app-attest.mjs`) and passed after it, so it is not a version failure. After the fixes of Decision 5 (and the README lines of task 5.2), the same `cargo test` exited 0: 41 test targets, 126 tests, none failed. The give-up test then drives an incompatible 9-only desktop and an old 1 to 7 desktop. `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts apps/desktop/tests/unit/phone-view.spec.ts` passed 13 of 13.
  - Version 7 (the earlier run, when this change used version 7): with `SUPPORTED_VERSIONS` set to 1 to 7, a paired core with the desktop offline, `desktop.versions` set to 8 to 8, the desktop online and `handshake` gave `Incompatible`.

## Risks / Trade-offs

- A desktop restart between thread creation and the answer still gives a duplicate on resend. Accepted (Decision 2).
- A resend whose first `start_thread` never reached the desktop finds no uploads on the new connection (they belonged to the old `PhoneView`). With attachments, the desktop then answers "An attachment is missing. Send again." and starts nothing. Accepted: no duplicate, and the user sees a clear error.
- A phone app restart while a start is pending loses the pending start. If the user sends again, a second thread may start. Accepted: the user asked for unique ids across restarts, not for a kept pending start.
- A phone that speaks version 8 with a desktop of version 7 or lower behaves as today and shows "Not confirmed".

## Review bar

The scenario checks prove:

- The phone core's logic and state with a fake desktop: the random id, also as the upload command, one pending start, the resend with the same id and attachments after an offline desktop and after a socket close, opening the answered thread, and giving up on replaced, revoked, incompatible and version 6.
- The desktop handler with a fake host: one start for a repeated version 8 id, a fresh start for each repeated `c1` of an older phone, also while the first runs, the same answer for every repeat, the same error for a failed start, two starts for two ids, and the 100-entry limit.
- That a repeat on a new `PhoneView`, after the first was disposed, gets the first start's answer with one start.
- The protocol constants and the version agreement.

They leave out, as accepted risks:

- The iOS sheet, the real relay, the real network and the real worktree start.
- A desktop restart or a phone app restart during a start.
