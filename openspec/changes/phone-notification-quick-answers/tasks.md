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

## Review fix round 2

- [x] R2.1 (rule 2, code argument; finding "the debug-only action gate reads a per-process environment variable") Keep the debug gate across the cold launch iOS makes for the action.
  - `apps/ios/Pi/Shell/PushNotifications.swift`, `didFinishLaunching`, inside the existing `#if DEBUG` block: when `PI_TEST_QUICK_OPTIONS` decodes to a JSON array of strings, also call `UserDefaults.standard.set(true, forKey: "pi.test.allowUnsealedQuick")` next to the existing `NoticeOpener.register` call. Never clear the key on a launch without the variable: the cold launch iOS makes for the action has no variable and runs `didFinishLaunching` before `didReceive`. `ios.mjs` uninstalls the app before each test run, which clears the key.
  - `didReceive`: replace the `#if DEBUG` environment read with `let allowUnsealed = UserDefaults.standard.bool(forKey: "pi.test.allowUnsealedQuick")` inside `#if DEBUG`; keep `let allowUnsealed = false` in the `#else` branch.
  - Check: the existing scenario check "a notification action answers its card from a cold launch and a failed one posts a follow-up" proves it. Before the fix, its first action does nothing in the cold process, so `answers.jsonl` never holds "Merge, keep open" and the test fails.
- [x] R2.2 (rule 4, security; finding "the selected action is not bound to the category shown") Answer only when the shown notification matches the sealed notice.
  - `apps/ios/PiNotifications/NoticeOpener.swift`: replace `quick(userInfo:pairing:)` with `static func quick(content: UNNotificationContent, pairing: Data?) -> Quick?`. It opens the notice from `content.userInfo`'s `thread` and `sealed` as today. It returns the notice's `quick` only when `content.title == notice.title`, `content.body == notice.body` and `content.categoryIdentifier == category(for: quick.options).identifier`, and nil otherwise.
  - `apps/ios/Pi/Shell/PushRouting.swift`: change `quickAnswer` to `static func quickAnswer(actionIdentifier: String, content: UNNotificationContent, pairing: Data?, allowUnsealed: Bool) -> QuickAnswer?`. `cardOf` takes `content`: first `NoticeOpener.quick(content:pairing:)`; the debug plain path reads `content.userInfo` as today and returns its card only when `content.categoryIdentifier == NoticeOpener.category(for: options).identifier`. Add `import UserNotifications`.
  - `PushNotifications.swift`, `didReceive`: pass `request.content` instead of `userInfo`.
  - Test first: rewrite `PushRoutingTests.testQuickAnswerComesOnlyFromTheSealedNotice` to build `UNMutableNotificationContent` values with every case of the scenario "An action takes its card only from a sealed notice that matches what was shown" (title, body, `categoryIdentifier` from `NoticeOpener.category(for:)`, and user info). It does not compile before the fix, because `quickAnswer` has no `content` parameter; with the round 1 logic the reordered category, the title "Alpha" and the body "Do not merge?" cases would still answer.
  - Commit the spec edits of `specs/ios-app/spec.md` with this fix.
  - Amendment to R2.2: in `testQuickAnswerComesOnlyFromTheSealedNotice`, with `allowUnsealed: true`, also assert nil for the action `pi.option.1` with a content that has the title "Fix login", the body "PR #21 is ready. Merge it?", `categoryIdentifier` equal to `NoticeOpener.category(for: ["A", "B", "C"]).identifier`, and a user info with the fixture's `thread`, the fixture's `sealed` with one character changed, and the plain `quick` `["thread": "w9:x", "card": "forged", "options": ["A", "B", "C"]]`, together with the fixture's pairing. The category matches the plain options on purpose, so only the rule "no plain fallback when `sealed` is present" makes it nil.
