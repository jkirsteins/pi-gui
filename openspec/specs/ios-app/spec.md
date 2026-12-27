# ios-app Specification

## Purpose

The iOS app in `apps/ios` lets a user follow and steer pi-gui desktop threads from an iPhone. It draws the view model of the Rust core and performs the core's effects, and it holds no business logic. This capability covers the app's build, guardrail and test commands, pairing, the connection banner, the thread list, the transcript, the composer and the end-to-end flow against a real desktop.

## Requirements

### Requirement: The app and its Rust core build and test from the command line

The repository SHALL have a SwiftUI app in `apps/ios` with bundle id `me.kirsteins.pi` that holds no business logic: it draws the core's view model and performs the core's effects. `node apps/ios/scripts/ios.mjs build` SHALL build the core and its Swift bindings, the app and its UI tests for the iOS simulator. `node apps/ios/scripts/ios.mjs test` SHALL run the UI tests on a new simulator, delete it afterwards even on failure, and fail when a test fails.

#### Scenario: One command builds the app with the core and its bindings

- **WHEN** `node apps/ios/scripts/ios.mjs build` runs
- **THEN** it deletes and regenerates `apps/ios/generated`, regenerates `apps/ios/Pi.xcodeproj`, and builds the app and the UI test bundle for the iOS simulator
- **AND** it exits non-zero unless the built app's `Info.plist` has the bundle id `me.kirsteins.pi` and a non-empty `NSCameraUsageDescription`
- **Verified by:** `node apps/ios/scripts/ios.mjs build`

### Requirement: Swift 6 with complete concurrency checking, and every warning fails the build

The app and UI test targets SHALL use the Swift 6 language mode, complete strict concurrency checking, and `SWIFT_TREAT_WARNINGS_AS_ERRORS` and `GCC_TREAT_WARNINGS_AS_ERRORS` in every configuration. The build command SHALL also fail when the compiler prints a warning for a Swift file of the app or the UI tests, because Swift does not turn every warning into an error.

#### Scenario: An injected warning fails the build

- **WHEN** `node apps/ios/scripts/ios.mjs guardrails` runs
- **THEN** `xcodebuild -showBuildSettings` reports `SWIFT_VERSION` 6.0, `SWIFT_STRICT_CONCURRENCY` complete, and `SWIFT_TREAT_WARNINGS_AS_ERRORS` and `GCC_TREAT_WARNINGS_AS_ERRORS` YES for the targets `Pi` and `PiUITests`, in the configurations Debug and Release
- **AND** in a copy of the project, three builds each with one probe file fail and name the probe file: an unused value in `Pi`, an unused value in `PiUITests`, and an `XCUIApplication()` made outside the main actor in `PiUITests`
- **AND** the same copy without a probe file builds
- **Verified by:** `node apps/ios/scripts/ios.mjs guardrails`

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

### Requirement: The app pairs with and follows a real desktop through a local relay

The app SHALL keep its credentials in the Keychain through the core's storage effect. It SHALL report foreground (scene phase active) to the core, and every network path update after the first to the core's `NetworkChanged` event. A debug build launched with `PI_TEST_SEAMS=1` SHALL show a "Simulate network change" button that feeds the same path update handler. Its socket effect SHALL report every close with the WebSocket close code, or 1006 when there is none.

#### Scenario: The simulator app pairs, follows a thread and reconnects

- **WHEN** a pi-gui desktop in e2e test mode, with the scripted model and a thread "Alpha", turns phone access on with a local relay, the test gets a pairing payload through the test hook, and the app on a new simulator gets the payload, types it into the "Pairing code" field and taps Pair
- **THEN** the desktop shows "Allow this phone?", and after the test clicks Allow the app shows the thread "Alpha" and the banner "Online"
- **WHEN** the app opens "Alpha" and sends "from my phone"
- **THEN** the desktop transcript of Alpha shows "from my phone" and "Scripted reply"
- **WHEN** the desktop quits and starts again with the same profile
- **THEN** the app's banner shows "Desktop offline" and then "Online" without pairing again, and the message "after restart" sent from the app shows in the new desktop's transcript of Alpha
- **WHEN** the app is terminated and launched again
- **THEN** it shows the thread "Alpha" and the banner "Online" without the "Pairing code" field, and the message "after relaunch" sent from the app shows in the desktop transcript
- **WHEN** the test stops the relay
- **THEN** the banner shows "Reconnecting (attempt 5)"; the app then goes to the background and comes back, and within 4 seconds the banner shows "Reconnecting (attempt 6)", which the backoff alone shows only 8 seconds or more after attempt 5
- **AND** the test then taps "Simulate network change" (the app runs with `PI_TEST_SEAMS=1`), and within 4 seconds the banner shows "Reconnecting (attempt 7)", which the backoff alone shows only 15 seconds or more after attempt 6
- **AND** the XCUITest run exits with code 0 and the simulator is deleted
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app pairs, follows a thread and reconnects"`

