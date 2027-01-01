## 0. Start

- [x] 0.1 Read `design.md` first and use its names. Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once, then `pnpm --filter @pi-gui/desktop run build:deps`. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Order in main (Decisions 1 to 4)

- [x] 1.1 Write `apps/desktop/tests/unit/send-order.spec.ts` with the three tests that "Scenario checks" names. The `conversation()` fake of `tests/unit/message-ids.spec.ts` has held sends, a queue, an open edit and a phone host: move it to a helper that both files use. Hold the first send before it reaches the driver. See the tests fail. The fake driver reports the start of a shell command only when the test says so.
- [x] 1.2 In `app-store-composer.ts`, add the chain per thread and use it in `submitComposer` (the window's entry) and `submitPhoneMessage`. Keep the choice between `run` and `immediate` of `register-desktop-ipc.ts` inside the chain. Release the chain at `onOutcome`, and at `onRuns` for a shell or extension command.
- [x] 1.3 Implement Decision 3 (take a waiting message out of the composer) and Decision 4 (own files, draft compare, edit read at the start).
- [x] 1.4 Write "the driver reports the start of a shell command that does not end" in `packages/pi-sdk-driver/test/message-ids.test.mts`. The command waits for a file that the test writes at the end. Check that the report comes once, before the end, and that the thread shows as running at the report. See it fail. Then add the line to `sendShellCommand` (Decision 2), after the archived check and before `emitUserBash`. Extend the comment of `onAccepted` in `packages/session-driver/src/types.ts`: for a shell command it is called once the command runs.
- [x] 1.5 In `sendComposerSubmit`, give a shell command its own `onAccepted`, which calls `onRuns` and notes the start, and never `markTaken`. Put no files back when a started shell command fails. Change the comment "A shell command reports no accept" as Decision 2 says, and keep `taken || shell`.
- [ ] 1.6 Run `message-ids`, `composer-submit-recovery`, `overtaken-edit`, `phone-commands`, `unsent-messages`, `card-answer-race` and `thread-start` in `tests/unit`. They passed with the prototype without a change. Also run `pnpm --filter @pi-gui/pi-sdk-driver test` and `tests/core/composer-shell-commands.spec.ts`.

## 2. Shared core (Decision 5)

- [x] 2.1 Write `a_late_draft_of_any_pending_send_does_not_come_back` in `crates/pi-client-core/tests/draft_submit.rs`. See it fail. Change `clear_for_submit`, add `pending_texts`, and pass it in `pi-client-wasm/src/client.rs`.

## 3. Window (Decision 5)

- [x] 3.1 In `tests/core/composer-responsive-actions.spec.ts`, replace "a held send shows progress and a second send runs nothing" with "the next message goes out behind a held one", as its scenario says. The fake driver must call `onAccepted` when it is released, like the real one. Start another thread with `createNamedThread`. Measure the 150 ms in the page, from the key press to the row. See it fail.
- [x] 3.2 Add `beside` to `action-tracker.ts` and `use-desktop-actions.ts`. Remove the stop on a pending send in `submitComposerDraft`, in the Enter handler and on the Send button. Pass `attachmentIds`. Use `beside` in `use-slash-menu.tsx`. Keep the rest of `tests/unit/action-tracker.spec.ts` as it is.

## 4. Phone (Decision 6)

- [ ] 4.1 In `crates/pi-remote-core/tests/uploads.rs`, write `messages_sent_during_an_upload_go_out_after_it_with_their_own_files`. See it fail. Implement Decision 6 in `app.rs`, `uploads.rs` and `waiting.rs`.
- [ ] 4.2 Change only the tests whose rule changes: `attachments_upload_in_order_with_progress_and_then_the_message_is_sent` (can send during an upload, and a version 3 part), `a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back` (all on version 3), `no_copy_of_an_attachment_stays_after_its_message_ended` (the failed message holds the bytes), and the label "Sending" behind a message on its way in `messages_sent_while_reconnecting_go_out_in_order_once_each` and `an_unanswered_message_goes_out_again_with_its_id`.
- [ ] 4.3 Write `testTheNextMessageIsSentWhileOneIsPending` in `apps/ios/PiUITests/FakeDesktopTests.swift`. Teach `crates/pi-remote-node/examples/fake_desktop.rs` to answer "hold for the next" only when the next message arrives: a fixed hold of 3 seconds ends too early on a busy Mac. See it fail, then change `ComposerBar.swift`.

## 5. Finish

- [ ] 5.1 Run `pnpm check`, `pnpm check:rust`, `pnpm check:ios` and `node scripts/check-client-core-owner.mjs --area ratchet`. No count may go up.
- [ ] 5.2 Run every command under "Scenario checks" and the baseline checks in `docs/ci-baseline.md`. Review the diff for unused code. Commit and push.
- [ ] 5.3 Put screenshots of two "Sending" messages in the pull request: window and phone, light and dark.

## Scenario checks

### composer-send

#### A pending send does not block the next one

- The next message goes out behind a held one in the real window: `env PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "the next message goes out behind a held one"`
  (about 5 min)

#### Messages of a thread reach pi in the order main got them

- Messages wait their turn and keep their own files: `pnpm build:shared && node --test --test-reporter=tap --test-name-pattern "the driver reports the start of a shell command that does not end" packages/pi-sdk-driver/test/message-ids.test.mts | grep -E "^ok [0-9]+ - the driver reports the start of a shell command that does not end$" && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/send-order.spec.ts --grep "messages wait their turn and keep their own files"`
  (about 30 s)
- A failed or ended first message does not lose the next one: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/send-order.spec.ts --grep "a failed first message does not lose the next one"`
  (about 6 s)
- A held send changes neither a later edit nor later text: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/send-order.spec.ts --grep "a held send changes neither a later edit nor later text"`
  (about 6 s)

### shared-client-core

#### The late draft guard covers every pending send of the thread

- A late draft update of the first send does not come back after the second send: `node scripts/check-cargo-test.mjs pi-client-core draft_submit a_late_draft_of_any_pending_send_does_not_come_back`
  (about 10 s)

### remote-client-core

#### Sending with attachments uploads them one by one, paced under the relay's limit, and then sends the message

- Attachments upload in order with progress and then the message is sent: `node scripts/check-cargo-test.mjs pi-remote-core uploads attachments_upload_in_order_with_progress_and_then_the_message_is_sent`
  (about 10 s)
- A 25 MB upload stays under the relay's rate limit, also when acknowledgements stall: `node scripts/check-cargo-test.mjs pi-remote-core uploads a_25_mb_upload_stays_under_the_relay_rate_limit_also_when_acknowledgements_stall`
  (about 70 s)

#### A failed upload sends no message and says why

- A refused or interrupted upload sends nothing and gives the attachments back: `node scripts/check-cargo-test.mjs pi-remote-core uploads a_refused_or_interrupted_upload_sends_nothing_and_gives_the_attachments_back`
  (about 10 s)
- No copy of an attachment stays after its message ended: `node scripts/check-cargo-test.mjs pi-remote-core attachment_memory no_copy_of_an_attachment_stays_after_its_message_ended`
  (about 10 s)

#### A message sent without a connection waits and is sent once, in order

- Messages sent while reconnecting go out in order, once each: `node scripts/check-cargo-test.mjs pi-remote-core waiting messages_sent_while_reconnecting_go_out_in_order_once_each`
  (about 10 s)

#### The next message can be sent during an upload

- Messages sent during an upload go out after it, each with its own files: `node scripts/check-cargo-test.mjs pi-remote-core uploads messages_sent_during_an_upload_go_out_after_it_with_their_own_files`
  (about 10 s)

### ios-app

#### The send button works while an earlier message is pending

- The next message is sent while the first one waits for its answer: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheNextMessageIsSentWhileOneIsPending`
  (about 9 min, expensive: simulator)
