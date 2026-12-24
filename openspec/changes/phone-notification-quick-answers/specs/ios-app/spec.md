## ADDED Requirements

### Requirement: The notification extension adds one action per option of a quick answer

For a notice that opens and carries `quick`, the extension SHALL register a category before it hands back the content, and SHALL set the content's category to it. The category SHALL have one action per option, in order, titled with the option, and each action SHALL need the phone unlocked. Its id SHALL come from the options, so other options keep their own actions. The user info SHALL keep `thread` and get `quick` for the app. A notice without `quick` SHALL get no category.

#### Scenario: A quick notice from the desktop gets one action per option

- **WHEN** a phone core pairs with the fake desktop and stores its pairing bytes P, and the desktop seals the title "Fix login", the body "PR #21 is ready. Merge it?" and `quick` with thread `w1:l`, card `r1` and the options "Merge and archive", "Merge, keep open" and "Not yet" for that phone and the thread `w1:f`, with a nonce of twelve bytes of value 1
- **THEN** the fixture `apps/ios/PiUITests/Fixtures/sealed-quick-notice.json` holds exactly the standard base64 of P as `pairing`, `w1:f` as `thread`, that sealed value as `sealed`, and the title, body and `quick` as `title`, `body` and `quick`
- **WHEN** the extension's content step gets a content with the generic title and body and that fixture's `thread` and `sealed`, together with its stored pairing bytes
- **THEN** the returned content has the title "Fix login", the body "PR #21 is ready. Merge it?", `thread` `w1:f`, and `quick` with thread `w1:l`, card `r1` and the three options in order
- **AND** the returned category has the id `pi.quick.` followed by the first 16 hex digits of the SHA-256 of "Merge and archive\nMerge, keep open\nNot yet", which is also the content's category; its actions have the identifiers `pi.option.0`, `pi.option.1` and `pi.option.2`, the titles "Merge and archive", "Merge, keep open" and "Not yet", and each has the option `authenticationRequired`
- **AND** the category for the options "Yes" and "No" has another id
- **AND** for the fixture `sealed-notice.json`, which has no `quick`, the content step returns no category and the content's category is empty
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push a_sealed_quick_notice_matches_the_phone_fixture && node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests/testQuickNoticeGetsOneActionPerOption`

### Requirement: A notification action answers its card without opening the app

When the user chooses an option on a quick notification, the app SHALL pass the core `NotificationAnswer` with the card and the option index, stay in the background, and tell iOS it finished only once the core reports the outcome. This SHALL also work when the app was not running. When the outcome has an error, the app SHALL post a follow-up notification with the body `Could not answer "<option>": <error>` and the same `thread`, so a tap opens the thread.

#### Scenario: An action answers the card from a cold launch, and a failed one posts a follow-up

- **WHEN** the desktop end-to-end harness pairs the app on an iOS 26.3 simulator with a desktop whose thread "Alpha" has an open select card "PR #21 is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet", marked as a quick answer by a test extension that logs each answer, and the test allows notifications
- **AND** the app was launched with the debug seam `PI_TEST_QUICK_OPTIONS` set to those options as a JSON array, so it registers their category as the extension would
- **AND** from then on the harness sends the simulator, every 5 seconds with `xcrun simctl push`, the content the extension makes of the desktop's push: `{"aps":{"alert":{"title":"Alpha","body":"PR #21 is ready. Merge it?"},"sound":"default","category":"<category id>"},"thread":"<Alpha's thread id>","quick":{"thread":"<Alpha's thread id>","card":"<the card's request id>","options":["Merge and archive","Merge, keep open","Not yet"]}}`
- **AND** the test ends the app, opens the actions of the next notification and chooses "Merge, keep open"
- **THEN** within 60 seconds the test extension's log holds exactly "Merge, keep open", and the app is not in the foreground
- **WHEN** the test opens the actions of a later notification and chooses "Not yet"
- **THEN** a notification whose text contains `Could not answer "Not yet"` shows, and when the test taps it, the app comes to the front and shows the thread screen titled "Alpha"
- **AND** the test extension's log still holds exactly "Merge, keep open"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "a notification action answers its card from a cold launch and a failed one posts a follow-up"`