### Requirement: The cost of markdown rendering is recorded

`apps/ios/README.md` SHALL have a section `## Markdown cost` with a table that records the stripped iOS release core size before and after this change, the size added, and the first-render time of a 480-line TypeScript code block in a release build, with the date and machine of the measurement.

#### Scenario: The README records the size and time numbers

- **WHEN** the check reads `apps/ios/README.md`
- **THEN** it finds the section `## Markdown cost` with the rows `Stripped iOS core before`, `Stripped iOS core after` and `Added`, each with a positive number in MB, where `Added` equals after minus before within 0.01 MB
- **AND** the row `First render, 480-line TypeScript block` with a positive number in ms
- **AND** a line starting `Measured on` that names a date in the form YYYY-MM-DD
- **AND** the check exits non-zero when the section, a row, a number or the date is missing
- **Verified by:** `node --test apps/ios/scripts/markdown-cost.test.mjs`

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

### Requirement: The app answers a real desktop's card through a local relay and shows a lost race

A desktop in app test mode SHALL have the test hooks `holdPhoneCommands()`, `heldPhoneCommands(): number` and `releasePhoneCommands()`. While held, the desktop SHALL keep each `command` message from the phone in a queue and pass every other message on at once. Release SHALL pass the queued commands on in order and stop holding. The hooks SHALL NOT exist outside app test mode.

#### Scenario: The simulator app answers a card, loses a race to the desktop, and follows the needs-you mark

- **WHEN** a pi-gui desktop in e2e test mode has a thread "Alpha", a project tool that asks the choice named in its arguments with the context "We need one store." and logs each answer, and a scripted model that calls it with "Which database?" (Postgres, SQLite) after "start" and with "Which cache?" (Redis, None) after "again", and the app on a new simulator pairs through a local relay
- **AND** the window sends "start" in Alpha
- **THEN** the app's row "Alpha" shows "Needs you", and in Alpha the card bar shows "Which database?" with "Postgres", "SQLite" and "Dismiss", and the question shows "We need one store."
- **WHEN** the app taps "SQLite", types "keep it small" and taps Send
- **THEN** the tool's log holds "SQLite", the model gets the user message "keep it small", and the app's question shows the outcome "SQLite"
- **WHEN** the test holds phone commands, the window sends "again", the app taps "Redis" and Send, and once the desktop holds 1 command the window ticks "None" and sends, and the test releases the commands
- **THEN** the app shows "Answered on the desktop: None", its question for "Which cache?" shows the outcome "None", and the tool's log holds exactly "SQLite" and "None"
- **AND** back in the thread list the app's row "Alpha" does not show "Needs you"
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark"`

### Requirement: Screens do not overlap, clip or have small controls

