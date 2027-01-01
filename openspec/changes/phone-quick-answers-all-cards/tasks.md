## 1. The phone push carries the answers of every simple card (`desktop-notifications`)

- [x] 1.1 In `apps/desktop/tests/unit/thread-notifier.spec.ts`, replace the test "the phone push carries the quick answer exactly when the sidebar rule gives the card" with "the phone push carries the answers of each simple card". Use one state with six cards open: an unmarked choice with two options, a marked one with three, one with four, one with five, a confirmation and a text input. Check the whole `quick` of each push, and that the text input has none. Keep the check that a subtask lead's card sends no push. Keep the bridge process part, and send it the push with three options and the push with the empty list. See it fail.
- [x] 1.2 Change `phoneQuickAnswer` (design, decision 1).
- [x] 1.3 Run the scenario check and the whole file. Commit with the change folder, push, and open the draft pull request against `jk`.

## 2. Decline from the phone (`desktop-remote-api`)

- [ ] 2.1 In `apps/desktop/tests/unit/phone-commands.spec.ts`, add the seventh answer and the two new invalid answers to "a card answer from the phone takes the window's path". See it fail. Keep all its other answers and its comparison of the driver calls.
- [ ] 2.2 Change `answerCardFromPhone` (design, decision 4). Run the scenario check and `card-answer-race.spec.ts`. Commit and push.

## 3. Remove the switch (`sidebar-quick-answers`)

- [ ] 3.1 In `apps/desktop/tests/unit/persisted-data.spec.ts`, write the test "a saved state with the old quick answers switch loads and drops it". See it fail, because the decoded state still has `quickAnswers`.
- [ ] 3.2 In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, remove `turnOnQuickAnswers`, and the `quickAnswers` option of `launchLead`. Rewrite the test "with the switch off a pending merge card stays out of the sidebar" as "a fresh profile has sidebar quick answers and no switch". On the New thread screen, check the merge card's group in the row. Then replace the card with an unmarked select with two options, with `emitTestSessionEventsInOnePublish` as the replaced card test does. Wait until the new card is the pending dialog, and check that the row has `data-sidebar-indicator="waiting"` and no group. Then open Settings > Experimental features. Check that the switch "Show activity on collapsed folders" is visible and that no switch has a name that matches `/quick answers|simple questions/i`. See it fail, because the switch is still there and off.
- [ ] 3.3 Remove the switch everywhere (design, decision 5). Keep `"quickAnswers"` only in the list of known saved fields, with its comment.
- [ ] 3.4 Remove the `setQuickAnswers` call from `remaining-responsive-actions.spec.ts`, and the name from the list in `settings-actions-use-helper.spec.ts`.
- [ ] 3.5 Run the scenario checks, `settings-actions-use-helper.spec.ts` and the test "a held quick answer runs once and a failure shows under its group". Check with `git grep -i quickAnswers -- apps` that only the known field, the tests of 3.1, and the sidebar's own names are left. Commit and push.

## 4. "Open thread..." on the phone (`ios-app`)

- [ ] 4.1 In `apps/ios/PiUITests/NoticeOpenerTests.swift`, write `testQuickNoticeWithoutOptionsGetsOnlyOpenThread`. Seal the notice in the test with CryptoKit, with the same key steps as `NoticeOpener.open`. Check the content, the one action and its `.foreground` option, `PushRouting.isTap` for `pi.open`, the default action and `pi.option.0`, and that `PushRouting.quickAnswer` gives nil for `pi.open` and `pi.option.0`. See it fail.
- [ ] 4.2 Change `NoticeOpener`, `PushRouting` and `AppDelegate.didReceive` (design, decision 3).
- [ ] 4.3 Keep `testQuickNoticeGetsOneActionPerOption` and the fixture test as they are. Run the scenario check, `PiUITests/PushRoutingTests` and `node apps/ios/scripts/ios.mjs lint`. Commit and push.

## 5. Wrap up

- [ ] 5.1 Run `pnpm check`.
- [ ] 5.2 Say in the pull request that "Open thread..." needs a new TestFlight build. Do not upload one: the lead asks the user first.

## Scenario checks

### sidebar-quick-answers

#### Quick answers are always on

- An ordinary question has no sidebar quick answer: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)
- Settings has no switch for quick answers: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)
- A saved state with the old switch value still loads: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/persisted-data.spec.ts --grep "a saved state with the old quick answers switch loads and drops it"`
  (about 15 s)

#### The quick answer hides for the open thread and in a collapsed folder

- Hidden for the open thread: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)
- Hidden in a collapsed folder: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)

#### A replaced card replaces the sidebar quick answer

- The sidebar quick answer follows the replacement card: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a changed quick answer is not served from the cached row" && pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)

#### A failed quick answer shows the failure in the row

- A runtime failure of a sidebar answer keeps the card and asks again: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)
- A failed archive after Merge and archive shows the failure in the row: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)

#### A sidebar quick answer answers its card, and a Merge keeps the row

- The quick answer is part of the thread row: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)
- Merge from the sidebar joins the merge queue and closes the card: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)
- Not yet from the sidebar shows its answer until the card closes: `pnpm --filter @pi-gui/desktop build && node apps/desktop/scripts/run-core-spec.mjs apps/desktop/tests/core/sidebar-quick-answers.spec.ts`
  (about 6 min)

### desktop-notifications

#### The phone push carries the answers of the card it notifies

- Each card's notification carries its own options: `pnpm build:client-core && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts --grep "the phone push carries the answers of each simple card"`
  (about 40 s)
- A choice with too many options is a card to open: `pnpm build:client-core && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts --grep "the phone push carries the answers of each simple card"`
  (about 40 s)
- A confirmation can be confirmed or declined: `pnpm build:client-core && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts --grep "the phone push carries the answers of each simple card"`
  (about 40 s)

### desktop-remote-api

#### The phone answers a card through the window's path

- A card answer from the phone takes the window's path: `pnpm build:client-core && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts --grep "a card answer from the phone takes the window's path"`
  (about 40 s)
- Decline from the phone cancels a confirmation: `pnpm build:client-core && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts --grep "a card answer from the phone takes the window's path"`
  (about 40 s)
- An invalid answer from the phone changes nothing: `pnpm build:client-core && pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts --grep "a card answer from the phone takes the window's path"`
  (about 40 s)

### ios-app

#### The notification extension adds one action per option of a quick answer

- A quick notice from the desktop gets one action per option: `cargo test -p pi-remote-core --test push a_sealed_quick_notice_matches_the_phone_fixture && node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests`
  (about 6 min)
- Notifications with different options do not share buttons: `cargo test -p pi-remote-core --test push a_sealed_quick_notice_matches_the_phone_fixture && node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests`
  (about 6 min)

#### A quick notice with no options offers only Open thread...

- A quick notice with no options gets only Open thread...: `cargo test -p pi-remote-core --test push a_sealed_quick_notice_matches_the_phone_fixture && node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests`
  (about 6 min)
