## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `SUPPORTED_VERSIONS.max` is still 15 on `jk`; if not, use the next free number (see design.md). Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. Use its names and file paths as written. Run `pnpm install` once if the worktree has no `node_modules`.
- [x] 0.3 For each scenario, write the test first and see it fail. Then make it pass with the scenario's `Verified by` command.

## 1. Driver (Decisions 2 to 4)

- [x] 1.1 Create `packages/pi-sdk-driver/test/message-ids.test.mts` on the setup of `sent-from-phone.test.mts`, with a prompt template and an extension file in the agent folder. Write the two driver scenarios of `specs/message-ids/spec.md`.
- [x] 1.2 Add `messageId?` to `SessionMessageInput` and `SessionTranscriptMessage`, and `hasUserMessage` to the driver interface in `packages/session-driver`. Wire `hasUserMessage` through `pi-sdk-driver.ts`, `SESSION_METHODS` in `process/protocol.ts` and `apps/desktop/electron/runtime/runtime-driver.ts`.
- [x] 1.3 Create `packages/pi-sdk-driver/src/compat/pi-message-id.ts` and install it where `installStepEnd` is installed.
- [x] 1.4 In `session-supervisor.ts`, use `withMessageId` for the direct prompt, `queueMessageWithPi` and the turn started from the queue. Match by id at `message_start`, set the id again at `message_end`, and remove the text match.
- [x] 1.5 Fill `messageId` in `session-supervisor-utils.ts` when the transcript is read.
- [x] 1.6 Run `sent-from-phone`, `queue-after-settle`, `thread-pause`, `thread-messages` and `archived-send-guard` in `packages/pi-sdk-driver/test`.

## 2. Shared core and window (Decision 1)

- [x] 2.1 Write the scenario of `specs/shared-client-core/spec.md` in `crates/pi-client-wasm/tests/client_core.rs`.
- [x] 2.2 Add `crates/pi-client-core/src/message_id.rs`. Add the random bytes to `send_begin` and `message_id` to `Submit` in `crates/pi-client-wasm`.
- [x] 2.3 Pass the bytes in `apps/desktop/contracts/client-core.ts`, and pass the effect's message id to `api.submitComposer` in `use-session-composer.tsx`. Add no new decision or state in TypeScript. Run `node scripts/check-client-core-owner.mjs`.

## 3. Main (Decisions 4 and 5)

- [x] 3.1 Create `apps/desktop/tests/unit/message-ids.spec.ts` on the fake conversation of `phone-queue.spec.ts`. Write the scenario "A repeated id is sent once, and a failed send frees its id".
- [x] 3.2 Accept `messageId` in the preload, `expectOptionalDeliverOptions` and `submitComposer`.
- [x] 3.3 Create `apps/desktop/electron/conversation/sent-messages.ts` and use it in `submitComposerToSession`. Mark each failure path of Decision 5.
- [x] 3.4 Use the message id for the queue entry, the driver input and the live row. Add `messageId?` to main's transcript message and set it in `app-store-timeline.ts`.

## 4. Protocol and phone (Decision 6)

- [x] 4.1 Write `crates/pi-remote-protocol/tests/message_ids.rs`. Add `MESSAGE_ID_SINCE_VERSION` and `TranscriptEntry.message_id`, and raise the maximum to 16. Generate the TypeScript and Swift types again. Update both ranges and the envelope part of the README.
- [x] 4.2 Update the tests that fix the maximum at 15: `versions.rs`, `decisions.rs` and `subthread_cards.rs` in `crates/pi-remote-protocol/tests`, and `screen.rs` in `crates/pi-remote-core/tests`.
- [x] 4.3 Change `composer_sends_steers_queues_and_stops` in `crates/pi-remote-core/tests/mirror.rs` to its new scenario. Add `Event::MessageId` and the waiting send to `crates/pi-remote-core`, and use the id in `start_send_upload`. Update other phone core tests only where a version 16 send now has a message id. Run `cargo test -p pi-remote-core`.
- [x] 4.4 Write the projection scenario in `phone-projection.spec.ts`, and send `message_id` from `phone-projection.ts`.
- [x] 4.5 Write the phone command scenario in `phone-commands.spec.ts`. Add the repeat check to `handlePhoneCommand`, its host methods in `main.ts`, and `messageId` to `submitPhoneMessage`.

