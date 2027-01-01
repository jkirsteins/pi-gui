# Tasks

## 0. Start

- [ ] 0.1 Read `design.md`. Open a draft pull request with `--base jk` at the first push. Commit after every group. Merge only with both surfaces done.
- [ ] 0.2 Take in `origin/jk` only when the merge queue asks, with a merge and never a rebase. Then follow "Where the merge of TASK-473.6 needs care" in `design.md`.

## 1. The driver and main

- [x] 1.1 `packages/pi-sdk-driver/src/session-supervisor.ts`: add `record.unannounced` and its place in the queue of every snapshot, as Decision 2 says.
- [x] 1.2 Main: `startedQueuedMessages` in the state, without shell commands and thread messages. `unit/overtaken-edit` checks that a started shell command gets no user row: it stays as it is. The window's queue holds steers too. Remove `showSteer` and the early append in `steerQueuedComposerMessage`, with their undo.
- [x] 1.3 Main: one function that joins a returned text and its attachments with the draft of now. Use it after every failed edit and command. An edit keeps its earlier draft until the queue took or refused it, and a refused edit ends after the put-back, as Decision 4 says.
- [x] 1.4 Main: card answers as Decision 7 says: `onOutcome`, the refused text, one result per answer id, and a failed message for a window answer on a closed card. Keep the `replied` mark on every path.
- [x] 1.5 `phone-view.ts`: send the due update before the result of `answer`, `dismiss`, `steer_queued`, `remove_queued` and `edit_queued`.

## 2. The protocol

- [x] 2.1 Version 20 with `ANSWER_ID_SINCE_VERSION`, the optional `steering` of `QueuedMessage`, the README and the generated types. `projectQueue` fills `steering`.

## 3. The shared core

- [x] 3.1 `outgoing.rs`: all rows after the transcript, as Decision 1 says.
- [x] 3.2 `queue_changes.rs`, and the draft from before an edit in `drafts.rs`, as Decision 3 says.
- [x] 3.3 `card_answers.rs`, as Decision 6 says.
- [x] 3.4 `testing/suite.rs`, the `Surface` trait and `testing/host.rs`: request kinds for queue changes and card answers, and the new cases.

## 4. The window

- [x] 4.1 `crates/pi-client-wasm`: give the rows, the cards to show, and the begin and end of queue changes, card answers and attachment changes.
- [x] 4.2 `use-session-composer.tsx`: call them. Remove the early return while a card answer is pending. The calls to main stay in the `run` of an action.
- [x] 4.3 `timeline-item.tsx` and `use-timeline-rows.ts`: the queued row with its mark, actions and error. Keep the test id `queued-composer-message`.
- [x] 4.4 `queued-composer-messages.tsx`: only the edit bar stays. Remove the list and its styles.

## 5. The phone

- [x] 5.1 `pi-remote-core`: card answers and queue changes through the core, `command_pending` and `shown_card`, and waiting answers, as Decisions 3 and 8 say.
- [ ] 5.2 `ThreadScreen.swift`, `WaitingRow.swift` and `QueuedMessages.swift`, as Decision 9 says.
- [ ] 5.3 `fake_desktop.rs`: hold the answer to a queue action or a card answer until the phone's next command, and show two cards. TASK-473.6 found that a fixed delay ends before the simulator has looked.

## 6. Tests that assert the old behaviour

