## 1. The switch lives in main (spec `sidebar-quick-answers`)

- [x] 1.1 Update `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`: every use of the switch name becomes "Answer simple questions from the sidebar and phone notifications", and the scenario test also checks that the app state's `quickAnswers` is true after the click. Run it and see it fail.
- [x] 1.2 Add `quickAnswers` to `DesktopAppState`, `createEmptyDesktopAppState`, the persistence file, `DesktopAppStore.setQuickAnswers`, the IPC channel and the preload API (design decision 1).
- [x] 1.3 Delete `quick-answers-preference.ts`; wire the switch through `secondary-surfaces.tsx`, `SettingsView` and `SettingsExperimentalSection`, and the sidebar through its `quickAnswers` prop and `ThreadListContext` (decision 1).
- [x] 1.4 Update the English and Chinese texts (decision 1) and `remaining-responsive-actions.spec.ts`, which set the old `localStorage` key.
- [x] 1.5 Run the scenario check and the other `sidebar-quick-answers` scenario checks; commit with the change folder and push; open the draft pull request against `jk`.

## 2. The phone push carries the quick answer (spec `desktop-notifications`)

- [x] 2.1 Write the test "the phone push carries the quick answer exactly when the sidebar rule gives the card" in `apps/desktop/tests/unit/thread-notifier.spec.ts`. Run it and see it fail.
- [x] 2.2 Add `PhoneQuickAnswer`, `PhonePush.quick`, `ThreadNotification.quick` and `phoneQuickAnswer` to `thread-notifier.ts`, and pass `quick` in `remote-bridge-owner.ts` (decision 2).
- [x] 2.3 Run the scenario check, the other `thread-notifier.spec.ts` tests and the notification manager source check; commit and push.

## 3. The bridge seals the quick answer (spec `desktop-remote-bridge`)

- [x] 3.1 Write `a_pushs_quick_answer_is_sealed_and_a_too_long_one_is_left_out` in `crates/pi-remote-node/tests/bridge.rs`. Run it and see it fail.
- [x] 3.2 Add `NoticeQuickAnswer`, `Notice.quick`, `SEALED_NOTICE_MAX_CHARS` and the length fallback to `notice.rs`; set `quick: None` in every existing `Notice` literal (decision 3).
- [x] 3.3 Add `PushQuickAnswer` and `BridgeInput::Push.quick` to `io.rs`, map it in `bridge.rs`, and regenerate `crates/pi-remote-node/generated/pi-remote-node.ts`.
- [x] 3.4 Run the scenario check, the `pi-remote-node` and `pi-remote-protocol` tests, and `a_sealed_notice_matches_the_phone_fixture`; commit and push.

## 4. The extension adds the actions (spec `ios-app`, first requirement)

- [x] 4.1 Write `a_sealed_quick_notice_matches_the_phone_fixture` in `crates/pi-remote-core/tests/push.rs`, run it, and write the JSON it prints to `apps/ios/PiUITests/Fixtures/sealed-quick-notice.json`.
- [x] 4.2 Write `NoticeOpenerTests.testQuickNoticeGetsOneActionPerOption`. Run it and see it fail.
- [x] 4.3 Replace `NoticeOpener.content(for:pairing:)` with `prepare`, add `category(for:)` and `register`, update `NotificationService` and the two existing NoticeOpener tests, and add `NoticeOpener.swift` to the `Pi` target in `project.yml` (decision 4).
- [x] 4.4 Run the scenario check and all `NoticeOpenerTests`; commit and push.

## 5. The core sends notification answers (spec `remote-client-core`)

- [x] 5.1 Make the fake `Shell` in `crates/pi-remote-core/tests/common/mod.rs` record `NotificationOutcome` effects. Write both tests of `crates/pi-remote-core/tests/notification_answers.rs`. Run them and see them fail.
- [x] 5.2 Add `Event::NotificationAnswer`, `Event::AnswerDue`, `NotificationOutcome` and `Effect::NotificationOutcome`; add the model fields and `src/notification_answers.rs`; hook `connect`, `on_reply`, `command_result`, `session_end`, `on_desktop_offline`, `refused` and `Loaded` (decision 5). Regenerate the Swift types.
- [x] 5.3 Run both scenario checks and all `pi-remote-core` tests; commit and push.

## 6. The app answers from the background (spec `ios-app`, second requirement)

