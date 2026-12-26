## MODIFIED Requirements

### Requirement: The user pairs by pasting or scanning the desktop's code

With no stored pairing the app SHALL show the pairing screen: a "Pairing code" field, a Pair button and a "Scan QR code" button. Pair SHALL send the field's text to the core's `Pair` event. The scanner SHALL send the first QR code it reads to the same event and close. A debug build SHALL take the scanner's result from the launch environment variable `PI_TEST_SCAN_RESULT` when it is set, instead of the camera. The pairing screen SHALL show the core's pairing error.

#### Scenario: Paste and scan both feed the pairing, and a bad code shows an error

- **WHEN** the app starts on a new simulator
- **THEN** it shows the banner "Not paired", the "Pairing code" field and the buttons Pair and "Scan QR code"
- **WHEN** the user types `not a code` into the field and taps Pair
- **THEN** the screen shows "This is not a pairing code from the desktop app." and still shows the "Pairing code" field
- **WHEN** the app starts again with `PI_TEST_SCAN_RESULT` set to `still not a code`, and the user taps "Scan QR code"
- **THEN** the scanner closes and the screen shows "This is not a pairing code from the desktop app."
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testPasteAndScanFeedPairing`

### Requirement: A tapped notification opens its thread and the app keeps running

When the user taps a notification for a thread, the app SHALL open that thread and SHALL keep running, both when the app was in the background and when it was not running.

#### Scenario: A tap opens its thread from the background and from a cold launch

- **WHEN** the desktop end-to-end harness pairs the app on an iOS 26.3 simulator with a desktop that has the thread "Alpha", the app shows Alpha and asks for notification permission, and the test allows it
- **AND** from then on the harness sends the simulator, every 5 seconds with `xcrun simctl push`, the payload `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default","mutable-content":1},"thread":"<Alpha's thread id>"}`
- **AND** the test sends the app to the background and taps the next banner
- **THEN** the app comes to the front and shows the thread screen titled "Alpha", and 3 seconds later it still runs in the foreground
- **WHEN** the test ends the app and taps the next banner
- **THEN** the app starts, shows the thread screen titled "Alpha", and 3 seconds later it still runs in the foreground
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "a notification tap opens its thread from the background and from a cold launch"`

### Requirement: The notification extension shows the thread title and the reason

The app SHALL ship a Notification Service Extension that reads the stored pairing from a keychain group it shares with the app. For a push whose `sealed` notice opens for its `thread`, the extension SHALL show the notice's title and body. Otherwise it SHALL leave the generic body and no title. It SHALL never change the push's `thread` value, so a tap opens the thread either way.

#### Scenario: A sealed notice from the desktop shows its title and reason

- **WHEN** the extension's content step gets a notification content with no title, the body "A thread needs your attention.", and the `thread` and `sealed` values of the fixture `apps/ios/PiUITests/Fixtures/sealed-notice.json`, together with that fixture's stored pairing bytes
- **THEN** the content it returns has the title "Fix login" and the body "Approve the design?", and its `thread` value is unchanged
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests/testSealedNoticeShowsTitleAndReason`

#### Scenario: A notice that does not open keeps the generic text

- **WHEN** the extension's content step gets the same content as above, but in turn: without `sealed`; with one character of `sealed` changed; with `thread` set to another thread id; with no stored pairing; with stored pairing bytes that are not JSON; and with the stored pairing of another phone key
- **THEN** each content it returns has an empty title and the body "A thread needs your attention.", and its `thread` value is unchanged
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests/testUnopenableNoticeKeepsTheGenericText`