- [x] 6.1 The separate list is gone. Change the lines that look for `queued-composer-messages` or its `__` classes: `core/runtime-process`, `core/queued-messages`, `core/same-project-thread-messages` and `live/queued-messages`. Tests that look for a `queued-composer-message` row or for `queued-composer-editing` stay.
- [ ] 6.2 A steer now shows as a "Steering" row until pi takes it: `core/queued-messages` "delineates queued follow-ups and submitted steers in the timeline", `core/remote-api` "phone commands drive a thread and invalid ones change nothing" (the window's queue now has "phone steer" too), and the lines on the early transcript row in `unit/composer-submit-recovery`.
- [ ] 6.3 The pending label on a queued row, a removed attachment and an answered card is gone: the four tests of `composer-responsive-actions` and `remaining-responsive-actions` in the checks below.
- [ ] 6.4 Phone core: the tests in `cards`, `queue`, `mirror` and `waiting` named below, and the number 19 in `versions` and `message_ids` of `pi-remote-protocol`.

## 7. Checks

- [ ] 7.1 Run `node scripts/check-client-core-owner.mjs --area ratchet`. No count may go up.
- [ ] 7.2 Run these core lane specs once, because CI does not run them: `queued-messages`, `sent-messages`, `question-cards`, `question-card-reply`, `remote-api`, `runtime-process`, `composer-draft-sync`, `composer-responsive-actions`, `remaining-responsive-actions`, `composer-attachments-while-running`, `same-project-thread-messages`, `thread-pause` and `disk-space`.
- [ ] 7.3 Run `pnpm check`, `pnpm check:rust`, `pnpm check:ios`, the driver tests, and every command below.
- [ ] 7.4 Look at both surfaces with a queued, a steering and a failed queue row and a pending card answer, in light and dark. Put the pictures in the pull request.

## Scenario checks

### sent-messages

#### A sent message shows in the transcript at once

- The window shows a held message at once and the confirmed one takes its place: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sent-messages.spec.ts -g "a held message shows at once and the confirmed one takes its place"`
  (about 1 min)
- Both surfaces show a message once in every order of updates: `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_a_sent_message_shows_once_in_every_order_of_updates && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_a_sent_message_shows_once_in_every_order_of_updates`
  (about 30 s)
- The phone gets the message before its answer: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "the phone gets a message before its answer"`
  (about 1 min)

#### A queued message stays in the transcript until pi takes it

- A queued message moves through the transcript in the window: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/queued-messages.spec.ts -g "a queued message stays in the transcript until pi takes it"`
  (about 1 min)

#### A change to a queued message shows at once

- Both surfaces show a queue change at once and take it back when it fails: `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_a_queue_change_shows_at_once_and_comes_back_when_it_fails && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_a_queue_change_shows_at_once_and_comes_back_when_it_fails`
  (about 30 s)
- Text typed right after Edit stays: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/queued-messages.spec.ts -g "text typed right after Edit stays"`
  (about 1 min)

### user-questions

#### A sent card answer shows as pending and never blocks the next card

- Both surfaces close an answered card at once and go on with the next one: `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_a_card_answer_closes_the_card_and_never_blocks_the_next_one && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_a_card_answer_closes_the_card_and_never_blocks_the_next_one`
  (about 30 s)

#### A failed card answer loses nothing

- A failed card answer brings back the card or keeps the text: `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_a_failed_card_answer_brings_back_the_card_or_keeps_the_text && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_a_failed_card_answer_brings_back_the_card_or_keeps_the_text`
  (about 30 s)

### composer-send

#### A message sent while pi is busy is queued

- Reply while the app shows the thread idle: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-reply.spec.ts -g "a reply answers the question when the app shows the thread idle"`
  (about 1 min)

#### A failed edit or command loses no input

- A failed edit or command loses no text and no image: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/composer-submit-recovery.spec.ts -g "a failed edit or command loses no text and no image"`
  (about 15 s)

### action-feedback

#### Attachment actions give feedback in the composer

- Picking and removing attachments show progress and errors in the composer: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "picking and removing attachments show progress and errors in the composer"`
  (about 1 min)

#### Dropped attachments give feedback in the composer

- Dropped attachments show progress, both drops run, and a failure shows under the composer: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "dropped attachments show progress, both drops run, and a failure shows under the composer"`
  (about 1 min)

#### Queued message actions give feedback on their row

- Failed queued actions show progress and the error on their row: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "failed queued actions show progress and the error on their row"`
  (about 1 min)
- A failed cancel of a queued edit shows progress and the error on the editing bar: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/composer-responsive-actions.spec.ts -g "a failed cancel of a queued edit shows progress and the error on the editing bar"`
  (about 1 min)

#### Answers to a question give feedback where the question is shown

- Held answers to a question card and a text prompt run once and failures show inside them: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "held answers to a question card and a text prompt run once and failures show inside them"`
  (about 1 min)
- A held quick answer runs once and a failure shows under its group: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "a held quick answer runs once and a failure shows under its group"`
  (about 1 min)

### desktop-remote-api

#### The phone answers a card through the window's path

- A card answer from the phone takes the window's path: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a card answer from the phone takes the window's path"`
  (about 15 s)

#### A card answer is confirmed when the thread has taken it

- A typed card answer is confirmed when the thread takes its text: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a typed card answer is confirmed when the thread takes its text"`
  (about 15 s)

#### A repeated card answer acts once

- A repeated card answer acts once: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a repeated card answer acts once"`
  (about 15 s)

### remote-protocol

#### A card answer has an id from version 20

- The protocol offers version 20 and answers keep their JSON: `node scripts/check-cargo-test.mjs pi-remote-protocol message_ids answer_ids_have_the_documented_json`
  (about 20 s)

### remote-client-core

#### The user answers or dismisses the open card

- The card answers with an option, text or both, dismisses, and shows a lost race: `node scripts/check-cargo-test.mjs pi-remote-core cards the_card_answers_with_an_option_text_or_both_and_dismisses`
  (about 30 s)

#### The thread view shows the open thread's queue and its actions

- The open thread's queue follows the desktop and its actions are gated: `node scripts/check-cargo-test.mjs pi-remote-core queue the_open_threads_queue_follows_the_desktop_and_its_actions_are_gated`
  (about 30 s)

#### The phone edits a queued message in its own composer

- Editing a queued message fills the composer, re-queues, cancels, and ends when the message leaves: `node scripts/check-cargo-test.mjs pi-remote-core queue editing_a_queued_message_fills_the_composer_requeues_cancels_and_ends`
  (about 30 s)

#### While the desktop is unreachable the last view stays visible and stale, and the user can type and send

- The view stays visible and stale until the next snapshot, and only send is allowed: `node scripts/check-cargo-test.mjs pi-remote-core mirror unreachable_desktop_keeps_a_stale_view_that_allows_only_send`
  (about 30 s)

#### A waiting message never answers a card

- A waiting message is kept with its reason when the thread cannot take it: `node scripts/check-cargo-test.mjs pi-remote-core waiting a_waiting_message_is_kept_with_its_reason_when_the_thread_cannot_take_it`
  (about 30 s)

#### A card answer waits for the connection and goes out once

- A card answer waits for the reconnect and never acts twice: `node scripts/check-cargo-test.mjs pi-remote-core waiting a_card_answer_waits_for_the_reconnect_and_never_acts_twice`
  (about 30 s)

### ios-app

#### The phone app draws queued messages and pending card answers in the transcript

- Queue actions and card answers show at once on the simulator: `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testQueueActionsAndCardAnswersShowAtOnce`
  (about 9 min, expensive: it builds the app and starts an iOS simulator)

### message-ids

#### A delivered message is not shown as queued

- A starting queued message leaves the queue only when it was saved or handled: `grep -qF "a starting queued message leaves the queue only when it was saved or handled" packages/pi-sdk-driver/test/message-ids.test.mts && pnpm --filter "@pi-gui/pi-sdk-driver..." run build && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE node --test packages/pi-sdk-driver/test/message-ids.test.mts`
  (about 1 min)
- A queued message with an image leaves the queue when it is delivered: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a queued message with an image leaves the queue when it is delivered"`
  (about 1 min)

### thread-message-rows

#### A person's own message is always a bubble

- A person's own message that starts with the origin line stays a bubble: `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a person's own message that starts with the origin line stays a bubble"`
  (about 1 min)

#### A thread message shows only in the transcript

- A thread message never shows in the queued list or the composer: `pnpm --filter @pi-gui/desktop run test:core:same-project-thread-messages --grep "a thread message never shows in the queued list or the composer"`
  (about 1 min)
