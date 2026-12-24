## ADDED Requirements

### Requirement: The notification extension adds one action per option of a quick answer

For a notice that opens and carries `quick`, the extension SHALL register a category and set it on the content before handing it back. The category SHALL have one action per option, in order, titled with the option, each needing the phone unlocked. Its id SHALL come from an unambiguous encoding of the ordered options. The user info SHALL keep `thread` and `sealed` and get no `quick`. A notice without `quick` SHALL get no category.

#### Scenario: A quick notice from the desktop gets one action per option

- **WHEN** a phone core pairs with the fake desktop and stores its pairing bytes P, and the desktop seals the title "Fix login", the body "PR #21 is ready. Merge it?" and `quick` with thread `w1:l`, card `r1` and the options "Merge and archive", "Merge, keep open" and "Not yet" for that phone and the thread `w1:f`, with a nonce of twelve bytes of value 1
- **THEN** the fixture `apps/ios/PiUITests/Fixtures/sealed-quick-notice.json` holds exactly the standard base64 of P as `pairing`, `w1:f` as `thread`, that sealed value as `sealed`, and the title, body and `quick` as `title`, `body` and `quick`
- **WHEN** the extension's content step gets a content with the generic title and body and that fixture's `thread` and `sealed`, together with its stored pairing bytes
- **THEN** the returned content has the title "Fix login", the body "PR #21 is ready. Merge it?", `thread` `w1:f`, the fixture's `sealed`, and no `quick` key
- **AND** the returned category has the id `pi.quick.` followed by the first 16 hex digits of the SHA-256 of "17:Merge and archive16:Merge, keep open7:Not yet" (each option as its UTF-8 byte count, a colon and the option), which is also the content's category; its actions have the identifiers `pi.option.0`, `pi.option.1` and `pi.option.2`, the titles "Merge and archive", "Merge, keep open" and "Not yet", and each has the option `authenticationRequired`
- **AND** the category for the options "Yes" and "No" has another id, and the categories for the options "a\nb" and "c" and for the options "a" and "b\nc" have different ids
- **AND** for the fixture `sealed-notice.json`, which has no `quick`, the content step returns no category and the content's category is empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push a_sealed_quick_notice_matches_the_phone_fixture && node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests/testQuickNoticeGetsOneActionPerOption`

### Requirement: A notification action answers its card without opening the app

On a chosen option, the app SHALL take the card and options only from the sealed notice, opened with its pairing, and only when the notification's category, title and body match that notice; otherwise it SHALL answer nothing. It SHALL pass the core `NotificationAnswer` and stay in the background until the outcome, also after a cold launch. On an error it SHALL post a follow-up `Could not answer "<option>": <error>` with the same `thread`.

#### Scenario: An action answers the card from a cold launch, and a failed one posts a follow-up

- **WHEN** the desktop end-to-end harness pairs the app on an iOS 26.3 simulator with a desktop whose thread "Alpha" has an open select card "PR #21 is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet", marked as a quick answer by a test extension that logs each answer, and the test allows notifications
- **AND** the app was launched with the debug seam `PI_TEST_QUICK_OPTIONS` set to those options as a JSON array, so it registers their category as the extension would and saves a debug-only flag in its own storage
- **AND** from then on the harness sends the simulator, every 5 seconds with `xcrun simctl push`, a debug-only payload with the card in plain text, which only a debug build that holds that flag accepts in place of a sealed notice, also in a process that iOS starts for the action, because `simctl push` never runs the extension: `{"aps":{"alert":{"title":"Alpha","body":"PR #21 is ready. Merge it?"},"sound":"default","category":"<category id>"},"thread":"<Alpha's thread id>","quick":{"thread":"<Alpha's thread id>","card":"<the card's request id>","options":["Merge and archive","Merge, keep open","Not yet"]}}`
- **AND** the test ends the app, opens the actions of the next notification and chooses "Merge, keep open"
- **THEN** within 60 seconds the test extension's log holds exactly "Merge, keep open", and the app is not in the foreground
- **WHEN** the test opens the actions of a later notification and chooses "Not yet"
- **THEN** a notification whose text contains `Could not answer "Not yet"` shows, and when the test taps it, the app comes to the front and shows the thread screen titled "Alpha"
- **AND** the test extension's log still holds exactly "Merge, keep open"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "a notification action answers its card from a cold launch and a failed one posts a follow-up"`

#### Scenario: An action takes its card only from a sealed notice that matches what was shown

- **WHEN** the app's action step gets the action `pi.option.1`, with unsealed data not allowed, the stored pairing bytes of the fixture `sealed-quick-notice.json`, and the matching content: the title "Fix login", the body "PR #21 is ready. Merge it?", the category id for the options "Merge and archive", "Merge, keep open" and "Not yet", and a user info holding that fixture's `thread` and `sealed`
- **THEN** it gives thread `w1:l`, card `r1`, option 1 and the label "Merge, keep open"
- **AND** with the matching content plus a plain `quick` with thread `w9:x`, card `forged` and the options "A", "B" and "C", it still gives thread `w1:l`, card `r1`, option 1 and the label "Merge, keep open"
- **WHEN** it gets the action `pi.option.1`, with unsealed data not allowed, and in turn: a content with the category id for "A", "B" and "C" and a user info with only that plain `quick` and `thread` `w1:f`, with no `sealed`; the matching content with one character of `sealed` changed; the matching content with the `thread` and `sealed` of the fixture `sealed-notice.json`, which has no `quick`; the matching content with no stored pairing; the matching content with the category id for "Not yet", "Merge, keep open" and "Merge and archive"; the matching content with the title "Alpha"; and the matching content with the body "Do not merge?"
- **THEN** each gives nothing
- **AND** the action `pi.option.3` with the matching content and the pairing gives nothing
- **WHEN** unsealed data is allowed, and it gets the action `pi.option.1` with the content with the category id for "A", "B" and "C" and only that plain `quick` and `thread` `w1:f`, with no `sealed`
- **THEN** it gives thread `w9:x`, card `forged`, option 1 and the label "B"
- **AND** with unsealed data allowed, the same content with the category id for "Yes" and "No" gives nothing, the matching content with one character of `sealed` changed gives nothing, and the matching content plus that plain `quick`, with one character of `sealed` changed and the category id for "A", "B" and "C", gives nothing
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testQuickAnswerComesOnlyFromTheSealedNotice`