## 5. End to end and wrap-up

- [x] 5.1 Write the scenario "Queued messages keep their ids into the transcript and over a restart" in `apps/desktop/tests/core/remote-api.spec.ts`.
- [x] 5.2 Run every scenario's `Verified by` command, `pnpm check`, `pnpm test:desktop-unit`, `cargo test --workspace` and `composer-responsive-actions.spec.ts`. Build the iOS app if the generated Swift changed.

## Review fix round 1

No scenario text and no `Verified by` command changes. Each fix below gets a regression test. Write the test first and see it fail.

- [ ] R1.1 Main keeps an id used once the driver took the message (finding 1, rule 1: demonstrated by `review.BO7lyJ/apps/desktop/tests/unit/post-accept-repro.spec.ts` in the scratch folder).
  - File: `apps/desktop/electron/conversation/app-store-composer.ts`, function `sendComposerSubmit`.
  - Add `let taken = false;` next to `sentAsPrompt` and `draftCleared`.
  - Set `taken = true;` on the line right after each of these awaits resolves: `await store.driver.replaceQueuedMessages(...)` inside `queueForRunningTurn`, `await sendMessageToSession(...)` in the direct send, and `await sendExtensionCommand(...)`.
  - In the outer `catch`, replace `attempt?.failed();` with `if (!taken) attempt?.failed();`. Leave the rest of the catch as it is.
  - Test: in `apps/desktop/tests/unit/message-ids.spec.ts`, add `test("an id stays used when a step after the driver took the message fails", ...)` on the existing `conversation()` fake. Case A: a running thread, `persistComposerAttachments` rejects when it gets `[]`; submit text with one attachment and id G; submit G again; the driver's last queue holds G exactly once. Case B: an idle thread, `refreshState` rejects once right after the driver's send; submit H; submit H again; the driver got one send with H. Both cases fail before the fix: the catch frees the id, so the repeat goes to the driver again. Use the scratch repro as the model.

- [ ] R1.2 A send that pi defers during `agent_settled` keeps its id (finding 2, rule 1: demonstrated by `driver-review.nVIOGo/test/deferred-repro.test.mts` in the scratch folder). Cause: while pi emits `agent_settled`, `session.prompt` pushes `() => this.prompt(text, options)` to `_deferredSettledActions` and returns. pi runs that action later inside the first prompt's async call, where the `AsyncLocalStorage` id is already used.
  - File: `packages/pi-sdk-driver/src/compat/pi-message-id.ts`.
  - Add `const MESSAGE_ID_OPTION = Symbol("pi-gui.messageId");`.
  - Add `export function promptWithMessageId(session: AgentSession, text: string, options: Parameters<AgentSession["prompt"]>[1], id: string | undefined): Promise<void>`. It calls `session.prompt(text, id ? { ...options, [MESSAGE_ID_OPTION]: id } : options)`, with a cast for the symbol key.
  - In `installMessageId`, also wrap `session.prompt` as an own property: `const sessionPrompt = session.prompt.bind(session); session.prompt = (text, options) => { const id = options?.[MESSAGE_ID_OPTION]; return id ? pending.run({ id }, () => sessionPrompt(text, options)) : sessionPrompt(text, options); }`. pi's deferred action calls `this.prompt(text, options)`, so it goes through this wrapper again with the same options and gets a fresh store with the id.
  - File: `packages/pi-sdk-driver/src/session-supervisor.ts`. Replace every `withMessageId(id, () => session.prompt(text, options))` with `promptWithMessageId(session, text, options, id)`: the direct prompt in `sendCheckedMessage` (near line 1864) and the literal prompt in `queueMessageWithPi`. Keep `withMessageId` for `steer` and `followUp`. Delete `withMessageId` if nothing uses it any more.
  - Test: in `packages/pi-sdk-driver/test/message-ids.test.mts`, add `pi.on("agent_settled", () => globalThis.__holdIdsSettle?.())` to `EXTENSION`, and add `test("a send that pi defers during agent_settled keeps its id", ...)`. Send direct message A. While the hook holds `agent_settled`, send direct message B with id B. Release the hook and wait for both replies. `getTranscript` has `messageId` B on B's user message, also in a new driver that opens the same file. It fails before the fix: B's message is saved with no id. Use the scratch repro as the model.