On the pairing screen, the pairing screen with its error and the scanner, no element SHALL leave the window from left to right, no element outside a scroll view SHALL leave the window, and no two elements SHALL overlap. Every hittable button, text field, link and switch on these screens SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk the pairing screen, the pairing screen with the error for an empty code, and the scanner
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`

### Requirement: UI test runs reuse one simulator per worktree

`ios.mjs test` SHALL run the UI tests on one simulator named `pi-ios-test <repository root>`. It SHALL create that simulator when none is available, and boot it when it is not booted. Before each run it SHALL uninstall the app `me.kirsteins.pi` and reset the simulator's keychain. It SHALL NOT shut down or delete a simulator that answers. `ios.mjs prune-simulators` SHALL delete every `pi-ios-test /...` simulator whose folder no longer exists, and nothing else.

#### Scenario: A second run reuses the worktree's simulator and resets the app

- **WHEN** `ios.mjs test --no-build --only <test>` runs twice with a fake `xcrun` and a fake `xcodebuild` that pass, and the fake `xcrun` lists the devices it created
- **THEN** both runs exit 0
- **AND** the fake `xcrun` got exactly one `simctl create`, with the name `pi-ios-test <repository root>`, and no `simctl delete` and no `simctl shutdown`
- **AND** the fake creates the device shut down, as `simctl` does, so the first run boots it with `simctl boot <udid>` and `simctl bootstatus <udid> -b`, and the second run, which finds it booted, sends no `simctl boot`
- **AND** before each `xcodebuild` call the fake `xcrun` got `simctl uninstall <udid> me.kirsteins.pi` and `simctl keychain <udid> reset`
- **Verified by:** `node --test --test-name-pattern="a second run reuses the worktree simulator and resets the app" apps/ios/scripts/ios.test.mjs`

#### Scenario: Prune deletes only the simulators of removed worktrees

- **WHEN** the fake `xcrun` lists `pi-ios-test <existing folder>`, `pi-ios-test <missing folder>` and `iPhone 17`, and `ios.mjs prune-simulators` runs
- **THEN** it exits 0, and the fake `xcrun` got `simctl delete` only for the simulator of the missing folder
- **Verified by:** `node --test --test-name-pattern="prune deletes only the simulators of removed worktrees" apps/ios/scripts/ios.test.mjs`

### Requirement: Picked photos and files become attachments of the types the desktop accepts

The app SHALL turn every pick into an attachment in plain Swift code. A PNG, JPEG, GIF or WebP image SHALL keep its bytes and name. Any other image, such as HEIC, and every camera shot SHALL become a JPEG with the extension `.jpg`. Bytes that are not an image SHALL give no attachment. A picked file SHALL be read up to 25 MB and one byte, so a larger one never fills memory and the core refuses it. A picked file of an image type SHALL go the image way.

#### Scenario: Picks become attachments the desktop accepts

- **WHEN** the attachment reader gets a PNG named "a.png", a JPEG named "b.jpg", a GIF named "c.gif" and the WebP header bytes `RIFF` `00 00 00 00` `WEBP` named "d.webp", all made in the test
- **THEN** each becomes an image attachment with the same name and exactly the same bytes
- **WHEN** it gets an 8 by 6 HEIC image named "IMG_1.HEIC", made in the test with ImageIO
- **THEN** it becomes an image attachment named "IMG_1.jpg" whose bytes start with `FF D8 FF` and decode to an 8 by 6 image
- **WHEN** it gets the bytes "not an image" as an image
- **THEN** it gives no attachment
- **WHEN** it gets a 4 by 3 camera shot
- **THEN** it becomes an image attachment named "Photo.jpg" whose bytes start with `FF D8 FF`
- **WHEN** it reads the temporary files "notes.txt" of 10 bytes, "big.bin" of 26214500 bytes and "shot.heic" holding an 8 by 6 HEIC image
- **THEN** "notes.txt" becomes a file attachment with its 10 bytes, "big.bin" becomes a file attachment with exactly its first 26214401 bytes, and "shot.heic" becomes an image attachment named "shot.jpg" whose bytes start with `FF D8 FF`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/AttachmentReaderTests/testPicksBecomeAttachmentsTheDesktopAccepts`

### Requirement: The app installs on iPhone and iPad in every orientation

The `Pi` target SHALL set `TARGETED_DEVICE_FAMILY` to `"1,2"` in `apps/ios/project.yml`. The generated project SHALL target iPhone and iPad. The generated `Info.plist` SHALL list all four interface orientations, SHALL have `UILaunchScreen`, and SHALL NOT set `UIRequiresFullScreen` to true, so the app runs in iPad multitasking.

#### Scenario: The generated project targets iPhone and iPad with every orientation

- **WHEN** XcodeGen generates the project from a copy of `apps/ios`
- **THEN** `project.yml` sets `TARGETED_DEVICE_FAMILY: "1,2"` and every `TARGETED_DEVICE_FAMILY` in the generated `project.pbxproj`, including SDK-conditional ones such as `TARGETED_DEVICE_FAMILY[sdk=iphoneos*]`, is `1,2`
- **AND** the generated `Info.plist` lists portrait, portrait upside down, landscape left and landscape right, has `UILaunchScreen`, and does not set `UIRequiresFullScreen` to true
- **Verified by:** `node --test --test-name-pattern "device family" apps/ios/scripts/ipad-layout.test.mjs`

### Requirement: An iPad in regular width shows the thread list and the open thread side by side

The threads screen SHALL use a split layout only on an iPad in regular horizontal size class, and today's push navigation everywhere else. The layout SHALL follow the size class. In the split, the sidebar SHALL show the thread list and the detail SHALL show the open thread, with fresh state per thread, or a placeholder. A row tap SHALL send open-thread, except on the open thread's row, which keeps its unsent input. In the push layout, Back SHALL still send close-thread.

