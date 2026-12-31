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
- [x] 4.2 The desktop's phone view sends a due update before the answer, as design Decision 5 says.
- [x] 4.3 `ThreadScreen.swift` and `WaitingRow.swift`: draw failed and waiting rows in one style. `QueuedMessages.swift` stays as it is.
- [x] 4.4 Remove the dead slide transition in `MessageView.swift`.
- [x] 4.5 `fake_desktop.rs`: hold, refuse once and refuse always, by the text of the message.

## 5. Tests that assert the old behaviour

- [x] 5.1 Remove, because a new check replaces them: `runtime-process.spec.ts` "a send cut off before pi took it gives the text back and shows the error"; `client_core.rs` in `pi-client-wasm` `a_failed_send_is_kept_when_its_text_cannot_go_back`; `client_drafts.rs` in `pi-remote-core` `a_failed_messages_text_comes_back_and_newer_text_is_never_replaced`.
- [x] 5.2 Change to a failed row: in `composer-responsive-actions.spec.ts` "an older failed send and a newer rejected send" (now two failed rows; keep the title, because `desktop-test-model` names it) and "a send that fails after the thread showed running still shows its error"; in `composer-draft-sync.spec.ts` "a failed send keeps its text when its earlier draft save is still on the way"; in `composer-submit-recovery.spec.ts` "a failed queue write on a running thread hands the reply back and removes its row"; in `runtime-process.spec.ts` "a refused follow-up and the moved queue both stay in the composer after Restart pi"; `failed_messages_are_kept_per_thread_with_their_reason` (no limit).
- [x] 5.3 Change the lines about the composer in the phone core tests `waiting.rs`, `uploads.rs`, `client_drafts.rs` and `attachment_memory.rs`, as the changed scenarios say.

## 6. Checks

- [x] 6.1 Run `node scripts/check-client-core-owner.mjs --area ratchet`. No count may go up.
- [x] 6.2 Run these core lane specs once, because CI does not run them: `sent-messages`, `runtime-process`, `remote-api`, `queued-messages`, `composer-draft-sync`, `composer-error-owner`, `composer-responsive-actions` and `inline-images`. `queued-messages` and the `remote-api` test "a queued message with an image leaves the queue when it is delivered" must pass unchanged.
- [x] 6.3 Run `pnpm check`, `pnpm check:rust`, `pnpm check:ios`, the driver tests, and every command below.
- [x] 6.4 Look at both surfaces with a held and a failed message, in light and dark. Put the pictures in the pull request.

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

#### The desktop saves a message until pi has it

- Pi gets a message only after it is saved: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-submit-recovery.spec.ts -g "is saved before pi gets it" && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/unsent-messages.spec.ts -g "a send waits for the first save|a save just after a send"`
- A message and its image survive a killed app, and the image goes with the message: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sent-messages.spec.ts -g "a message and its image survive a killed app"`

#### A saved image belongs to the composer or to one message

