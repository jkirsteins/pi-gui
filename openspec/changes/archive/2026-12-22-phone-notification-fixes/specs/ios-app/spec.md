## ADDED Requirements

### Requirement: A tapped notification opens its thread and the app keeps running

When the user taps a notification for a thread, the app SHALL open that thread and SHALL keep running, both when the app was in the background and when it was not running.

#### Scenario: A tap opens its thread from the background and from a cold launch

- **WHEN** the desktop end-to-end harness pairs the app on an iOS 26.3 simulator with a desktop that has the thread "Alpha", the app shows Alpha and asks for notification permission, and the test allows it
- **AND** from then on the harness sends the simulator, every 5 seconds with `xcrun simctl push`, the payload `{"aps":{"alert":{"title":"pi-gui","body":"A thread needs your attention."},"sound":"default","mutable-content":1},"thread":"<Alpha's thread id>"}`
- **AND** the test sends the app to the background and taps the next banner
- **THEN** the app comes to the front and shows the thread screen titled "Alpha", and 3 seconds later it still runs in the foreground
- **WHEN** the test ends the app and taps the next banner
- **THEN** the app starts, shows the thread screen titled "Alpha", and 3 seconds later it still runs in the foreground
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "a notification tap opens its thread from the background and from a cold launch"`

### Requirement: The notification extension shows the thread title and the reason

The app SHALL ship a Notification Service Extension that reads the stored pairing from a keychain group it shares with the app. For a push whose `sealed` notice opens for its `thread`, the extension SHALL show the notice's title and body. Otherwise it SHALL leave the generic title and body. It SHALL never change the push's `thread` value, so a tap opens the thread either way.

#### Scenario: A sealed notice from the desktop shows its title and reason

- **WHEN** the extension's content step gets a notification content with the title "pi-gui", the body "A thread needs your attention.", and the `thread` and `sealed` values of the fixture `apps/ios/PiUITests/Fixtures/sealed-notice.json`, together with that fixture's stored pairing bytes
- **THEN** the content it returns has the title "Fix login" and the body "Approve the design?", and its `thread` value is unchanged
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests/testSealedNoticeShowsTitleAndReason`

#### Scenario: A notice that does not open keeps the generic text

- **WHEN** the extension's content step gets the same content as above, but in turn: without `sealed`; with one character of `sealed` changed; with `thread` set to another thread id; with no stored pairing; with stored pairing bytes that are not JSON; and with the stored pairing of another phone key
- **THEN** each content it returns has the title "pi-gui" and the body "A thread needs your attention.", and its `thread` value is unchanged
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/NoticeOpenerTests/testUnopenableNoticeKeepsTheGenericText`

### Requirement: An existing pairing moves into the shared keychain group

The app SHALL keep the pairing in the keychain group it shares with the notification extension. When it loads a pairing that an older build saved in the app's own keychain group, it SHALL move the pairing into the shared group and stay paired, so the user does not pair again.

#### Scenario: A pairing saved by an older build moves into the shared group and the app stays paired

- **WHEN** a debug build launches on an iOS 26.3 simulator with `PI_TEST_SEAMS=1` and `PI_TEST_LEGACY_PAIRING` set to the standard base64 `pairing` value of `apps/ios/PiUITests/Fixtures/sealed-notice.json`, so that before the core starts the app saves those bytes as its pairing in the app's own keychain group, where builds without the shared group saved it
- **THEN** within 20 seconds the debug label `test-pairing-group`, which shows the keychain group of the stored pairing, ends with `me.kirsteins.pi.shared`
- **AND** the app shows the thread list, not the pairing screen: the banner does not say "Not paired" and no "Pairing code" field shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --runtime 26.3 --only PiUITests/PairingTests/testOlderPairingMovesToTheSharedGroup`

### Requirement: The New thread field stays above the keyboard

While the user types in the New thread field and the field grows, the sheet SHALL scroll so that the whole field stays above the keyboard.

#### Scenario: The field grows above the keyboard while the user types many lines

- **WHEN** the demo runs on an iOS 26.3 simulator with the text size Accessibility Large, the user opens New thread, taps the field and types "line 1" to "line 10", each followed by a new line
- **THEN** after each line from the third to the ninth, the field's height on screen is greater than after the line before
- **AND** after the tenth line, the field's bottom edge is at or above the keyboard's top edge
- **Verified by:** `node apps/ios/scripts/ios.mjs test --runtime 26.3 --only PiUITests/DemoTests/testNewThreadFieldStaysAboveTheKeyboard`

## MODIFIED Requirements

### Requirement: The app is development-signed for team FN5YR78T7X with the App Attest entitlement

The `Pi` target (bundle id `me.kirsteins.pi`) and the `PiNotifications` extension target (bundle id `me.kirsteins.pi.notifications`) SHALL use automatic signing with team `FN5YR78T7X`. Both SHALL be entitled to the keychain group `$(AppIdentifierPrefix)me.kirsteins.pi.shared`. The app SHALL also hold the App Attest and push entitlements, `development` in Debug and `production` in Release. `PiUITests` SHALL have no team. Simulator builds SHALL stay signed to run locally with no team.

#### Scenario: Only the app target signs with the team and the App Attest entitlement

- **WHEN** `node apps/ios/scripts/ios.mjs signing` generates the project and reads the build settings of the three targets in Debug and Release, and the files `apps/ios/Pi/Pi.entitlements`, `apps/ios/Pi/PiRelease.entitlements` and `apps/ios/PiNotifications/PiNotifications.entitlements`
- **THEN** target `Pi` has `DEVELOPMENT_TEAM` `FN5YR78T7X`, `CODE_SIGN_STYLE` `Automatic` and `PRODUCT_BUNDLE_IDENTIFIER` `me.kirsteins.pi` in both configurations
- **AND** target `Pi` has `CODE_SIGN_ENTITLEMENTS` `Pi/Pi.entitlements` in Debug and `Pi/PiRelease.entitlements` in Release
- **AND** target `PiNotifications` has `DEVELOPMENT_TEAM` `FN5YR78T7X`, `CODE_SIGN_STYLE` `Automatic`, `PRODUCT_BUNDLE_IDENTIFIER` `me.kirsteins.pi.notifications` and `CODE_SIGN_ENTITLEMENTS` `PiNotifications/PiNotifications.entitlements` in both configurations
- **AND** `Pi.entitlements` holds exactly three keys: `com.apple.developer.devicecheck.appattest-environment` and `aps-environment`, both with the value `development`, and `keychain-access-groups` with the one value `$(AppIdentifierPrefix)me.kirsteins.pi.shared`; `PiRelease.entitlements` holds the same three keys with `production` instead of `development`
- **AND** `PiNotifications.entitlements` holds exactly one key, `keychain-access-groups`, with the one value `$(AppIdentifierPrefix)me.kirsteins.pi.shared`
- **AND** target `PiUITests` has an empty `DEVELOPMENT_TEAM` in both configurations
- **AND** the command exits 0, and it exits 1 when any of these differs
- **Verified by:** `node apps/ios/scripts/ios.mjs signing`