#### Scenario: The layout rule picks the split only for an iPad in regular width

- **WHEN** `RootLayout` is built for an iPad with a regular, a compact and no horizontal size class, and for an iPhone with a regular and a compact horizontal size class
- **THEN** it is `split` only for the iPad with the regular size class, and `stack` in the four other cases
- **Verified by:** `node --test --test-name-pattern "root layout" apps/ios/scripts/ipad-layout.test.mjs`

#### Scenario: The root view draws the split for split and keeps the stack and Back for stack

- **WHEN** the root view's source and the built app are checked
- **THEN** `RootView` reads the horizontal size class and the device idiom into `RootLayout`, draws the split for `.split` and the stack for `.stack`, draws a `NavigationSplitView` whose sidebar is `ThreadListView` and whose detail is the open thread's `ThreadScreen` keyed by the thread id, or a "Select a thread" placeholder when no thread is open, and keeps the `NavigationStack` whose dismissal sends `closeThread`
- **AND** `ThreadListView` sends `openThread` from one place only, and only when the tapped row is not the open thread
- **AND** commented-out code does not count for any of these checks
- **AND** the app builds for the simulator under the Swift 6 guardrails, and SwiftLint and swift-format find nothing
- **Verified by:** `node --test --test-name-pattern "root view" apps/ios/scripts/ipad-layout.test.mjs && node apps/ios/scripts/ios.mjs build && pnpm check:ios`

### Requirement: The app passes its push token and tapped notifications to the core

The app SHALL turn each APNs device token into the core event `pushToken` with the token as lowercase hex, and a tapped notification's `thread` value into the core event `notificationOpened`. Events that come before the core is attached SHALL wait and reach it in order once it is attached. This mapping SHALL live in `apps/ios/Pi/Shell/PushRouting.swift`, which imports only `Foundation` and `PiRemoteTypes`, so a focused test checks it without the permission prompt or APNs.

#### Scenario: A device token and a tap become core events, in order after attach

- **WHEN** `PushRouting.tokenEvent` gets the bytes `00 ab ff 10`, `PushRouting.tapEvent(userInfo:)` gets `{"aps": {...}, "thread": "w1:s1"}`, then a user info with no `thread`, then one whose `thread` is the number 5, and a `PushEventBuffer` gets the token event and the tap event before `attach` and one more tap event after it
- **THEN** the token event equals `Event.pushToken(token: "00abff10")`, the tap event equals `Event.notificationOpened(thread: "w1:s1")`, and the other two tap events are nil
- **AND** the attached sink receives the token event, the first tap event and the second tap event, in this order, and nothing before `attach`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testTokenAndTapBecomeCoreEventsInOrderAfterAttach`

### Requirement: The app asks for notification permission once it is paired, and registers only when allowed

`PushRegistrar` (`apps/ios/Pi/Shell/PushRouting.swift`) SHALL ask its notification center for permission once per launch, the first time the view shows the thread list, and never when the environment has `PI_TEST_SEAMS=1`. When permission is granted, it SHALL register for remote notifications. When it is refused, it SHALL NOT register.

#### Scenario: Permission is asked once when paired, and registration follows only a yes

- **WHEN** a `PushRegistrar` with a recording fake center that grants permission sees, in order, the pairing screen, the thread list, and the thread list again
- **THEN** the fake records exactly one permission request, after the second view, and then exactly one registration
- **WHEN** a `PushRegistrar` with a fake center that refuses sees the thread list
- **THEN** the fake records one permission request and no registration
- **WHEN** a `PushRegistrar` with the environment `PI_TEST_SEAMS=1` sees the thread list
- **THEN** the fake records no request and no registration
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testPermissionIsAskedOnceWhenPairedAndRegistrationFollowsOnlyAYes`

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

### Requirement: An existing pairing moves into the shared keychain group

The app SHALL keep the pairing in the keychain group it shares with the notification extension. When it loads a pairing that an older build saved in the app's own keychain group, it SHALL move the pairing into the shared group and stay paired, so the user does not pair again.

#### Scenario: A pairing saved by an older build moves into the shared group and the app stays paired