- [ ] R1.3 A waiting phone send keeps its result with its own thread (finding 4, rule 1: demonstrated by `review_waiting_send_result_stays_with_its_thread` in `review.BO7lyJ/crates/pi-remote-core/tests/mirror.rs` in the scratch folder).
  - File: `crates/pi-remote-core/src/app.rs`.
  - Give `send_command_as` a new first parameter after `id`: `open: String`. Remove its line `let open = self.mirror.open().unwrap_or(&thread).to_owned();`.
  - In `send_command`, pass the open thread, which it has already checked is set: `self.mirror.open().map(str::to_owned).unwrap_or_default()`.
  - In `on_message_id`, pass `thread.clone()` as `open`.
  - Test: in `crates/pi-remote-core/tests/mirror.rs`, add `fn a_waiting_send_keeps_its_result_with_its_thread()` and call it from `composer_sends_steers_queues_and_stops`, like `errors_belong_to_their_thread`. Copy the scratch test: open "t", set `defer_random`, send "to T", open "u", release, read the command for "t", answer it with `ok` false and "T is busy". U's composer has no error and is not pending. It fails before the fix: the error shows in U's composer. Do not reopen "t" to look for the error: `open_thread` clears every composer error.

- [ ] R1.4 The double-tap check tells the first send from the second (finding 5, rule 3: the scenario "The composer sends, steers, queues and stops" says a second send sends nothing, and the check passed with the gate removed).
  - File: `crates/pi-remote-core/tests/mirror.rs`, function `double_tap_sends_once`.
  - Make it take no arguments. It builds its own core with `online_with_thread()` (version 16, thread "t" idle) and opens "t".
  - Set `defer_random`, then send `Event::Send` "First" and `Event::Send` "Second".
  - Assert: the desktop got no frame, the composer is pending, and exactly one random request is held. Add `pub fn held_random_count(&self) -> usize` to `crates/pi-remote-core/tests/common/mod.rs` for this.
  - Release, then assert: exactly one frame, a `command` with action `send` and text "First".
  - Update its call in `sends_steers_queues_and_stops`. Remove the `Steer "x"` line before it, which was there only to leave a running state.
  - Check: remove `self.waiting_send.is_some() ||` from `allowed()` in `app.rs`, see the test fail, then put it back.

Refuted:

- Finding 3 (`app.rs` `abort_waiting_send`, text and attachments lost after navigating away): no blocking rule applies. The closest is rule 1. The repro expects behaviour the phone has never had and that an existing scenario contradicts. Opening another thread clears the composer attachments (`open_thread` calls `uploads.clear_drafts()`; remote-client-core scenario "Attachments are added, shown, removed and refused": "WHEN the shell opens thread U THEN the composer view lists no attachment"). It also drops the drafts of other threads (`drafts.keep_only`). `abort_upload` follows the same rule: attachments come back only when their thread is open. So the repro's expected attachment can never be there after reopening "t". The text follows the same rule. design.md Decision 6 said "keeps the text and attachments" without that limit. I corrected its wording to match the code. No code change.
