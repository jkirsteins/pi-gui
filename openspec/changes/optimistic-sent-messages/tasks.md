# Tasks

## 0. Start

- [x] 0.1 Merge `origin/jk` (never rebase).
- [x] 0.2 Before any code: run `openspec archive true-send-result -y`. Commit the result alone, with only files under `openspec/`. Its code is merged (PR #288) and this change removes three requirements that it adds. If `jk` has archived it already, skip this task.
- [x] 0.3 Read `design.md`. Open a draft pull request with `--base jk` at the first push. Commit after every group. Merge only with both surfaces done.

## 1. The driver

- [x] 1.1 `session-supervisor.ts`: report the accept after the user `message_end`, and keep a starting queued message in the queue until then, as design Decision 2 says. Add one test to `packages/pi-sdk-driver/test` for the order: written, then accepted; in the queue until written. When a queued start fails, the message is in the queue once. All existing driver tests must pass unchanged.

## 2. The shared core

- [x] 2.1 `crates/pi-client-core/src/outgoing.rs`: the sending and failed rows after the transcript, hidden by the ids in the host's transcript and queue, attachments of failed messages, retry with the same id, edit above the typed text, no `MAX_FAILED`, as design Decision 1 says. Remove `SendFailure::RestoreText` for messages; commands keep it.
- [x] 2.2 `testing/suite.rs` and its `Surface` trait: rows, Retry and Edit; the two new cases. `suite_failed_send_ends_pending_with_the_surface_outcome` keeps its name and now expects a failed row on both surfaces.

## 3. The window

- [x] 3.1 `crates/pi-client-wasm/src/client.rs`: give the rows, take the ids in the host's transcript and queue, and `failedMessages`, and offer Retry and Edit.
- [x] 3.2 Main: keep, save and restore failed messages with their images; `submitComposer` with `retry`; `editFailedMessage`; no draft and no thread error for a failed message, as design Decision 3 says. Removing a thread removes them.
- [x] 3.3 `conversation-timeline.tsx` and `timeline-item.tsx`: draw the rows, keyed by message id. `queued-composer-messages.tsx` stays as it is.
- [x] 3.4 A sent message and a failed one scroll into view when the user follows the end, as an own message does today.

## 4. The phone

- [x] 4.1 `pi-remote-core`: `failed` in the thread view, sending rows on an open connection, Retry and Edit events, failed messages in the store of the waiting messages, and "Too long to send." as a failed message, as design Decision 4 says. Remove `put_back_failed`.
- [ ] 4.2 The desktop's phone view sends a due update before the answer, as design Decision 5 says.
- [ ] 4.3 `ThreadScreen.swift` and `WaitingRow.swift`: draw failed and waiting rows in one style. `QueuedMessages.swift` stays as it is.
- [ ] 4.4 Remove the dead slide transition in `MessageView.swift`.
- [ ] 4.5 `fake_desktop.rs`: hold, refuse once and refuse always, by the text of the message.

## 5. Tests that assert the old behaviour

- [x] 5.1 Remove, because a new check replaces them: `runtime-process.spec.ts` "a send cut off before pi took it gives the text back and shows the error"; `client_core.rs` in `pi-client-wasm` `a_failed_send_is_kept_when_its_text_cannot_go_back`; `client_drafts.rs` in `pi-remote-core` `a_failed_messages_text_comes_back_and_newer_text_is_never_replaced`.
- [x] 5.2 Change to a failed row: in `composer-responsive-actions.spec.ts` "an older failed send and a newer rejected send" (now two failed rows; keep the title, because `desktop-test-model` names it) and "a send that fails after the thread showed running still shows its error"; in `composer-draft-sync.spec.ts` "a failed send keeps its text when its earlier draft save is still on the way"; in `composer-submit-recovery.spec.ts` "a failed queue write on a running thread hands the reply back and removes its row"; in `runtime-process.spec.ts` "a refused follow-up and the moved queue both stay in the composer after Restart pi"; `failed_messages_are_kept_per_thread_with_their_reason` (no limit).
- [x] 5.3 Change the lines about the composer in the phone core tests `waiting.rs`, `uploads.rs`, `client_drafts.rs` and `attachment_memory.rs`, as the changed scenarios say.

## 6. Checks

- [ ] 6.1 Run `node scripts/check-client-core-owner.mjs --area ratchet`. No count may go up.
- [ ] 6.2 Run these core lane specs once, because CI does not run them: `sent-messages`, `runtime-process`, `remote-api`, `queued-messages`, `composer-draft-sync`, `composer-error-owner`, `composer-responsive-actions` and `inline-images`. `queued-messages` and the `remote-api` test "a queued message with an image leaves the queue when it is delivered" must pass unchanged.
- [ ] 6.3 Run `pnpm check`, `pnpm check:rust`, `pnpm check:ios`, the driver tests, and every command below.
- [ ] 6.4 Look at both surfaces with a held and a failed message, in light and dark. Put the pictures in the pull request.

## Scenario checks

### sent-messages

#### A sent message shows in the transcript at once

- The window shows a held message at once and the confirmed one takes its place: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sent-messages.spec.ts -g "a held message shows at once and the confirmed one takes its place"`
- Both surfaces show a message once in every order of updates: `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_a_sent_message_shows_once_in_every_order_of_updates && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_a_sent_message_shows_once_in_every_order_of_updates`
- The phone gets the message before its answer: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "the phone gets a message before its answer"`

#### A message that fails to send stays in the transcript

- A failed message survives a restart of the desktop app and is retried or edited: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sent-messages.spec.ts -g "a failed message survives a restart and is retried or edited"`
- A message is failed when pi's process ends before it saved it: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a message pi accepted but did not save becomes a failed message"`
- The core gives failed messages the same rules on both surfaces: `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_retry_and_edit_of_a_failed_message && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_retry_and_edit_of_a_failed_message`
- Failed messages survive a restart of the phone app and end with the pairing: `node scripts/check-cargo-test.mjs pi-remote-core waiting failed_messages_survive_a_restart_and_end_with_the_pairing`

#### The phone app draws sent and failed messages

- Sending and failed messages on the simulator: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testSentAndFailedMessagesShowInTheTranscript`

### composer-send

#### A failed send keeps its text and its error

- A slow send that fails: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-draft-sync.spec.ts -g "a slow send that fails keeps its text and its error"`

### message-ids

#### A message id is sent once

- A repeated id is sent once, and a failed send frees its id: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/message-ids.spec.ts -g "a repeated id is sent once, and a failed send frees its id"`
- A repeated phone message gets the accepted answer, and an older phone still sends: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a repeated phone message gets the accepted answer, and an older phone still sends"`

#### A delivered message is not shown as queued

- A queued message with an image leaves the queue when it is delivered: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a queued message with an image leaves the queue when it is delivered"`

### shared-client-core

#### A failed send's text goes back only to its own thread's composer

- A send that settles after a thread switch leaves the shown composer alone: `node scripts/check-cargo-test.mjs pi-client-wasm client_core a_send_that_settles_after_a_thread_switch_leaves_the_shown_composer_alone`

### remote-client-core

#### A failed upload sends no message and says why

- A refused or interrupted upload sends nothing and gives the attachments back: `node scripts/check-cargo-test.mjs pi-remote-core uploads a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back`
- No copy of an attachment stays after its message ended: `node scripts/check-cargo-test.mjs pi-remote-core attachment_memory no_copy_of_an_attachment_stays_after_its_message_ended`

#### An unanswered message goes out again with its id

- An unanswered message goes out again with its id: `node scripts/check-cargo-test.mjs pi-remote-core waiting an_unanswered_message_goes_out_again_with_its_id`

#### A waiting message never answers a card

- A waiting message is kept with its reason when the thread cannot take it: `node scripts/check-cargo-test.mjs pi-remote-core waiting a_waiting_message_is_kept_with_its_reason_when_the_thread_cannot_take_it`

#### A message with attachments waits in memory

- A message with attachments waits and uploads again after a loss: `node scripts/check-cargo-test.mjs pi-remote-core uploads a_message_with_attachments_waits_and_uploads_again_after_a_loss`