- [x] 6.1 Write `DesktopE2ETests.testNotificationActionAnswersItsCard` and the Playwright test "a notification action answers its card from a cold launch and a failed one posts a follow-up" in `apps/desktop/tests/production/ios-app.spec.ts`, with the `quick-choice.ts` extension (decision 7). Run it and see it fail.
- [x] 6.2 Add `CoreShell.shared`, start the core and attach the buffer in `didFinishLaunching`, and remove both from `PiWindow.onAppear`; update `PiApp.init` (decision 6).
- [x] 6.3 Add `CoreShell.answerFromNotification` and the `.notificationOutcome` effect handler, `PushRouting.quickAnswer`, the quick-answer path with the background task and the follow-up in `AppDelegate.didReceive`, and the `PI_TEST_QUICK_OPTIONS` debug seam (decisions 6 and 7).
- [x] 6.4 Run the scenario check, the existing tap test "a notification tap opens its thread from the background and from a cold launch", `ios.mjs test` (all UI tests outside `DesktopE2ETests`) and `ios.mjs lint`; commit and push.

## 7. Wrap up

- [ ] 7.1 Run every scenario check of the change and the repository's baseline checks (`docs/ci-baseline.md`).
- [ ] 7.2 Review the diff for unused code: no caller of `content(for:pairing:)`, `useQuickAnswers` or the old `localStorage` key may remain.

## Review fix round 1

- [x] R1.1 (rule 4, security; finding "the release action path trusts raw `userInfo["quick"]`") Take the action's card only from the sealed notice.
  - `apps/ios/PiNotifications/NoticeOpener.swift`: add `static func quick(userInfo: [AnyHashable: Any], pairing: Data?) -> (thread: String, card: String, options: [String])?`. It reads the string `thread` and `sealed` from `userInfo`, calls the existing private `open(sealed:thread:pairing:)`, and returns the notice's `quick` fields, or nil when anything is missing, the notice does not open, or it has no `quick`. In `prepare`, delete the three lines that build `info` and set `copy.userInfo`; `prepare` still sets the title, the body and `categoryIdentifier`, and returns the category.
  - `apps/ios/Pi/Shell/PushRouting.swift`: change `quickAnswer` to `static func quickAnswer(actionIdentifier: String, userInfo: [AnyHashable: Any], pairing: Data?, allowUnsealed: Bool) -> QuickAnswer?`. Parse the index as today. Get the card from `NoticeOpener.quick(userInfo:pairing:)`. Only when that is nil, `allowUnsealed` is true and `userInfo["sealed"]` is nil, read the plain `userInfo["quick"]` dictionary as today. Otherwise return nil. Check the index against the chosen options and take the label from them.
  - `apps/ios/Pi/Shell/PushNotifications.swift`, `didReceive`: before the `Task`, read `let pairing = Keychain.load().map { Data($0) }` and `allowUnsealed`, which is `ProcessInfo.processInfo.environment["PI_TEST_QUICK_OPTIONS"] != nil` inside `#if DEBUG` and `false` in the `#else` branch. Pass both to `PushRouting.quickAnswer`.
  - Test first: `PushRoutingTests.testQuickAnswerComesOnlyFromTheSealedNotice` in `apps/ios/PiUITests/PushRoutingTests.swift`, with every case of the new scenario "An action takes its card only from the sealed notice". It reads both fixtures with `Bundle(for:)` like `NoticeOpenerTests`. It fails before the fix because `quickAnswer` has no `pairing` or `allowUnsealed` parameter, and the old code returns the forged plain card.
  - `NoticeOpenerTests.testQuickNoticeGetsOneActionPerOption`: replace the checks of `content.userInfo["quick"]` with `XCTAssertNil(content.userInfo["quick"])` and a check that `content.userInfo["sealed"]` equals the fixture's `sealed`.
  - Commit the spec edits of `specs/ios-app/spec.md` with this fix.
- [x] R1.2 (rule 2, code argument; finding "newline-joined option labels collide") Make the category id unambiguous.
  - `NoticeOpener.category(for:)`: hash `Data(options.map { "\($0.utf8.count):\($0)" }.joined().utf8)` instead of the newline-joined text. Keep the `pi.quick.` prefix and the first 16 lowercase hex digits.
  - `NoticeOpenerTests.testQuickNoticeGetsOneActionPerOption`: compute the expected digest the same way, check it equals the digest of "17:Merge and archive16:Merge, keep open7:Not yet", and add `XCTAssertNotEqual(NoticeOpener.category(for: ["a\nb", "c"]).identifier, NoticeOpener.category(for: ["a", "b\nc"]).identifier)`. With the old code both ids are equal, so the test fails before the fix.
  - `apps/desktop/tests/production/ios-app.spec.ts`: compute the category id with `createHash("sha256").update(options.map((option) => `${Buffer.byteLength(option)}:${option}`).join("")).digest("hex").slice(0, 16)`.