- A start after a kill puts each image where it belongs: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/unsent-messages.spec.ts -g "after a start|a kill before|a kill cut off"`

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

- A starting queued message leaves the queue only when it was saved or handled: `grep -qF "a starting queued message leaves the queue only when it was saved or handled" packages/pi-sdk-driver/test/message-ids.test.mts && pnpm --filter "@pi-gui/pi-sdk-driver..." run build && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE node --test packages/pi-sdk-driver/test/message-ids.test.mts`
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

## Review fix round 1

All seven findings and the note are accepted. Read `design.md` Decision 2 ("What saved means", and the table under it) and Decision 3 first. Each behaviour below was seen to fail on `9ba69d582`, by a trial test or the reviewer's probe, and to work with the trial fix, unless the line says otherwise.

### The driver (findings 1, 2 and 3)

- [x] R1 Finding 1, `session-supervisor.ts`: report a message as taken only when pi saved it, as Decision 2 says. When pi's prompt returns and nothing was saved, reject the send with "pi could not save the message." A queued message that was not saved goes back to the front of the queue, at the end of the run or when pi starts the next user message, and does not start on its own.
- [x] R2 Finding 2, `session-supervisor.ts`: when an extension handled a queued message, take it out and publish the queue. Do this in both places: after the queued start returns, and when `forgetDeliveredQueuedMessages` shortened the list and nothing starts. Test for R1 and R2: a new test in `message-ids.test.mts`, "a starting queued message leaves the queue only when it was saved or handled". It makes the append of the real session manager throw, for a direct send and for a queued one, and has an `input` hook that handles a queued message.
- [x] R3 Finding 3: add `savedMessageIds(sessionFile)` to `pi-message-id.ts`. It reads the user message ids without pi, and skips a line that the crash cut off. In `app-store.ts`, `onProcessLost` hands back only queued messages whose id is not in the file. If the read fails, log it and hand back all. When a paused thread resumes, the driver skips queued messages that the session has. Test: the new step in `runtime-process.spec.ts` "a message pi accepted but did not save becomes a failed message". Kill the process with `setImmediate` in the `message_end` hook: with a longer wait the bug does not show. The fake session managers in `archived-send-guard.test.mts` and `archive-session-if-idle.test.mts` need `getEntries`.

### The saved messages (findings 4 and 5, and the note)

- [x] R4 Finding 4 and the note: replace `failed-message-store.ts` with `unsentMessagesBySession` in the saved UI state, as Decision 3 says. Remove the file, its folder and its line in `scripts/state-owner-boundary.test.mjs`. Put the list helpers in a file of their own, `conversation/unsent-messages.ts`: `session-state-map.ts` loads the whole driver, which breaks the unit tests that import `app-store-composer.ts`. Tests: the new core test "a message and its image survive a killed app" in `sent-messages.spec.ts`; and in `composer-submit-recovery.spec.ts`, a refused message whose save fails is still a failed message with its image, and no attachment write in that time leaves the image out (this unit test was not tried; the same case was tried in the app).
- [x] R5 The note, `atomic-file-write.ts` and `attachment-store.ts`: a write that drops an image also removes the backup. Main saves `ui-state.json` first, then the attachment file, and the quit waits for both. Test in `persisted-data.spec.ts`: "a write that drops an image leaves it in no file".
- [x] R6 Finding 5: `AttachmentStore.remove` goes through the write queue of its file, and `listKeys` also gives keys whose first write still runs. A failure that comes after the thread was removed is not kept. Tests: "a removal while the first save runs leaves no file" in `persisted-data.spec.ts`, and one in `composer-submit-recovery.spec.ts` for a failure after the removal (this one was not tried).

### Retry and Edit (findings 6 and 7)

- [x] R7 Finding 6: the action key of Edit has the message id. `editFailedMessage` also takes the composer's text, so that main changes the draft, the attachments and the message together. Test: the new step in `sent-messages.spec.ts` "a failed message survives a restart and is retried or edited", with two Edits while main's handler is held.
- [x] R8 Finding 7: `take_for_retry` and `take_for_edit` in `outgoing.rs` take the thread, and find only a message of that thread. Both surfaces use them. Remove the later thread check in `client.rs`: it runs after the message was taken, so the message is lost. Test in `crates/pi-remote-core/tests/waiting.rs`: "a_late_tap_on_a_failed_message_leaves_the_open_thread_alone", with Retry and with Edit.

### Checks of the round

- [x] R9 Run the driver tests, the desktop unit tests, `pnpm check`, `pnpm check:rust`, and these core specs: `sent-messages`, `runtime-process`, `queued-messages`, `composer-draft-sync`, `composer-image-limits` and `remote-api`. The fake hosts in `composer-submit-recovery.spec.ts` and `message-ids.spec.ts` need `unsentMessagesBySession`, `persistUiState` and `unsentMessageTaken`.
- [x] R10 Run the scenario checks of `sent-messages` and `message-ids` again. Then commit everything under `openspec/` with the fixes.

## Review fix round 2

All five findings (A to E) are accepted. Each was seen to fail on `754e06145` with the reviewer's probe, and to work in a trial. Read `design.md` Decision 2 and Decision 3 first, with the table of cut points. Each test below was seen to fail with its fix taken out.

- [x] F1 Finding A, `session-supervisor.ts`: replace `onUserMessageWritten` with `promptSave`, which has the message id, the callback and the result. `noteUserMessageSaved` sets the result once, and only for a message with that id. The send fails when its own result is not "saved". Test: in `message-ids.test.mts`, "a starting queued message leaves the queue only when it was saved or handled". The test's extension sends a follow-up when the unsaved direct message ends, and pi saves that one.
- [x] F2 Finding B, `app-store.ts` and `app-store-composer.ts`: add `saveUnsentBeforeSend(key, withImages)` to the store. It waits for `uiStatePersistence.flushNow({ uiStateOnly: true })` and, with attachments, for the image file. It logs a failure, stops waiting after 2 seconds, and never rejects. A direct send, a queued send and a Retry wait for it before the driver gets the message. In the queued branch, take the draft and wait before the queue is read. After queueing, save the composer's current attachments, not an empty list: the user can paste during the wait. Tests: in `composer-submit-recovery.spec.ts`, "a sent message is saved before pi gets it", the same for "a queued message" and "a Retry"; in the new `unsent-messages.spec.ts`, "a send waits for the first save, and a disk that fails or hangs does not stop it".
- [x] F3 Finding C, `contracts/composer-attachments.ts`: `quarantineComposerAttachments` checks each image alone, without the total. The total stays where images are added to a composer. Test: `unsent-messages.spec.ts`, "failed messages keep their images after a start, however large they are together".
- [x] F4 Finding D, `unsent-messages.ts`, `app-store.ts` and `app-store-persistence.ts`: `markTaken` keeps the entry with `taken: true`, an empty text and its attachments. `findUnsent` skips it, and `attachmentsToSave` leaves its images out. Save `ui-state.json`, then the image file, then drop the entry. At a start, a message that is taken or in the session file ends in the same way, and the image file is written even when it no longer has the image: its backup can have it. `toSavedUnsent` leaves out an attachment of a taken entry that is in the composer. Tests: `unsent-messages.spec.ts`, "a kill before the images are dropped ..." and "a kill before the old copy is dropped ...".
- [x] F5 The same cause as C, a Retry without its image: at a start, a message with an attachment that is not in the image file gets `lost: true` and "The attachments are gone." at the end of its reason. It goes through `FailedComposerMessage` and `hostMessages` to `HostFailed` in `crates/pi-client-wasm/src/lib.rs`, which sets `retryable`. Test: `unsent-messages.spec.ts`, "a message whose image was not saved says so after a start and offers no Retry".
- [x] F6 Finding E, `app-store.ts`: `handBackQueue` first takes the queue and the held thread messages out of the state, without waiting, and then reads the session file. The late part changes only the draft and the composer's attachments. The quit waits for it, with the saves after a taken message (`savesBeforeQuit`). Test: `unsent-messages.spec.ts`, "a lost process gives its queue back once and leaves the next queue alone".
- [x] F7 Found in the trial, also in `754e06145`. `attachment-store.ts`: add `removeUnfinishedWrites()`, which removes the `.tmp` files in the attachment folder. `restoreUnsentMessages` calls it first. `uiStatePayload` in `app-store.ts`: read `composerDraft` from `composerDraftsBySession` for the selected thread, not from `this.state`. Without these two, "a message and its image survive a killed app" in `sent-messages.spec.ts` fails now and then. Tests: `unsent-messages.spec.ts`, "a start removes the image of a write that a kill cut off" and "a save just after a send took the draft has its text in no draft".
- [x] F8 The tests in `unsent-messages.spec.ts` use the real store methods and real files. They load the store with jiti, as `quit-waits-for-saves.spec.ts` does, with a small stand-in for Electron's `nativeImage`. The fakes in `message-ids.spec.ts` and `composer-submit-recovery.spec.ts` need `saveUnsentBeforeSend`, and `quit-waits-for-saves.spec.ts` needs `savesBeforeQuit` and an attachment on its message.
- [x] F9 Run the driver tests, the desktop unit tests, `pnpm check`, `pnpm check:rust`, and these core specs: `sent-messages`, `runtime-process`, `queued-messages`, `composer-draft-sync`, `composer-image-limits` and `remote-api`. Run "a message and its image survive a killed app" with `--repeat-each=12`. Run the scenario checks of `sent-messages` and `message-ids`. Commit everything under `openspec/` with the fixes.

## Review fix round 3

Both findings (A and B) are accepted. Each was seen to fail on `1670ce22c` with the reviewer's probe and with the tests below, and to work in a trial. No requirement, scenario or decision changes.

- [x] G1 Finding A, `app-store-composer.ts`, `queueForRunningTurn`: when `draftCleared` is already true, do not take the draft and the attachments again. The send took them, so what is in the composer now is the next draft. This check has two places: the block for a new message (`!keepsComposer && !editingState`), and the block for an edited queued message (`editingState`). The edit state is still cleared in both cases. There is no second save: the message is in the unsent messages since the send, and its first save has ended or reached its limit. A queue write that fails after this leaves the message as failed, with its attachments, and leaves the next draft and its attachments alone. After queueing, main saves the attachments that are in the composer then. Tests in `composer-submit-recovery.spec.ts`: "a busy refusal leaves the next draft alone when the queue takes the message", the same "when the queue fails", and "a busy refusal of a queued message's edit leaves the next draft alone". In the first two, the fake save types the next draft only on its first call: a second save that types it again would hide the fault.
- [x] G2 Finding B, `app-store.ts`, `handBackQueue`: after the read of the session file, return when `sessionFromState` no longer finds the thread, as the late failure of a send does. Do not add the `listed` part of that check: a thread with a queue is already in the state, and a send can come before that. The check covers a removed project, and a single thread that left the list because its session file is gone. An archived thread stays in the state and still gets its messages back. Tests in `unsent-messages.spec.ts`: "a lost process leaves nothing of a project removed while its session file is read", and the same for "a thread". The store in this file needs a `state` with the thread in it.
- [x] G3 Run the desktop unit tests, `pnpm check`, and the core specs `sent-messages`, `queued-messages` and `runtime-process`. Run the scenario checks of `sent-messages`. Commit everything under `openspec/` with the fixes.