- **WHEN** a debug build launches on an iOS 26.3 simulator with `PI_TEST_SEAMS=1` and `PI_TEST_LEGACY_PAIRING` set to the standard base64 `pairing` value of `apps/ios/PiUITests/Fixtures/sealed-notice.json`, so that before the core starts the app saves those bytes as its pairing in the app's own keychain group, where builds without the shared group saved it
- **THEN** within 20 seconds the debug label `test-pairing-group`, which shows the keychain group of the stored pairing, ends with `me.kirsteins.pi.shared`
- **AND** the app shows the thread list, not the pairing screen: the banner does not say "Not paired" and no "Pairing code" field shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --runtime 26.3 --only PiUITests/PairingTests/testOlderPairingMovesToTheSharedGroup`

### Requirement: The iOS shell handles every effect of the core

The shell's effect switch in `CoreShell.perform` SHALL name every case of the core's `Effect`, including the new `Prefs` effect, and SHALL have no `default` case, so the app does not compile when a core effect has no handler. Because the `Prefs` handler uses `UserDefaults`, the app's privacy manifest `Pi/PrivacyInfo.xcprivacy` SHALL declare the API category `NSPrivacyAccessedAPICategoryUserDefaults` with the reason `CA92.1`, as App Store Connect requires.

#### Scenario: The app builds with a handler for every core effect and declares its UserDefaults use

- **WHEN** the iOS app and its core are built from the command line, with the Swift types generated from the core
- **THEN** the build succeeds, so `CoreShell.perform` has a case for `prefs` and for every other effect of the core
- **AND** `apps/ios/Pi/Shell/CoreShell.swift` has no `default:` in the switch of `perform`
- **AND** `apps/ios/Pi/PrivacyInfo.xcprivacy` lists, in `NSPrivacyAccessedAPITypes`, the type `NSPrivacyAccessedAPICategoryUserDefaults` with the reason `CA92.1`, and keeps its file timestamp entry
- **Verified by:** `node apps/ios/scripts/ios.mjs build && ! awk '/func perform\(_ effect: Effect/,/^    }$/' apps/ios/Pi/Shell/CoreShell.swift | grep -q 'default:' && node apps/ios/scripts/check-privacy-manifest.mjs`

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

### Requirement: The app asks for badge permission and lets a foreground push set the badge

The app SHALL ask for notification permission with the options alert, sound and badge (`PushRouting.authorizationOptions`). For a push that arrives while the app is in the foreground, `AppDelegate` SHALL implement `userNotificationCenter(_:willPresent:withCompletionHandler:)` and pass `PushRouting.foregroundPresentation`, which SHALL be exactly the badge option: the push sets the badge and shows no banner, list entry or sound.

#### Scenario: The permission includes the badge and a foreground push only sets the badge

- **WHEN** the test reads `PushRouting.authorizationOptions` and `PushRouting.foregroundPresentation`
- **THEN** the first equals `[.alert, .sound, .badge]` and the second equals `[.badge]`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testPermissionIncludesTheBadgeAndAForegroundPushOnlySetsTheBadge`

### Requirement: A silent push removes the notifications of the threads that stopped waiting

The app SHALL declare the background mode `remote-notification`. `AppDelegate` SHALL implement `application(_:didReceiveRemoteNotification:fetchCompletionHandler:)`; with a `done` list of thread ids it SHALL call `NotificationSweeper.dismiss(threads:)`, which removes exactly the delivered notifications whose `userInfo["thread"]` is in the list.

#### Scenario: The built app declares the background mode and dismiss removes only the listed threads

- **WHEN** the app is built, its built Info.plist is read, and a `NotificationSweeper` over a fake center with delivered notifications n1 (thread `w1:a`), n2 (`w1:b`), n3 (`w1:a`) and n4 (no thread) gets `dismiss(threads: ["w1:a","w1:c"])`
- **THEN** the build fails unless the built `UIBackgroundModes` contains `remote-notification`, and the fake center is asked to remove exactly n1 and n3
- **Verified by:** `node apps/ios/scripts/ios.mjs build && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/PushRoutingTests/testDismissRemovesOnlyTheListedThreads`

### Requirement: While the app is active, online and current, it removes the notifications of threads that do not wait

When `settled_threads` of the core's view is not nil, and again each time the app becomes active, the app SHALL call `NotificationSweeper.dismiss(threads:)` with it. A dismiss whose task was cancelled while it waited for the delivered notifications SHALL remove nothing.

#### Scenario: A cancelled dismiss removes nothing

- **WHEN** a `NotificationSweeper` over a fake center whose lookup of delivered notifications waits until the test releases it gets `dismiss(threads: ["w1:a"])` in a task, the test cancels that task and then releases the lookup, which returns n1 (thread `w1:a`)
- **THEN** the fake center is asked to remove nothing
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testCancelledDismissRemovesNothing`

### Requirement: The New thread sheet has a New project row that opens the New project form

When New project is possible, the New thread sheet SHALL show a "New project..." row after the last project, in the accent color with a folder-plus icon. Tapping it SHALL switch the sheet to the New project form and send `OpenNewProject`. The form SHALL have Location, Name with a "Creates" line, and "What do you want to build?". Create SHALL send `CreateProject`, the error SHALL show under the form, and the form SHALL keep its fields after a refusal. Details are in design.md, decision 5.

#### Scenario: The sheet's source has the New project row and the form wired to the core

- **WHEN** the app builds, and the check reads `apps/ios/Pi/Views/NewThreadSheet.swift`, `apps/ios/Pi/Views/NewProjectForm.swift` and `apps/ios/Pi/Theme/Theme.swift`
- **THEN** the build succeeds
- **AND** `Theme.Icon.newProject` is `"folder.badge.plus"`, and `NewThreadSheet.swift` draws a row with the text "New project..." and `Theme.Icon.newProject` in `Theme.Palette.accent`, after the `ForEach` over the projects and inside a check of `newProject.available`, and the row's tap sends `.openNewProject`
- **AND** `NewProjectForm.swift` has the texts "Location", "Name", "Creates " and "What do you want to build?", sends `.createProject(baseFolder:name:text:)`, and shows `newProject.error`
- **AND** `NewProjectForm.swift` never sets `name`, `text` or `baseFolder` to `""` or `nil` outside their `@State` declarations, so the fields keep their text after a refused Create
- **AND** the check fails for a copy of `NewThreadSheet.swift` without the row, for a copy of `NewProjectForm.swift` without the error text, and for a copy of `NewProjectForm.swift` that sets `name = ""` after sending `.createProject`
- **Verified by:** `node apps/ios/scripts/ios.mjs build && node --test --test-name-pattern "new project sheet" apps/ios/scripts/new-project-sheet.test.mjs`

### Requirement: UI test runs of one worktree take turns and replace a simulator that does not answer

Runs of `ios.mjs test` in one worktree SHALL take turns through a kernel file lock that the run and every process it starts hold. The lock SHALL be free only when the last of them ends, also when the run itself is killed. A silent `simctl` reset call SHALL make the run delete the simulator and use a new one, once. When the delete fails or the new one is silent too, the run SHALL fail with a clear error before any `xcodebuild` call. Details are in design.md, Decision 8.

#### Scenario: Parallel test runs of one worktree take turns, and a simulator that does not answer is replaced

- **WHEN** two `ios.mjs test --no-build --only <test>` runs start at the same time with one temporary `PI_IOS_TEST_LOCK` file, a fake `xcrun`, and a fake `xcodebuild` that passes after 2 seconds and records when it starts and ends
- **THEN** both runs exit 0, and the second `xcodebuild` starts after the first one ends
- **WHEN** a run is killed with SIGKILL while its `xcodebuild` runs, and a new run starts at once
- **THEN** the new run's `xcodebuild` starts only after the killed run's `xcodebuild` has ended, and the new run exits 0 within 10 seconds of that end
- **WHEN** `PI_IOS_SIMCTL_MS` is 1000, the fake `xcrun` hangs on `simctl uninstall` for the first simulator only, and a run starts
- **THEN** the fake `xcrun` got `simctl shutdown <udid>` and `simctl delete <udid>` for the first simulator and one more `simctl create`, `xcodebuild` ran on the new simulator, and the run exits 0
- **WHEN** the fake `xcrun` hangs on `simctl uninstall` for every simulator, and a run starts
- **THEN** the run exits non-zero, its error output contains "The new test simulator did not answer either.", and `xcodebuild` never ran
- **WHEN** the fake `xcrun` hangs on `simctl uninstall` for the first simulator and fails `simctl delete`, and a run starts
- **THEN** the run exits non-zero, its error output contains "Could not delete the test simulator FAKE-UDID", the fake `xcrun` got no second `simctl create`, and `xcodebuild` never ran
- **Verified by:** `node --test --test-reporter=tap --test-name-pattern="^parallel test runs of one worktree take turns and a simulator that does not answer is replaced$" apps/ios/scripts/ios.test.mjs | grep -Eq "^ok [0-9]+ - parallel test runs of one worktree take turns and a simulator that does not answer is replaced$"`

### Requirement: The window group content does not depend on the main actor

The closure that `PiApp.body` passes to `WindowGroup` SHALL not be isolated to the main actor, so SwiftUI may run it on any thread. Main-actor work SHALL run in view actions that SwiftUI calls on the main thread. Swift's runtime isolation checks SHALL stay on.

#### Scenario: The closure passed to WindowGroup carries no main-actor runtime check

- **WHEN** `node apps/ios/scripts/ios.mjs build` has built the app, and the test disassembles every object file of the `Pi` target with `xcrun objdump -d -r` and demangles the output with `xcrun swift-demangle --simplified`
- **THEN** at least one function of the app (not of `WindowGroup` itself) calls a `WindowGroup.init(` initializer
- **AND** the closures that those functions pass to it are found: every relocation target of those functions whose name contains `closure #`, `partial apply` or `thunk for` and that the scanned objects define, and, repeated, the same kind of targets of each found function; at least one found name contains `closure #`
- **AND** no found function refers to `swift_task_isCurrentExecutor` or `swift_task_reportUnexpectedExecutor`
- **AND** at least one function of the `Pi` target refers to `swift_task_isCurrentExecutor`, which shows that the scan sees the check
- **Verified by:** `node apps/ios/scripts/ios.mjs build && node --test apps/ios/scripts/scene-isolation.test.mjs`

### Requirement: Quiet marks are labelled with the wake time

The CI mark and the sleeping mark of a row or a pill SHALL be labelled by `QuietMarkText.label`, which gives the wake time as the local short time, with the date when it is not today.

#### Scenario: Quiet mark labels say when the thread wakes

- **WHEN** `QuietMarkText.label` gets the locale "en_GB", the time zone "UTC" and now "2026-12-24T09:00:00Z", for: `Sleeping` waking "2026-12-24T14:30:00.000Z"; `Sleeping` waking "2026-12-26T14:30:00.000Z"; `CiWaiting` waking "2026-12-24T14:30:00.000Z"; `CiWaiting` with no wake time; `CiWaitingRolledUp`; `SleepingRolledUp` waking "2026-12-24T14:30:00.000Z"; `Running`
- **THEN** the labels are, in order: "Sleeping - wakes 14:30"; "Sleeping - wakes 26 Dec at 14:30"; "Waiting for CI checks - next check 14:30"; "Waiting for CI checks"; "Waiting for CI checks in subthreads"; "Sleeping in subthreads - wakes 14:30"; nil
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/QuietMarkTextTests/testLabelsSayWhenTheThreadWakes`

### Requirement: The thread list shows the Merge queue section and approved lines, and the thread screen the thread's place

While the core's `merge_queue` has a lane, the thread list SHALL show a "Merge queue" section above the projects: one group per lane (label, activity, and when paused its pause text and Resume) and one row per task (title, step text, Leave queue). A row tap SHALL open its thread. A listed thread row with `merge_status` SHALL show it on a line under its title. A queued thread SHALL show its place above the composer with Leave queue.

#### Scenario: The simulator app shows the merge queue from a real desktop, opens a thread from it, leaves and resumes

- **WHEN** a desktop with phone access on a local relay, the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` has a plain thread "Alpha" and three task leads at stage monitor: "Task A" (PR #21 of acme/widgets into jk, whose branch lacks the base tip), "Task B" (PR #22 of acme/widgets into jk) and "Task D" (PR #24 of acme/tools into jk, whose branch holds the base tip); it starts with a saved `merge-queue.json` that holds the paused lane "acme/old into jk" with no tasks; the merge cards of A, B and D are answered "Merge, keep open" in that order; then the fake `gh` reports D's check run "lint" failed, and the desktop test runs merge queue passes until D is fixing CI; and the simulator app is paired with it
- **THEN** in the app, within 180 seconds, `merge-queue` exists above the first project header and holds `merge-lane-acme/widgets:jk` (label "acme/widgets into jk"), `merge-lane-acme/tools:jk` (label "acme/tools into jk") and `merge-lane-acme/old:jk` (label "acme/old into jk")
- **AND** `merge-lane-acme/widgets:jk-activity` has the label "Active"; in that lane A's row `merge-row-<A's id>` shows "Task A" and "Updating the branch" above B's row, which shows "Waiting for its turn"; D's row in the tools lane shows "Fixing CI"; and the old lane shows "Paused after 3 ejects in a row" and the button `merge-lane-acme/old:jk-resume`
- **AND** in the project list `thread-<A's id>-merge-status` has the label "Approved for merge - updating with base", B's "Approved for merge - 2 of 2 in queue" and D's "Approved for merge - fixing CI"; the top of A's line is at or below the bottom of `thread-<A's id>-title`; and `thread-<Alpha's id>-merge-status` does not exist
- **AND** after the user taps B's row in the Merge queue section, B's thread screen opens and shows `merge-queue-status` with "acme/widgets into jk" and "Approved for merge - 2 of 2 in queue", not "Head", and the button `merge-queue-leave` above the composer
- **AND** after the user taps `merge-queue-leave`, `merge-queue-status` no longer exists; after the user goes back, B's row in the section and `thread-<B's id>-merge-status` no longer exist, and A's and D's lines are unchanged
- **AND** after the user taps `merge-lane-acme/old:jk-resume`, `merge-lane-acme/old:jk` no longer exists
- **AND** on the desktop afterwards B's task state has no merge approval, B's transcript has one `merge-queue-left` message that contains "removed", the merge queue has no lane "acme/old into jk", and the XCUITest run ended with exit code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows the merge queue from a real desktop, opens a thread from it, leaves and resumes"`

### Requirement: The app opens a thread from its cache and keeps its last message in view

The iPhone thread screen SHALL have one view identity per thread and start its composer from the view's draft. While loading it SHALL show a mark (id `transcript-loading`) and no scroll view; while refreshing, a mark (id `transcript-refreshing`). After an open, resync, reconnect and return from the background, the last message SHALL be in view with no scroll. The hooks `delayPhoneSubscribes(ms)` and `resyncPhone()` exist only in app test mode.

#### Scenario: The simulator app opens a thread from its cache and keeps the last message in view

- **WHEN** a pi-gui desktop in e2e test mode has the thread "Alpha" with 8 exchanges whose scripted replies each hold a 60-line code block, the last ending with "ALPHA-END", and the thread "Bravo" with one reply ending with "BRAVO-END", and the app on a new simulator pairs through a local relay
- **AND** the app opens Alpha, types "phone draft", goes back, opens Bravo, sends "ready" and goes back
- **THEN** after each open, without any swipe on the transcript, "ALPHA-END" or "BRAVO-END" lies inside the transcript's visible frame within 10 seconds
- **WHEN** the desktop has received "ready", sets `delayPhoneSubscribes(5000)` and renames Bravo to "Go", and the app sees the row "Go" and opens Alpha
- **THEN** within 3 seconds of the tap, while the desktop still delays the `subscribe`, "ALPHA-END" lies inside the transcript's visible frame, the composer field shows "phone draft", and the mark `transcript-refreshing` shows
- **AND** typing " more" makes the composer field show "phone draft more"
- **WHEN** the app sends that text, the desktop receives it and sets the delay to 0, calls `resyncPhone()` and renames Alpha to "Alpha resynced", and the app's title shows "Alpha resynced"
- **THEN** the last scripted reply lies inside the transcript's visible frame, without any swipe, and the mark `transcript-refreshing` is gone
- **AND** the same holds after the desktop quits and starts again and the banner shows "Online" again, and after the app goes to the background for 5 seconds and comes back
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app opens a thread from its cache and keeps the last message in view"`

#### Scenario: A notification tap while another thread is open shows the tapped thread with its own draft

- **WHEN** a pi-gui desktop in e2e test mode has the thread "Alpha" with 8 exchanges whose scripted replies each hold a 60-line code block, the last ending with "ALPHA-END", and the thread "Bravo" with 8 such exchanges, and the app on a new iOS 26.3 simulator, launched without `PI_TEST_SEAMS`, pairs through a local relay and is allowed to send notifications
- **AND** the app opens Alpha, types "alpha draft", goes back, opens Bravo, types "bravo draft", swipes the transcript down 3 times, and goes to the background
- **AND** the desktop pushes a notification for Alpha every 5 seconds (`xcrun simctl push`, as in "a notification tap opens its thread from the background and from a cold launch"), and the app taps the banner
- **THEN** the app comes to the front with the title "Alpha" while the thread screen stays pushed (one Back button leads to the thread list)
- **AND** the composer field shows "alpha draft" and not "bravo draft"
- **AND** without any swipe, "ALPHA-END" lies inside the transcript's visible frame
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "a notification tap while another thread is open shows the tapped thread with its own draft"`
