# ios-app Specification

## Purpose

The iOS app in `apps/ios` lets a user follow and steer pi-gui desktop threads from an iPhone. It draws the view model of the Rust core and performs the core's effects, and it holds no business logic. This capability covers the app's build, guardrail and test commands, pairing, the connection banner, the thread list, the transcript, the composer and the end-to-end flow against a real desktop.

## Requirements

### Requirement: The app and its Rust core build and test from the command line

The repository SHALL have a SwiftUI app in `apps/ios` with bundle id `me.kirsteins.pi` that holds no business logic. `ios.mjs build` SHALL build the core, its Swift bindings, the app and its UI tests for the simulator. `ios.mjs test` SHALL run the UI tests and fail when a test fails. The app's `Info.plist` SHALL carry the 7-character git commit as `PiGitCommit` (design.md, decision 9).

#### Scenario: One command builds the app with the core and its bindings

- **WHEN** `node apps/ios/scripts/ios.mjs build` runs
- **THEN** it deletes and regenerates `apps/ios/generated`, regenerates `apps/ios/Pi.xcodeproj`, and builds the app and the UI test bundle for the iOS simulator
- **AND** it exits non-zero unless the built app's `Info.plist` has the bundle id `me.kirsteins.pi`, a non-empty `NSCameraUsageDescription`, and `PiGitCommit` equal to the first 7 characters of `git rev-parse HEAD`

### Requirement: Swift 6 with complete concurrency checking, and every warning fails the build

The app and UI test targets SHALL use the Swift 6 language mode, complete strict concurrency checking, and `SWIFT_TREAT_WARNINGS_AS_ERRORS` and `GCC_TREAT_WARNINGS_AS_ERRORS` in every configuration. The build command SHALL also fail when the compiler prints a warning for a Swift file of the app or the UI tests, because Swift does not turn every warning into an error.

#### Scenario: An injected warning fails the build

- **WHEN** `node apps/ios/scripts/ios.mjs guardrails` runs
- **THEN** `xcodebuild -showBuildSettings` reports `SWIFT_VERSION` 6.0, `SWIFT_STRICT_CONCURRENCY` complete, and `SWIFT_TREAT_WARNINGS_AS_ERRORS` and `GCC_TREAT_WARNINGS_AS_ERRORS` YES for the targets `Pi` and `PiUITests`, in the configurations Debug and Release
- **AND** in a copy of the project, three builds each with one probe file fail and name the probe file: an unused value in `Pi`, an unused value in `PiUITests`, and an `XCUIApplication()` made outside the main actor in `PiUITests`
- **AND** the same copy without a probe file builds

### Requirement: The user pairs by pasting or scanning the desktop's code

With no stored pairing the app SHALL show the pairing screen: a "Pairing code" field, a Pair button and a "Scan QR code" button. Pair SHALL send the field's text to the core's `Pair` event. The scanner SHALL send the first QR code it reads to the same event and close. A debug build SHALL take the scanner's result from the launch environment variable `PI_TEST_SCAN_RESULT` when it is set, instead of the camera. The pairing screen SHALL show the core's pairing error.

#### Scenario: Paste and scan both feed the pairing, and a bad code shows an error

- **WHEN** the app starts on a new simulator
- **THEN** it shows the banner "Not paired", the "Pairing code" field and the buttons Pair and "Scan QR code"
- **WHEN** the user types `not a code` into the field and taps Pair
- **THEN** the screen shows "This is not a pairing code from the desktop app." and still shows the "Pairing code" field
- **WHEN** the app starts again with `PI_TEST_SCAN_RESULT` set to `still not a code`, and the user taps "Scan QR code"
- **THEN** the scanner closes and the screen shows "This is not a pairing code from the desktop app."

### Requirement: The app pairs with and follows a real desktop through a local relay

The app SHALL keep its credentials in the Keychain. It SHALL report foreground and every network path update after the first to the core. A debug build with `PI_TEST_SEAMS=1` SHALL show a "Simulate network change" button that does the same. Its socket effect SHALL report every close once, with the WebSocket close code or 1006, and a failed send as a close. The composer SHALL accept text while the view is stale. The transcript SHALL end with the waiting messages, with label and Cancel.

#### Scenario: The simulator app pairs, follows a thread and reconnects

- **WHEN** a pi-gui desktop in e2e test mode, with the scripted model and a thread "Alpha", turns phone access on with a local relay, the test gets a pairing payload through the test hook, and the app on a new simulator gets the payload, types it into the "Pairing code" field and taps Pair
- **THEN** the desktop shows "Allow this phone?", and after the test clicks Allow the app shows the thread "Alpha" and the status "Online" (the list's subtitle, or the banner when it shows)
- **WHEN** the app opens "Alpha" and sends "from my phone"
- **THEN** the desktop transcript of Alpha shows "from my phone" and "Scripted reply"
- **WHEN** the desktop quits, and the app's banner shows "Desktop offline"
- **THEN** the app sends "cancel me" and "while offline", both show at the end of the transcript with "Sends when connected", and after a tap on Cancel "cancel me" is gone
- **WHEN** the desktop starts again with the same profile
- **THEN** the banner shows "Online" without pairing again, "Sends when connected" is gone, and the new desktop's transcript of Alpha shows "while offline" once and never "cancel me"
- **WHEN** the app is terminated and launched again
- **THEN** it shows the thread "Alpha" and the status "Online" without the "Pairing code" field, and the message "after relaunch" sent from the app shows in the desktop transcript
- **WHEN** the test stops the relay
- **THEN** the banner shows "Reconnecting (attempt 5)"; the app then goes to the background and comes back, and within 4 seconds the banner shows "Reconnecting (attempt 6)", which the backoff alone shows only 8 seconds or more after attempt 5
- **AND** the test then taps "Simulate network change" (the app runs with `PI_TEST_SEAMS=1`), and within 4 seconds the banner shows "Reconnecting (attempt 7)", which the backoff alone shows only 15 seconds or more after attempt 6
- **AND** the XCUITest run exits with code 0 and the simulator is deleted

#### Scenario: A failed send is reported as one close

- **WHEN** the app's socket code is connected to a local WebSocket server in the test, its send function is replaced by one that completes with an error, and the core's effect sends, in two runs, a text and a binary frame
- **THEN** the reported events are opened and then closed with code 1006, and the server sees the connection end
- **WHEN** the server then drops the connection, so that the pending `receive` fails too
- **THEN** nothing more is reported
- **WHEN**, separately, with the real send function, the server closes with code 4409 while the app sends text frames
- **THEN** the events are opened and then closed once, with code 4409

### Requirement: The cost of markdown rendering is recorded

`apps/ios/README.md` SHALL have a section `## Markdown cost` with a table that records the stripped iOS release core size before and after this change, the size added, and the first-render time of a 480-line TypeScript code block in a release build, with the date and machine of the measurement.

#### Scenario: The README records the size and time numbers

- **WHEN** the check reads `apps/ios/README.md`
- **THEN** it finds the section `## Markdown cost` with the rows `Stripped iOS core before`, `Stripped iOS core after` and `Added`, each with a positive number in MB, where `Added` equals after minus before within 0.01 MB
- **AND** the row `First render, 480-line TypeScript block` with a positive number in ms
- **AND** a line starting `Measured on` that names a date in the form YYYY-MM-DD
- **AND** the check exits non-zero when the section, a row, a number or the date is missing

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

### Requirement: Screens do not overlap, clip or have small controls

On the pairing screen, the pairing screen with its error, the scanner, and, for a paired phone whose desktop is unreachable, the thread list and Settings, no element SHALL leave the window sideways, none outside a scroll view SHALL leave it, and no two SHALL overlap. Two elements inside the same navigation bar or tab bar are drawn by the system and are not compared. Every hittable control on these screens SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk the pairing screen, the pairing screen with the error for an empty code, and the scanner, and then, launched with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`, the thread list and the Settings tab
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high, including the tab bar buttons, `settings-open-ios-settings` and `settings-unpair`

### Requirement: UI test runs reuse one simulator per worktree

`ios.mjs test` SHALL run the UI tests on one simulator named `pi-ios-test <repository root>`. It SHALL create that simulator when none is available, and boot it when it is not booted. Before each run it SHALL uninstall the app `me.kirsteins.pi` and reset the simulator's keychain. It SHALL NOT shut down or delete a simulator that answers. `ios.mjs prune-simulators` SHALL delete every `pi-ios-test /...` and `pi-ios-test@<variant> /...` simulator whose folder no longer exists, and nothing else. Every `ios.mjs test` run SHALL do the same before it builds or tests, so the simulators of a removed worktree go with the next test run of any worktree; a simulator it cannot delete SHALL NOT fail the run. `--ipad` SHALL use `pi-ios-test@ipad <repository root>` (an iPad type) and, without `--only`, run only the iPad test.

#### Scenario: A second run reuses the worktree's simulator and resets the app

- **WHEN** `ios.mjs test --no-build --only <test>` runs twice with a fake `xcrun` and a fake `xcodebuild` that pass, and the fake `xcrun` lists the devices it created
- **THEN** both runs exit 0
- **AND** the fake `xcrun` got exactly one `simctl create`, with the name `pi-ios-test <repository root>`, and no `simctl delete` and no `simctl shutdown`
- **AND** the fake creates the device shut down, as `simctl` does, so the first run boots it with `simctl boot <udid>` and `simctl bootstatus <udid> -b`, and the second run, which finds it booted, sends no `simctl boot`
- **AND** before each `xcodebuild` call the fake `xcrun` got `simctl uninstall <udid> me.kirsteins.pi` and `simctl keychain <udid> reset`

#### Scenario: Prune deletes only the simulators of removed worktrees

- **WHEN** the fake `xcrun` lists `pi-ios-test <existing folder>`, `pi-ios-test <missing folder>` and `iPhone 17`, and `ios.mjs prune-simulators` runs
- **THEN** it exits 0, and the fake `xcrun` got `simctl delete` only for the simulator of the missing folder

#### Scenario: --ipad runs on the worktree's iPad simulator

- **WHEN** `ios.mjs test --ipad --no-build --only <test>` runs with the fake `xcrun`, whose runtime lists an iPhone device type before an iPad device type, and the fake `xcodebuild`
- **THEN** it exits 0, the fake `xcrun` got one `simctl create` with the name `pi-ios-test@ipad <repository root>` and the iPad device type, and `xcodebuild` got the destination `id=<that udid>`
- **WHEN** `ios.mjs test --ipad --no-build` runs with the same fakes and no `--only`
- **THEN** it exits 0, and `xcodebuild` got exactly one `-only-testing:` argument, `-only-testing:PiUITests/GlassTests/testTabsAndSplitOnIPad`, and no `-skip-testing:` argument
- **AND** on a platform without `/usr/bin/lockf` this test is skipped, like the other tests that start a test run

#### Scenario: A test run first deletes the simulators of removed worktrees

- **WHEN** the fake `xcrun` lists `pi-ios-test <missing folder>`, `pi-ios-test@26.3 <missing folder>`, `pi-ios-test@ipad <missing folder>` and `iPhone 17`, and `ios.mjs test --no-build --only <one test>` runs
- **THEN** it exits 0, the fake `xcrun` got `simctl delete` for exactly the three simulators of the missing folder, and the last of them came before the first `xcodebuild` call
- **AND** when the fake `xcrun` fails every `simctl delete`, the run still exits 0 and runs `xcodebuild`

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

### Requirement: The app installs on iPhone and iPad in every orientation

The `Pi` target SHALL set `TARGETED_DEVICE_FAMILY` to `"1,2"` in `apps/ios/project.yml`. The generated project SHALL target iPhone and iPad. The generated `Info.plist` SHALL list all four interface orientations, SHALL have `UILaunchScreen`, and SHALL NOT set `UIRequiresFullScreen` to true, so the app runs in iPad multitasking.

#### Scenario: The generated project targets iPhone and iPad with every orientation

- **WHEN** XcodeGen generates the project from a copy of `apps/ios`
- **THEN** `project.yml` sets `TARGETED_DEVICE_FAMILY: "1,2"` and every `TARGETED_DEVICE_FAMILY` in the generated `project.pbxproj`, including SDK-conditional ones such as `TARGETED_DEVICE_FAMILY[sdk=iphoneos*]`, is `1,2`
- **AND** the generated `Info.plist` lists portrait, portrait upside down, landscape left and landscape right, has `UILaunchScreen`, and does not set `UIRequiresFullScreen` to true

### Requirement: An iPad in regular width shows the thread list and the open thread side by side

The Threads tab SHALL use a split layout only on an iPad in regular horizontal size class, and today's push navigation everywhere else. The layout SHALL follow the size class. In the split, the sidebar SHALL show the thread list and the detail SHALL show the open thread, with fresh state per thread, or a placeholder. A row tap SHALL send open-thread, except on the open thread's row, which keeps its unsent input. In the push layout, Back SHALL still send close-thread.

#### Scenario: The layout rule picks the split only for an iPad in regular width

- **WHEN** `RootLayout` is built for an iPad with a regular, a compact and no horizontal size class, and for an iPhone with a regular and a compact horizontal size class
- **THEN** it is `split` only for the iPad with the regular size class, and `stack` in the four other cases

#### Scenario: The root view draws the split for split and keeps the stack and Back for stack

- **WHEN** the root view's source and the built app are checked
- **THEN** `RootView` reads the horizontal size class and the device idiom into `RootLayout`, and inside the Threads tab draws the split for `.split` and the stack for `.stack`
- **AND** it draws a `NavigationSplitView` whose sidebar is `ThreadListView` and whose detail is the open thread's `ThreadScreen` keyed by the thread id, or a "Select a thread" placeholder when no thread is open, and keeps the `NavigationStack` whose dismissal sends `closeThread`
- **AND** `ThreadListView` sends `openThread` from one place only, and only when the tapped row is not the open thread
- **AND** commented-out code does not count for any of these checks
- **AND** the app builds for the simulator under the Swift 6 guardrails, and SwiftLint and swift-format find nothing

### Requirement: The app passes its push token and tapped notifications to the core

The app SHALL turn each APNs device token into the core event `pushToken` with the token as lowercase hex, and a tapped notification's `thread` value into the core event `notificationOpened`. Events that come before the core is attached SHALL wait and reach it in order once it is attached. This mapping SHALL live in `apps/ios/Pi/Shell/PushRouting.swift`, which imports only `Foundation` and `PiRemoteTypes`, so a focused test checks it without the permission prompt or APNs.

#### Scenario: A device token and a tap become core events, in order after attach

- **WHEN** `PushRouting.tokenEvent` gets the bytes `00 ab ff 10`, `PushRouting.tapEvent(userInfo:)` gets `{"aps": {...}, "thread": "w1:s1"}`, then a user info with no `thread`, then one whose `thread` is the number 5, and a `PushEventBuffer` gets the token event and the tap event before `attach` and one more tap event after it
- **THEN** the token event equals `Event.pushToken(token: "00abff10")`, the tap event equals `Event.notificationOpened(thread: "w1:s1")`, and the other two tap events are nil
- **AND** the attached sink receives the token event, the first tap event and the second tap event, in this order, and nothing before `attach`

### Requirement: The app asks for notification permission once it is paired, and registers only when allowed

`PushRegistrar` (`apps/ios/Pi/Shell/PushRouting.swift`) SHALL ask its notification center for permission once per launch, the first time the view shows the thread list, and never when the environment has `PI_TEST_SEAMS=1`. When permission is granted, it SHALL register for remote notifications. When it is refused, it SHALL NOT register.

#### Scenario: Permission is asked once when paired, and registration follows only a yes

- **WHEN** a `PushRegistrar` with a recording fake center that grants permission sees, in order, the pairing screen, the thread list, and the thread list again
- **THEN** the fake records exactly one permission request, after the second view, and then exactly one registration
- **WHEN** a `PushRegistrar` with a fake center that refuses sees the thread list
- **THEN** the fake records one permission request and no registration
- **WHEN** a `PushRegistrar` with the environment `PI_TEST_SEAMS=1` sees the thread list
- **THEN** the fake records no request and no registration

### Requirement: A tapped notification opens its thread and the app keeps running

When the user taps a notification for a thread, the app SHALL open that thread and SHALL keep running, both when the app was in the background and when it was not running. Every notification tap SHALL select the Threads tab, also when its thread is already open.

#### Scenario: A tap opens its thread from the background and from a cold launch

- **WHEN** the desktop end-to-end harness pairs the app on an iOS 26.3 simulator with a desktop that has the thread "Alpha", the app shows Alpha and asks for notification permission, and the test allows it
- **AND** from then on the harness sends the simulator, every 5 seconds with `xcrun simctl push`, the payload `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default","mutable-content":1},"thread":"<Alpha's thread id>"}`
- **AND** the test taps the tab bar button "Settings", waits for `settings-connection`, sends the app to the background and taps the next banner
- **THEN** the app comes to the front, the tab bar button "Threads" is selected, and the thread screen titled "Alpha" shows with a hittable navigation bar, and 3 seconds later it still runs in the foreground
- **WHEN** the test ends the app and taps the next banner
- **THEN** the app starts, shows the thread screen titled "Alpha", and 3 seconds later it still runs in the foreground

#### Scenario: A tap selects Threads even when its thread is already open

- **WHEN** `PushRouting.opensThread` gets the event of `PushRouting.tapEvent(userInfo: ["thread": "w1:s1"])`, the push token event, and `.foreground`
- **THEN** it is true only for the tap event
- **AND** `CoreShell.send` adds one to its published `threadOpens` counter after it sends an event for which `PushRouting.opensThread` is true, and `RootView` selects the Threads tab through its tab binding on every change of `core.threadOpens`, so the same thread ID opened twice still selects Threads
- **AND** `RootView` has no `.onChange(of: core.view.thread?.id)` observer

### Requirement: The notification extension shows the thread title and the reason

The app SHALL ship a Notification Service Extension that reads the stored pairing from a keychain group it shares with the app. For a push whose `sealed` notice opens for its `thread`, the extension SHALL show the notice's title and body. Otherwise it SHALL leave the generic body and no title. It SHALL never change the push's `thread` value, so a tap opens the thread either way.

#### Scenario: A sealed notice from the desktop shows its title and reason

- **WHEN** the extension's content step gets a notification content with no title, the body "A thread needs your attention.", and the `thread` and `sealed` values of the fixture `apps/ios/PiUITests/Fixtures/sealed-notice.json`, together with that fixture's stored pairing bytes
- **THEN** the content it returns has the title "Fix login" and the body "Approve the design?", and its `thread` value is unchanged

#### Scenario: A notice that does not open keeps the generic text

- **WHEN** the extension's content step gets the same content as above, but in turn: without `sealed`; with one character of `sealed` changed; with `thread` set to another thread id; with no stored pairing; with stored pairing bytes that are not JSON; and with the stored pairing of another phone key
- **THEN** each content it returns has an empty title and the body "A thread needs your attention.", and its `thread` value is unchanged

### Requirement: An existing pairing moves into the shared keychain group

The app SHALL keep the pairing in the keychain group it shares with the notification extension. When it loads a pairing that an older build saved in the app's own keychain group, it SHALL move the pairing into the shared group and stay paired, so the user does not pair again.

#### Scenario: A pairing saved by an older build moves into the shared group and the app stays paired

- **WHEN** a debug build launches on an iOS 26.3 simulator with `PI_TEST_SEAMS=1` and `PI_TEST_LEGACY_PAIRING` set to the standard base64 `pairing` value of `apps/ios/PiUITests/Fixtures/sealed-notice.json`, so that before the core starts the app saves those bytes as its pairing in the app's own keychain group, where builds without the shared group saved it
- **THEN** within 20 seconds the debug label `test-pairing-group`, which shows the keychain group of the stored pairing, ends with `me.kirsteins.pi.shared`
- **AND** the app shows the thread list, not the pairing screen: the banner does not say "Not paired" and no "Pairing code" field shows

### Requirement: The iOS shell handles every effect of the core

The shell's effect switch in `CoreShell.perform` SHALL name every case of the core's `Effect`, including the new `Prefs` effect, and SHALL have no `default` case, so the app does not compile when a core effect has no handler. Because the `Prefs` handler uses `UserDefaults`, the app's privacy manifest `Pi/PrivacyInfo.xcprivacy` SHALL declare the API category `NSPrivacyAccessedAPICategoryUserDefaults` with the reason `CA92.1`, as App Store Connect requires.

#### Scenario: The app builds with a handler for every core effect and declares its UserDefaults use

- **WHEN** the iOS app and its core are built from the command line, with the Swift types generated from the core
- **THEN** the build succeeds, so `CoreShell.perform` has a case for `prefs` and for every other effect of the core
- **AND** `apps/ios/Pi/Shell/CoreShell.swift` has no `default:` in the switch of `perform`
- **AND** `apps/ios/Pi/PrivacyInfo.xcprivacy` lists, in `NSPrivacyAccessedAPITypes`, the type `NSPrivacyAccessedAPICategoryUserDefaults` with the reason `CA92.1`, and keeps its file timestamp entry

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

### Requirement: The app asks for badge permission and lets a foreground push set the badge

The app SHALL ask for notification permission with the options alert, sound and badge (`PushRouting.authorizationOptions`). For a push that arrives while the app is in the foreground, `AppDelegate` SHALL implement `userNotificationCenter(_:willPresent:withCompletionHandler:)` and pass `PushRouting.foregroundPresentation`, which SHALL be exactly the badge option: the push sets the badge and shows no banner, list entry or sound.

#### Scenario: The permission includes the badge and a foreground push only sets the badge

- **WHEN** the test reads `PushRouting.authorizationOptions` and `PushRouting.foregroundPresentation`
- **THEN** the first equals `[.alert, .sound, .badge]` and the second equals `[.badge]`

### Requirement: A silent push removes the notifications of the threads that stopped waiting

The app SHALL declare the background mode `remote-notification`. `AppDelegate` SHALL implement `application(_:didReceiveRemoteNotification:fetchCompletionHandler:)`; with a `done` list of thread ids it SHALL call `NotificationSweeper.dismiss(threads:)`, which removes exactly the delivered notifications whose `userInfo["thread"]` is in the list.

#### Scenario: The built app declares the background mode and dismiss removes only the listed threads

- **WHEN** the app is built, its built Info.plist is read, and a `NotificationSweeper` over a fake center with delivered notifications n1 (thread `w1:a`), n2 (`w1:b`), n3 (`w1:a`) and n4 (no thread) gets `dismiss(threads: ["w1:a","w1:c"])`
- **THEN** the build fails unless the built `UIBackgroundModes` contains `remote-notification`, and the fake center is asked to remove exactly n1 and n3

### Requirement: While the app is active, online and current, it removes the notifications of threads that do not wait

When `settled_threads` of the core's view is not nil, and again each time the app becomes active, the app SHALL call `NotificationSweeper.dismiss(threads:)` with it. A dismiss whose task was cancelled while it waited for the delivered notifications SHALL remove nothing.

#### Scenario: A cancelled dismiss removes nothing

- **WHEN** a `NotificationSweeper` over a fake center whose lookup of delivered notifications waits until the test releases it gets `dismiss(threads: ["w1:a"])` in a task, the test cancels that task and then releases the lookup, which returns n1 (thread `w1:a`)
- **THEN** the fake center is asked to remove nothing

### Requirement: The New thread sheet has a New project row that opens the New project form

When New project is possible, the project menu of the New thread sheet SHALL end with the entry "New project..." with a folder-plus icon. Tapping it SHALL switch the sheet to the New project form and send `OpenNewProject`. The form SHALL have Location, Name with a "Creates" line, and "What do you want to build?". Create SHALL send `CreateProject`, the error SHALL show under the form, and the form SHALL keep its fields after a refusal.

#### Scenario: The sheet's source has the New project row and the form wired to the core

- **WHEN** the app builds, and the check reads `apps/ios/Pi/Views/NewThreadSheet.swift`, `apps/ios/Pi/Views/NewProjectForm.swift` and `apps/ios/Pi/Theme/Theme.swift`
- **THEN** the build succeeds
- **AND** `Theme.Icon.newProject` is `"folder.badge.plus"`, and `NewThreadSheet.swift` has a menu entry with the text "New project..." and `Theme.Icon.newProject`, inside a check of `newProject.available`, and the entry's tap sends `.openNewProject`
- **AND** `NewProjectForm.swift` has the texts "Location", "Name", "Creates " and "What do you want to build?", sends `.createProject(baseFolder:name:text:)`, and shows `newProject.error`
- **AND** `NewProjectForm.swift` never sets `name`, `text` or `baseFolder` to `""` or `nil` outside their `@State` declarations, so the fields keep their text after a refused Create
- **AND** the check ignores comments, and fails for a copy of `NewThreadSheet.swift` without the entry, with the entry outside the check or with the send of `.openNewProject` commented out, for a copy of `NewProjectForm.swift` without the error text, and for a copy of `NewProjectForm.swift` that sets `name = ""` after sending `.createProject`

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

### Requirement: The window group content does not depend on the main actor

The closure that `PiApp.body` passes to `WindowGroup` SHALL not be isolated to the main actor, so SwiftUI may run it on any thread. Main-actor work SHALL run in view actions that SwiftUI calls on the main thread. Swift's runtime isolation checks SHALL stay on.

#### Scenario: The closure passed to WindowGroup carries no main-actor runtime check

- **WHEN** `node apps/ios/scripts/ios.mjs build` has built the app, and the test disassembles every object file of the `Pi` target with `xcrun objdump -d -r` and demangles the output with `xcrun swift-demangle --simplified`
- **THEN** at least one function of the app (not of `WindowGroup` itself) calls a `WindowGroup.init(` initializer
- **AND** the closures that those functions pass to it are found: every relocation target of those functions whose name contains `closure #`, `partial apply` or `thunk for` and that the scanned objects define, and, repeated, the same kind of targets of each found function; at least one found name contains `closure #`
- **AND** no found function refers to `swift_task_isCurrentExecutor` or `swift_task_reportUnexpectedExecutor`
- **AND** at least one function of the `Pi` target refers to `swift_task_isCurrentExecutor`, which shows that the scan sees the check

### Requirement: Quiet marks are labelled with the wake time

The CI mark and the sleeping mark of a row or a pill SHALL be labelled by `QuietMarkText.label`, which gives the wake time as the local short time, with the date when it is not today.

#### Scenario: Quiet mark labels say when the thread wakes

- **WHEN** `QuietMarkText.label` gets the locale "en_GB", the time zone "UTC" and now "2026-12-24T09:00:00Z", for: `Sleeping` waking "2026-12-24T14:30:00.000Z"; `Sleeping` waking "2026-12-26T14:30:00.000Z"; `CiWaiting` waking "2026-12-24T14:30:00.000Z"; `CiWaiting` with no wake time; `CiWaitingRolledUp`; `SleepingRolledUp` waking "2026-12-24T14:30:00.000Z"; `Running`
- **THEN** the labels are, in order: "Sleeping - wakes 14:30"; "Sleeping - wakes 26 Dec at 14:30"; "Waiting for CI checks - next check 14:30"; "Waiting for CI checks"; "Waiting for CI checks in subthreads"; "Sleeping in subthreads - wakes 14:30"; nil

### Requirement: The thread list shows the Merge queue section and approved lines, and the thread screen the thread's place

The thread list SHALL always show one "Merge queue" row (`merge-queue-toggle`) above the projects, closed at first. After the title the row SHALL show the chips of the core's `merge_queue_row.chips`, as they come, with no filter and no order of its own (`merge-queue-chip-paused`, `merge-queue-chip-merging`, `merge-queue-chip-waiting`, `merge-queue-chip-fixing`). A chip SHALL be a symbol and the number, with no word: paused and fixing in the warning color, merging in the accent color, waiting muted. When the list is empty the row SHALL show `summary_text` in place of the chips (`merge-queue-empty`). When the title and the chips do not fit one line, the chips SHALL go under the title. The row's accessibility label SHALL be "Merge queue, <summary_text>". A tap SHALL send `ToggleMergeQueue`. While the row is open, the section SHALL also show one group per lane (`merge-lane-<id>`): the lane's label as a small header above its tasks, and when the lane is paused its pause text and Resume under the header. The group SHALL NOT show the lane's activity as text; its accessibility value SHALL be "Active", "Waiting" or "Paused". The tasks of a lane SHALL show as the rows of one card (`merge-row-<thread>`), each with the symbol and color of the chip of the task's `kind`, then its title and its step text. A row tap SHALL open its thread. A row SHALL have no Leave queue button: it SHALL offer Leave queue in its context menu, disabled when `can_leave` is false, and as an accessibility action when `can_leave` is true. `merge_queue_error` SHALL show under the row, open or closed. A listed thread row with `merge_status` SHALL show it on a line under its title. A row with `queue_mark` SHALL show the mark's text inside its stage badge. A queued thread SHALL show its place above the composer with Leave queue.

#### Scenario: The simulator app shows the merge queue from a real desktop, opens a thread from it, leaves and resumes

- **WHEN** a desktop with phone access on a local relay, the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` has a plain thread "Alpha" and three task leads at stage monitor: "Task A" (PR #21 of acme/widgets into jk, whose branch lacks the base tip), "Task B" (PR #22 of acme/widgets into jk) and "Task D" (PR #24 of acme/tools into jk, whose branch holds the base tip); it starts with a saved `merge-queue.json` that holds the paused lane "acme/old into jk" with no tasks; the merge cards of A, B and D are answered "Merge, keep open" in that order; then the fake `gh` reports D's check run "lint" failed, and the desktop test runs merge queue passes until D is fixing CI; and the simulator app is paired with it
- **THEN** in the app, within 180 seconds, `merge-queue` exists above the first project header; `merge-queue-toggle` has the label "Merge queue, Lane paused, 1 merging, 1 waiting, 1 fixing" and the value "collapsed"; and `merge-lane-acme/widgets:jk` does not exist
- **AND** the chips `merge-queue-chip-paused`, `merge-queue-chip-merging`, `merge-queue-chip-waiting` and `merge-queue-chip-fixing` each have the label "1", lie in that order from left to right inside the window, and neither `merge-queue-empty` nor a text "1 merging" shows in the row
- **AND** after the user taps `merge-queue-toggle`, it has the value "expanded", and the section holds `merge-lane-acme/widgets:jk` (label "acme/widgets into jk"), `merge-lane-acme/tools:jk` (label "acme/tools into jk") and `merge-lane-acme/old:jk` (label "acme/old into jk")
- **AND** `merge-lane-acme/widgets:jk` has the accessibility value "Active"; in that lane A's row `merge-row-<A's id>` shows "Task A" and "Updating the branch" above B's row, which shows "Waiting for its turn"; D's row in the tools lane shows "Fixing CI"; and the old lane shows "Paused after 3 ejects in a row" and the button `merge-lane-acme/old:jk-resume`
- **AND** in the project list `thread-<A's id>-merge-status` has the label "Approved for merge - updating with base", B's "Approved for merge - 2 of 2 in queue" and D's "Approved for merge - fixing CI"; the top of A's line is at or below the bottom of `thread-<A's id>-title`; and `thread-<Alpha's id>-merge-status` does not exist
- **AND** `thread-<A's id>-stage` has the label "Queued"; `thread-<A's id>-queue-mark` has the label "Head", B's "2" and D's "Fixing"; and `thread-<Alpha's id>-queue-mark` does not exist
- **AND** after the user taps B's row in the Merge queue section, B's thread screen opens and shows `merge-queue-status` with "acme/widgets into jk" and "Approved for merge - 2 of 2 in queue", not "Head", and the button `merge-queue-leave` above the composer
- **AND** after the user taps `merge-queue-leave`, `merge-queue-status` no longer exists; after the user goes back, B's row in the section and `thread-<B's id>-merge-status` no longer exist, A's and D's lines are unchanged, and `merge-queue-toggle` has the label "Merge queue, Lane paused, 1 merging, 1 fixing", with the chips paused "1", merging "1" and fixing "1" and no waiting chip
- **AND** after the user taps `merge-lane-acme/old:jk-resume`, `merge-lane-acme/old:jk` no longer exists and `merge-queue-toggle` has the label "Merge queue, 1 merging, 1 fixing"
- **AND** after the user taps `merge-queue-toggle` again, `merge-lane-acme/widgets:jk` no longer exists, and the toggle has the value "collapsed" and the same label, with the chips merging "1" and fixing "1" and no paused and no waiting chip
- **AND** on the desktop afterwards B's task state has no merge approval, B's transcript has one `merge-queue-left` message that contains "removed", the merge queue has no lane "acme/old into jk", and the XCUITest run ended with exit code 0

#### Scenario: With no lane the Merge queue row reads Empty and opens to nothing

- **WHEN** the desktop of the scenario "The simulator app shows the glass shell of a paired desktop", whose merge queue has no lane, is paired with the simulator app and the thread list shows
- **THEN** `merge-queue-toggle` has the label "Merge queue, Empty" and the value "collapsed", and its bottom edge is above the title of the row "Alpha"
- **AND** `merge-queue-empty` has the label "Empty", and no element whose identifier starts with `merge-queue-chip-` exists
- **AND** after the user taps `merge-queue-toggle`, it has the value "expanded" and no element whose identifier starts with `merge-lane-` exists
- **AND** after the user taps it again, it has the value "collapsed" and the label "Merge queue, Empty"

### Requirement: The app requires iOS 26

The targets `Pi`, `PiNotifications` and `PiUITests` SHALL have the deployment target 26.0 in `apps/ios/project.yml`. The core's iOS build in `ios.mjs` SHALL use `IPHONEOS_DEPLOYMENT_TARGET` 26.0. No Swift file of the app, the extension or the UI tests SHALL hold an `#available` or `#unavailable` check for iOS, because there is no older fallback.

#### Scenario: Every target and the core build for iOS 26 and no file checks for an older iOS

- **WHEN** the check reads `apps/ios/project.yml`, `apps/ios/scripts/ios.mjs` and every Swift file under `apps/ios/Pi`, `apps/ios/PiNotifications` and `apps/ios/PiUITests`, with comments removed
- **THEN** the three targets have `deploymentTarget: "26.0"` and no target has another deployment target
- **AND** `ios.mjs` sets `IPHONEOS_DEPLOYMENT_TARGET` to "26.0" and to no other value
- **AND** no Swift file holds an `#available` or `#unavailable` whose argument list names iOS, with any spacing and in any position
- **AND** the check fails when one target says "18.0", or one file holds `if #available(iOS 26`, `if #available (iOS 26.1, *)` or `if #available(macOS 15, iOS 26.1, *)`

### Requirement: A glass tab bar holds Threads, Backlog and Settings, and a New thread button

The threads screen SHALL show a `TabView` with Threads, Backlog and Settings, and a New thread button as the search-role tab. Backlog SHALL show only while the core offers it, New thread only while a start is possible. New thread SHALL keep the selected tab. The bar SHALL minimize on scroll and hide on a pushed thread. On iPad it SHALL be sidebar-adaptable and keep the split. Details are in design.md, decision 2.

#### Scenario: A paired phone with no desktop shows only Threads and Settings, and they switch

- **WHEN** the app starts on iPhone with `PI_TEST_SEAMS=1` and the test pairing of `PiUITests/Fixtures/sealed-notice.json` in `PI_TEST_LEGACY_PAIRING`, whose relay `wss://relay.test/` never answers
- **THEN** the tab bar shows the buttons "Threads" and "Settings", "Threads" is selected, and no "Backlog" button exists, and neither an element `new-thread` nor a tab bar button labelled "New thread" exists
- **WHEN** the user taps "Settings"
- **THEN** `settings-connection` shows and "Settings" is selected
- **WHEN** the user taps "Threads"
- **THEN** the navigation bar "Threads" shows and "Threads" is selected

#### Scenario: On iPad the tabs and the split both work

- **WHEN** the same app starts on an iPad simulator in landscape
- **THEN** the test fails unless the device idiom is iPad
- **AND** the tab items `tab-threads` and `tab-settings` exist (on iPad they draw as sidebar cells), `tab-threads` is selected, and the placeholder "Select a thread" shows
- **WHEN** the user taps `tab-settings`
- **THEN** `settings-connection` shows
- **WHEN** the user taps `tab-threads`
- **THEN** "Select a thread" shows again

### Requirement: With a paired online desktop the shell shows its online parts

With a paired online desktop, the app SHALL show the Backlog tab and the New thread button, hide the list banner, hide the tab bar on a pushed thread, draw the transcript under the banner and the composer, keep the first item below the banner when scrolled to the top, and show "Online" with the session's protocol version on Settings.

#### Scenario: The simulator app shows the glass shell of a paired desktop

- **WHEN** a pi-gui desktop in e2e test mode, with the scripted model and a thread "Alpha", turns phone access on with a local relay, and the app on a new simulator with `PI_TEST_SEAMS=1` pairs with it and the test clicks Allow
- **THEN** the navigation bar "Threads" holds the static text "Online", and no `banner` exists on the thread list
- **AND** the tab bar shows the buttons "Threads", "Backlog", "Settings" and "New thread"
- **WHEN** the app taps "Backlog"
- **THEN** the search field "Search tasks" shows and "Backlog" is selected
- **WHEN** the app taps the tab bar button "New thread"
- **THEN** `new-thread-field` shows; after the sheet is swiped down, "Backlog" is still selected
- **WHEN** the app taps "Threads", opens "Alpha" and sends "from my phone"
- **THEN** the text "from my phone" shows in the transcript, no tab bar button "Settings" is hittable, and `banner` shows with `banner-title` "Online"
- **AND** the transcript's top edge is above the banner's top edge and its bottom edge is below the top edge of `composer-field`
- **WHEN** the app taps `composer-field` so the keyboard opens, and swipes down on the transcript up to 6 times
- **THEN** while the keyboard is open, the top edge of `message-0` is at or below the bottom edge of `banner`, within 0.5 points, and `message-0` is hittable
- **WHEN** the app closes the keyboard and taps Back
- **THEN** the tab bar button "Settings" is hittable
- **WHEN** the app taps "Settings"
- **THEN** `settings-connection` reads "Online" and `settings-protocol` contains ", session "
- **AND** the XCUITest run exits with code 0

### Requirement: The glass look and the user bubble come from the iOS 26 APIs

The source SHALL use: `glassEffect` on the composer; the minimize and sidebar-adaptable styles on the root `TabView`; the large title mode on the thread list; a task ID path that opens the task and selects the Backlog tab; an accent-tinted user bubble with a shadow and a slide-in transition; the thread screen's safe-area insets and mark subtitle; and glass buttons in Settings. Details are in design.md, decisions 2 to 7.

#### Scenario: The source uses the glass APIs, the insets, the subtitle and the tinted bubble

- **WHEN** the check reads `RootView.swift`, `ComposerBar.swift`, `ThreadScreen.swift`, `MessageView.swift` and `SettingsView.swift` under `apps/ios/Pi/Views`, with comments removed
- **THEN** `RootView.swift` holds `.tabBarMinimizeBehavior(.onScrollDown)`, `.tabViewStyle(.sidebarAdaptable)`, a `Tab(` with `role: .search`, and `.toolbar(.hidden, for: .tabBar)`
- **AND** `RootView.swift` holds `.navigationBarTitleDisplayMode(.large)` and no `.navigationBarTitleDisplayMode(.inline)` within the 6 lines after each `.navigationTitle("Threads")`, and every `ThreadListView(` call passes a trailing closure that sets `tab = .backlog`
- **AND** `ThreadListView.swift` holds `.openBacklogTask(` followed, within the same closure, by `showBacklog()`
- **AND** `ComposerBar.swift` holds `.glassEffect(`
- **AND** `ThreadScreen.swift` holds `.safeAreaInset(edge: .top`, `.safeAreaInset(edge: .bottom` and `.navigationSubtitle(` next to `markLabel`
- **AND** `MessageView.swift` holds `Theme.Palette.accent.opacity(`, `.shadow(` and `.transition(.move(edge: .bottom).combined(with: .opacity))`, and no longer holds `Theme.Palette.surfaceMuted`
- **AND** `SettingsView.swift` holds `.buttonStyle(.glass)`
- **AND** the check fails when any of these is removed

### Requirement: The Settings tab shows the connection, notifications, unpair and About

The Settings tab SHALL be laid out like the Wordlike settings page: each row a title over a grey caption on the left and its value or control on the right, with dividers between groups. The groups SHALL be Connection (the banner title with a tone dot), Notifications (the authorization state and an Open Settings button), Unpair this phone (asked in a dialog, sending `Unpair`), and an About footer with Version, Build, Git and Protocol. Details are in design.md, decision 7.

#### Scenario: The Settings rows show the state and Open Settings opens the Settings app

- **WHEN** the app starts on a new simulator with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`, and the user taps the tab "Settings"
- **THEN** `settings-connection` starts with "Connecting" or "Reconnecting", `settings-notifications` reads "Not asked yet", `settings-version` reads "1.0", `settings-build` reads "1", `settings-git` reads 7 lowercase hex digits, and `settings-protocol` starts with "1 to " and does not contain "session"
- **AND** each of `settings-connection-row`, `settings-notifications-row` and `settings-unpair-row` holds a title and a caption, and its control or value lies right of its title
- **WHEN** the user taps `settings-open-ios-settings`
- **THEN** the app `com.apple.Preferences` runs in the foreground within 15 seconds

#### Scenario: Unpair asks first, forgets the pairing and shows the pairing screen

- **WHEN** the app starts with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`, and the user taps the tab "Settings" and `settings-unpair`
- **THEN** a dialog shows the buttons "Unpair" and "Cancel"
- **WHEN** the user taps "Cancel"
- **THEN** `settings-connection` still shows
- **WHEN** the user taps `settings-unpair` and then "Unpair"
- **THEN** within 10 seconds the "Pairing code" field shows, `banner-title` reads "Not paired", and no tab bar exists
- **WHEN** the app is terminated and launched again without `PI_TEST_LEGACY_PAIRING`
- **THEN** `banner-title` reads "Not paired" and the "Pairing code" field shows, because the Keychain no longer holds the pairing

### Requirement: The core's Unpair event forgets the pairing

The core SHALL have the event `Unpair`. When paired, in any connection state, it SHALL end the session, close the socket, forget the credentials and the mirrored threads, send the store effect `Delete`, stop reconnecting and show the pairing screen as `Unpaired`. Otherwise it SHALL do nothing. Details are in design.md, decision 8.

#### Scenario: Unpair deletes the credentials and stops reconnecting

- **WHEN** a core paired online with the fake desktop gets `Unpair`
- **THEN** the connection is `Unpaired`, the screen is `Pairing { busy: false }`, the pairing error is none, the projects are empty and no thread is open
- **AND** the last store operation is `Delete`, the fake store holds nothing, and the socket got `Close`
- **AND** after the clock moves 10 minutes and the app comes to the foreground, the core asked for no new socket
- **WHEN** a core that was paired and is reconnecting gets `Unpair`
- **THEN** the connection is `Unpaired` and the store holds nothing
- **WHEN** an unpaired core gets `Unpair`
- **THEN** it sends no effect

### Requirement: The view gives the protocol versions

The view model SHALL hold `protocol_versions`, the phone's supported range from `SUPPORTED_VERSIONS`, and `session_version`, the version of the current session, or none when there is no session.

#### Scenario: The range is always there and the session version only online

- **WHEN** a core starts unpaired
- **THEN** `protocol_versions` equals the min and max of `SUPPORTED_VERSIONS` and `session_version` is none
- **WHEN** it pairs online with the fake desktop
- **THEN** `session_version` is the version the handshake agreed
- **WHEN** the socket closes with 1006
- **THEN** `session_version` is none

### Requirement: The app shows the raising thread's label on a card and its question

The card bar SHALL show the card view's `from` under the subtask line, with the accessibility identifier `card-from`. A question record SHALL show its item's `from` the same way, with the identifier `question-from-<index>`. Neither SHALL show when `from` is none.

#### Scenario: The simulator app answers a worker's card in its lead and shows the worker's label

- **WHEN** a pi-gui desktop in e2e test mode with phone access on a local relay has a task lead thread "Lead" in a task worktree, with a reviewer R (a child thread whose brief starts "Role: reviewer"), a project tool that asks the choice "Which store?" (Disk, Memory) and logs each answer, and a scripted model that makes R call that tool; and the app on a new simulator pairs with it and opens "Lead"
- **THEN** within 120 seconds the card bar in "Lead" shows `card-heading` "Which store?", `card-from` "Reviewer", "Disk" and "Memory", and the question record of "Which store?" shows `question-from-<its index>` "Reviewer"
- **WHEN** the app taps "Disk" and taps Send
- **THEN** the tool's log holds exactly "Disk", the card bar no longer shows, and the question record of "Which store?" shows the outcome "Disk" and still shows "Reviewer"
- **AND** the XCUITest run exits with code 0

### Requirement: The thread's decisions are a tab of its side panel

The thread screen's top bar SHALL hold the title and the side panel button, and no Decisions button. The side panel of a thread with `can_decide` SHALL have a tab "Decisions" (`side-panel-tab-decisions`) after the other tabs. The side panel of any other thread SHALL have no such tab. The tab SHALL show one row per decision type with its label, its value and a pinned mark, and SHALL offer "Ask me", "Lead decides" and, when pinned, "Use project default". The app SHALL send `OpenThreadDecisions` when the tab shows, and `CloseDecisions` when the user leaves the tab or closes the panel. The project's "Lead decisions" SHALL stay a sheet of the thread list.

#### Scenario: A task lead pins and resets a decision in the Decisions tab

- **WHEN** in the run of the scenario "The simulator app answers a worker's card in its lead and shows the worker's label" the card bar of the task lead thread "Lead" has closed and the thread is still open
- **THEN** no `thread-decisions` exists; after the user taps `side-panel-button`, `side-panel-tab-decisions` exists, `side-panel-tab-intent` is selected and no `decision-row-question` exists
- **AND** after the user taps `side-panel-tab-decisions`, it is selected, `decision-value-question` has the label "Ask me" and no `decision-pinned-question` exists
- **AND** after the user taps `decision-pick-question-lead`, `decision-value-question` has the label "Lead decides" and `decision-pinned-question` exists
- **AND** after the user taps `decision-pick-question-default`, `decision-value-question` has the label "Ask me" and `decision-pinned-question` no longer exists
- **AND** after the user taps `side-panel-tab-intent`, `decision-row-question` no longer exists; and after the user taps `side-panel-done`, the panel is gone
- **AND** the XCUITest run exits with code 0

#### Scenario: A plain thread has no Decisions button and no Decisions tab

- **WHEN** in the run of the scenario "The simulator app shows the glass shell of a paired desktop" the user has opened the plain thread "Alpha"
- **THEN** no `thread-decisions` exists
- **AND** after the user taps `side-panel-button`, `side-panel-tab-intent` exists and `side-panel-tab-decisions` does not; and after the user taps `side-panel-done`, the panel is gone

### Requirement: The card bar's Show context button scrolls to the card's record

The card bar SHALL show a "Show context" button when the card view has a `context`, and no button when it has none. A tap SHALL send `ShowCardContext`. When `scroll.to_context` rises, the transcript SHALL scroll so the top of the record at `context` is in view.

#### Scenario: The simulator app scrolls from the card to its long context

- **WHEN** a pi-gui desktop in e2e test mode has a thread "Alpha", a project tool that asks a choice with the heading "Which database?", the options "Postgres" and "SQLite" and a context of 80 lines "Line 1" to "Line 80", and a scripted model that calls it after "start", and the app on a new simulator pairs through a local relay
- **AND** the window sends "start" in Alpha and the app opens Alpha
- **THEN** the card bar shows "Which database?" and the button "Show context", and the record's heading "Which database?" is not hittable
- **WHEN** the app taps "Show context"
- **THEN** within 10 seconds the record's heading "Which database?" is hittable
- **AND** the XCUITest run exits with code 0

### Requirement: The shell decodes the view off the main thread and keeps the update order

`ViewPublisher` (`apps/ios/Pi/Shell/ViewPublisher.swift`) SHALL give each view a rising ticket. `publish(_:origin: .resolve)` SHALL decode off the main thread and apply on the main actor. `publish(_:origin: .send)` SHALL decode and apply on the main actor at once. A result SHALL apply only when its ticket is above the last applied one.

#### Scenario: Views decode off the main thread and a newer view always wins

- **WHEN** a test makes a `ViewPublisher<Int>` whose decode closure records whether it runs on the main thread, sleeps a random 0 to 3 ms and returns the first byte; publishes the bytes 0 to 49 with origin `.resolve`; waits until 49 is applied; then publishes 50 and 51 with origin `.resolve` and at once 52 with origin `.send`, and waits 200 ms
- **THEN** no decode with origin `.resolve` ran on the main thread, and the decode with origin `.send` did
- **AND** the applied values rise strictly, the first run ends with 49, and the last applied value is 52

### Requirement: CoreShell publishes each render with the origin of its event

`CoreShell` SHALL publish renders after its own `send` with origin `.send` and renders after a `resolve` with origin `.resolve`, with no compare and no other decode of the view.

#### Scenario: CoreShell routes its own events and the core's answers to the right origin

- **WHEN** the check reads `apps/ios/Pi/Shell/CoreShell.swift`
- **THEN** the body of `func send` calls `handle` with `origin: .send`, and the body of `private func resolve` calls `handle` with `origin: .resolve`
- **AND** the `.render` case of `perform` calls `publisher.publish(` with the origin it was given, and nothing else
- **AND** `bincodeDeserialize` of `ViewModel` appears only in `init` and in the publisher's decode closure, and `publishView` does not appear
- **AND** the check fails on fixture copies of the file where `send` uses `.resolve`, where `resolve` uses `.send`, or where `.render` calls `publishView()`

### Requirement: The thread list's Archive swipe takes the row away once

A thread row SHALL offer an "Archive" swipe action with the identifier `archive-<thread id>` when its `can_archive` is true. The action SHALL be destructive only when the row's `archive_asks` is false, because the list slides a row away at once for a destructive action, and the core has taken that row out of the view in the same step. When `archive_asks` is true the action SHALL not be destructive, so the row stays while the question is open. The list SHALL animate every change of its thread rows, so a row that leaves or comes back does not draw on top of another row.

#### Scenario: On the simulator, an archived row leaves the list before the desktop answers

- **WHEN** a pi-gui desktop in e2e test mode has the threads "Alpha" and "Beta" with no stage, the app pairs with it, and the desktop then holds every phone command
- **AND** the test swipes the row "Beta" to the left and taps the action `archive-<Beta's id>`
- **THEN** a button "Archive" of the question shows, and the row "Beta" is still listed
- **AND WHEN** the test taps "Archive"
- **THEN** within 2 seconds the row "Beta" is not listed, while the desktop holds the archive command
- **AND WHEN** the desktop lets the command go 5 seconds after it got it
- **THEN** 12 seconds after the tap the row "Beta" is not listed and the row "Alpha" is listed, and the desktop has archived "Beta"
- **AND** the XCUITest run exits with code 0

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

#### Scenario: A notification tap while another thread is open shows the tapped thread with its own draft

- **WHEN** a pi-gui desktop in e2e test mode has the thread "Alpha" with 8 exchanges whose scripted replies each hold a 60-line code block, the last ending with "ALPHA-END", and the thread "Bravo" with 8 such exchanges, and the app on a new iOS 26.3 simulator, launched without `PI_TEST_SEAMS`, pairs through a local relay and is allowed to send notifications
- **AND** the app opens Alpha, types "alpha draft", goes back, opens Bravo, types "bravo draft", swipes the transcript down 3 times, and goes to the background
- **AND** the desktop pushes a notification for Alpha every 5 seconds (`xcrun simctl push`, as in "a notification tap opens its thread from the background and from a cold launch"), and the app taps the banner
- **THEN** the app comes to the front with the title "Alpha" while the thread screen stays pushed (one Back button leads to the thread list)
- **AND** the composer field shows "alpha draft" and not "bravo draft"
- **AND** without any swipe, "ALPHA-END" lies inside the transcript's visible frame
- **AND** the XCUITest run exits with code 0

### Requirement: The thread screen shows the MCP card

The thread screen SHALL draw the view model's MCP card above the message box, and above the read-only box in a read-only thread, with the accessibility identifiers `mcp-card-heading`, `mcp-card-status`, `mcp-card-message`, `mcp-card-sign-in`, `mcp-card-check-again` and `mcp-card-skip`. A part the view model does not have SHALL not show.

#### Scenario: The simulator app continues a helper's run without the server

- **WHEN** a pi-gui desktop in e2e test mode with phone access on a local relay has a thread "Lead" with a read-only helper whose run waits for server "srv", which needs sign-in, and the app on a new simulator pairs with it and opens the helper
- **THEN** within 120 seconds the app shows `mcp-card-heading` `Waiting for MCP server "srv"`, "Sign in" and "Continue without it", and the read-only box
- **WHEN** the app taps "Continue without it"
- **THEN** the MCP card goes away, the helper's run ends with the model's answer, and the server got no tool call
- **AND** the XCUITest run exits with code 0

### Requirement: The sign-in page opens in the app and its redirect is caught on the phone

The app SHALL open the sign-in link in a system sign-in page inside the app. While the page is open, and only then, it SHALL listen on the phone's own loopback address of the redirect. It SHALL take only a GET of exactly the redirect's path that has a `state` and a `code` or an `error`, and SHALL then close the page. It SHALL report exactly one result: the full redirect URL, that the user closed the page, or that it could not open. It SHALL NOT log the URL.

#### Scenario: The app catches the redirect of a sign-in page

- **WHEN** the test itself serves a sign-in page over plain HTTP on `127.0.0.1`, whose "Approve" link goes to the redirect address with `code=c0de&state=s1`, and the app, in a simulator with the debug seam for the sign-in page, opens the page with the redirect address `http://127.0.0.1:<port>/callback` and the test taps "Approve"
- **THEN** the page closes and the app reports `http://127.0.0.1:<port>/callback?code=c0de&state=s1`
- **AND** the same holds for `http://localhost:<port>/cb/x` and for `http://[::1]:<port>/callback`
- **AND** the same holds when the app is in the background for 45 seconds between opening the page and the tap
- **AND** after each result a connection to the redirect's port is refused

#### Scenario: Closing the page or another request catches nothing

- **WHEN** the page is open as above and the test sends `GET /favicon.ico`, `GET /callback` with no query and `POST /callback?code=c0de&state=s1` to the redirect's port
- **THEN** each gets 404, the page stays open and no result is reported
- **WHEN** the test then taps the page's Cancel button
- **THEN** the app reports that the page was closed, once

### Requirement: Waiting messages have their own Keychain entry

The app SHALL keep the core's waiting messages in a Keychain entry of their own, in the app's own keychain group and not in the group shared with the notification extension, readable after the first unlock and on this device only. A save SHALL replace the value in one step, so a crash leaves the old or the new value. A failed read or write SHALL be reported to the core as failed; only a missing entry is reported as no value. No operation on this entry SHALL change the pairing entry.

#### Scenario: Saving, loading and deleting waiting messages leaves the pairing entry unchanged

- **WHEN** a debug build launches with `PI_TEST_SEAMS=1` and the pairing of `sealed-notice.json`, and the pairing is in the shared group
- **THEN** the debug label `test-pairing-entry` shows the group, the modification date and the SHA-256 of the pairing entry, and `test-waiting-entry` reads "none"
- **WHEN** the app launches again with `PI_TEST_WAITING_MESSAGES` set to two waiting messages of that pairing, which the app saves with its real Keychain code before the core starts
- **THEN** `banner-detail` reads "2 messages send when connected.", and `test-waiting-entry` shows a group that ends with `me.kirsteins.pi` and the accessibility class "after first unlock, this device only"
- **WHEN** the app launches again with one waiting message, and then again without the variable
- **THEN** `banner-detail` reads "1 message sends when connected." both times, and the creation date in `test-waiting-entry` is still that of the first save, which shows that the save replaced the value and did not delete the entry
- **WHEN** the app launches again with two waiting messages and `PI_TEST_WAITING_GROUP` set to a keychain group the app may not use, so that the Keychain returns an error
- **THEN** the debug label `test-waiting-store`, which shows what the Keychain code answered, reads "save failed, load failed"
- **WHEN** the app launches again with an empty `PI_TEST_WAITING_MESSAGES`, which deletes the entry with the real Keychain code
- **THEN** `test-waiting-entry` reads "none", `test-waiting-store` reads "delete done, load no value", and the banner says "Connecting" or "Reconnecting", not "Not paired"
- **AND** `test-pairing-entry` has the same text after every launch

### Requirement: The app keeps images in files and knows how far they are

The app SHALL write an image's pieces to one temporary file and know the received part of its total. The files SHALL go when the thread closes and when the app starts. A named image SHALL take no room until its first piece or its size is there, and none when it fails.

#### Scenario: Pieces become a file and a progress value

- **WHEN** the image store gets the pieces of a PNG of 100000 bytes at the offsets 0 and 48000, then a piece at offset 0 again and the rest from there
- **THEN** its progress is 0.48, then 0.96, then 0.48 and then none, the file holds exactly the PNG, and the store shows the picture only after the last piece
- **WHEN** the store is told that the thread closed
- **THEN** the file is gone

### Requirement: Animated images play without holding their frames

The app SHALL play GIF, animated WebP and animated PNG images from their file, one frame at a time, while they are on screen, and SHALL show the first frame when the system's setting for animated images is off.

#### Scenario: A large GIF plays in little memory

- **WHEN** the test makes a GIF of 60 different frames of 1200 by 900 pixels and shows it for 3 seconds in the app's animated image view
- **THEN** the view showed at least 5 different frames, and the memory footprint of the process grew by less than 80 MB

### Requirement: The app shows an image's progress and opens it full screen

While an image loads, its placeholder SHALL show the received part as a bar and as text, in the transcript and in the viewer. A tap on an image of the transcript SHALL open it full screen, with Close, zoom by pinch and double tap, and a swipe to the next and the previous image. An image that waits for a tap SHALL show its size and "Tap to load" in the transcript and in the viewer, and the tap SHALL load it.

#### Scenario: The phone shows a large image's progress after a tap, and shows and swipes the thread's images

- **WHEN** a simulator is paired with a real desktop whose thread Alpha holds an old message with `<dir>/first.png` in its text, replies long enough that this message is not in the first page, a reply with `![Second](<dir>/second.png)`, a reply that names a GIF of exactly 5000000 bytes by its path, and a message with the attachment `last.png`
- **AND** the test holds the desktop's reads of the GIF from byte 1975500 on
- **THEN** the GIF's placeholder in the transcript reads its size and "Tap to load"
- **WHEN** the user taps it
- **THEN** the bar on the placeholder is at 40% and its text reads "2.0 of 5.0 MB"
- **WHEN** the user taps `last.png`
- **THEN** it shows full screen, a pinch makes it larger, and with the zoom undone a swipe shows the GIF's placeholder in the viewer, with its bar at 40% and the text "2.0 of 5.0 MB"
- **WHEN** the test moves the hold to byte 3975500, and then ends it
- **THEN** the bar in the viewer goes to 80% and its text to "4.0 of 5.0 MB", and then the GIF shows there
- **AND** two more swipes show `second.png` and `first.png`, one after the other
- **WHEN** a new reply with an image arrives while `first.png` shows
- **THEN** `first.png` still shows, and Close goes back to the transcript

### Requirement: UI tests see projects and threads without a desktop

`ios.mjs test` SHALL run a fake desktop program on the Mac for the UI test classes whose name starts with `FakeDesktop`, and SHALL give those tests its pairing. The program SHALL play the relay and the desktop over the app's normal encrypted connection. It SHALL NOT outlive the test run. The default test run SHALL include these classes. The app under test SHALL be the normal debug app.

#### Scenario: The program lives as long as the test run

- **WHEN** `ios.mjs test --no-build` runs with a fake `xcrun` and a fake `xcodebuild`, and the fake `xcodebuild` reads `TEST_RUNNER_PI_FAKE_DESKTOP_PAIRING`
- **THEN** the relay address in the pairing is on `127.0.0.1` and takes a connection while `xcodebuild` runs
- **AND** `xcodebuild` got no `-only-testing:` argument, and no `-skip-testing:` argument that names a `FakeDesktop` class
- **AND** within 5 seconds after the run ended, that address refuses a connection. This holds when `xcodebuild` passes, when it fails, and when the run is killed with SIGKILL

#### Scenario: The thread screen's subtitle shows the thread's mark

- **WHEN** the app starts paired with the fake desktop, and the user opens the running thread
- **THEN** the thread screen's navigation bar shows "Running"
- **WHEN** the user goes back and opens the thread that needs the user
- **THEN** the navigation bar shows "Needs you"

#### Scenario: The large Threads title shrinks on scroll

- **WHEN** the app starts paired with the fake desktop
- **THEN** the title "Threads" is large
- **WHEN** the user scrolls the thread list down
- **THEN** the title "Threads" is still in the navigation bar, and it is small

#### Scenario: A sent message shows in the thread

- **WHEN** the app starts paired with the fake desktop, and the user opens an idle thread and sends "from my phone"
- **THEN** a new message bubble "from my phone" shows as the last message of the transcript, above the composer, and the composer is empty

### Requirement: The app holds no part of the fake desktop

The app, its notification extension and its core SHALL hold no fake desktop code and no test switch for it, in every configuration.

#### Scenario: The app and its core do not know the fake desktop

- **WHEN** the check reads the sources of `apps/ios/Pi`, `apps/ios/PiNotifications` and `crates/pi-remote-core/src`, `apps/ios/project.yml`, and the normal dependencies of `pi-remote-core`
- **THEN** no source names the fake desktop or its pairing variable, and the `PI_TEST_` names in the sources are exactly the ones listed in the check, which are the names from before this change
- **AND** `pi-remote-core` does not depend on `pi-remote-node`, the crate that holds the program

### Requirement: The composer shows that the thread is stopping

While the composer view is `stopping`, the app SHALL show the text "Stopping..." with the running mark, and, when the message box is empty, a disabled Stop button. With text in the box the app SHALL show the usual send actions.

#### Scenario: The phone shows Stopping while the desktop holds the stop

- **WHEN** a simulator is paired with a real desktop, Alpha is open on the phone and runs, the desktop holds the phone's commands, and the user taps `stop`
- **THEN** within 2 seconds the mark `composer-running` has the label "Stopping...", and `stop` is there and disabled
- **AND** after a second tap on `stop` the desktop holds one command
- **WHEN** the desktop releases the commands
- **THEN** `composer-running` is gone, `send` shows instead of `stop`, and Alpha does not run on the desktop

### Requirement: The thread list pauses and resumes a thread by a swipe or a long press

A thread row with a pause action SHALL offer it as a swipe action on the leading edge, with the identifier `pause-<thread id>`, and in the row's long-press menu, with the identifier `pause-menu-<thread id>`. The label SHALL be "Pause", "Resume" or "Resume anyway". A full swipe SHALL run it. The app SHALL ask no question. The row's mark SHALL have the label "Pausing", "Paused", "Paused, disk almost full" or "Resuming", and the open thread SHALL show the same label under its title.

#### Scenario: On the simulator, a row pauses with a full swipe and resumes with a short one

- **WHEN** the app is online with the fake desktop, whose thread "running" offers Pause and whose thread "idle-1" offers nothing, and the test swipes the row "running" fully to the right
- **THEN** the mark `thread-running-mark` gets the label "Paused", and the thread list still shows
- **AND** after the test opens that thread, its navigation bar shows "Paused" under the title
- **WHEN** the test goes back to the list, swipes that row a short way to the right and taps `pause-running`, which has the label "Resume"
- **THEN** the mark gets the label "Running"
- **WHEN** the test holds the row and taps `pause-menu-running`, which has the label "Pause"
- **THEN** the mark gets the label "Paused"
- **WHEN** the test swipes the row "idle-1" to the right
- **THEN** no button `pause-idle-1` shows, and after a swipe to the left the button `archive-idle-1` shows

#### Scenario: On the simulator, a pausing thread and one paused by a full disk show their marks

- **WHEN** the app is online with the fake desktop, whose thread "idle-2" is `pausing` with no action and whose thread "idle-3" is `paused_disk` with the action `resume_anyway`
- **THEN** the marks `thread-idle-2-mark` and `thread-idle-3-mark` have the labels "Pausing" and "Paused, disk almost full", and each thread, when open, shows that label under its title
- **AND** a swipe to the right on "idle-2" shows no button `pause-idle-2`, and a short one on "idle-3" shows `pause-idle-3` with the label "Resume anyway"

### Requirement: The New thread sheet picks the project from a menu

The New thread sheet SHALL show one project row with the icon and name of the chosen project and a menu symbol. Tapping it SHALL open a native menu with the core's projects in the core's order, each with its icon or the folder symbol, and a checkmark on the chosen one. When the core gives recent projects, the menu SHALL have the groups "Recent" and "Other projects"; otherwise it SHALL have no group titles. While a start is pending, the row SHALL be disabled.

#### Scenario: The user picks a project in the menu and starts a thread in it

- **WHEN** the simulator app is online with the fake desktop, which lists Alpha, Beta, Gamma, Delta and Project, with threads in Project, Beta and Gamma in this recency order and icons for Beta and Delta, and the user taps New thread
- **THEN** the project row shows Project with the folder symbol and the menu symbol, and no other project shows in the sheet
- **WHEN** the user taps the row
- **THEN** the menu shows from top to bottom "Recent", Project, Beta, Gamma, "Other projects", Alpha, Delta and "New project..."
- **AND** only Project is selected, Alpha and Gamma have the folder symbol, and Beta and Delta do not
- **WHEN** the user taps "New project..."
- **THEN** the New project form shows
- **WHEN** the user goes back, picks Gamma in the menu, types "Build it" and taps Send
- **THEN** the row showed Gamma before the send, the row is disabled while the start is pending, and the thread "Started in gamma" opens

#### Scenario: With three projects the menu is one plain list

- **WHEN** the simulator app is online with the fake desktop of the scenario above, the user removes the projects Project and Gamma from their headers, and taps New thread
- **THEN** the project row shows Beta with its icon
- **WHEN** the user taps the row
- **THEN** the menu shows from top to bottom only Beta, Alpha, Delta and "New project...", with no group title, and only Beta is selected

### Requirement: The thread list shows the status once

The thread list SHALL have a large title "Threads" and no banner. On iPhone, the header SHALL show the status under the title and its full detail under the status, and all three SHALL move together when the user pulls the list. The collapsed title SHALL show only the status. Only a warning or an error SHALL colour the status. In the iPad split, only the banner on the right SHALL show the status. The thread screen SHALL keep its banner and its status mark subtitle.

#### Scenario: The iPhone list shows the status and its detail once, and both move with the title

- **WHEN** the app starts on iPhone with `PI_TEST_SEAMS=1`, the test pairing of `sealed-notice.json` and two waiting messages of that pairing
- **THEN** within 20 seconds the navigation bar "Threads" holds `banner-title`, which starts with "Connecting" or "Reconnecting", and `banner-detail` reads "2 messages send when connected."
- **AND** no `banner` exists, and exactly one static text on the screen starts with "Connecting" or "Reconnecting"
- **AND** the status is below the title and the detail is below the status
- **WHEN** the user pulls the list down and holds it, so that the title is at least 60 points lower
- **THEN** the distance from the title to the status and the distance from the status to the detail are each the same as before the pull, within 2 points

#### Scenario: The small header shows only the status

- **WHEN** the app starts on iPhone, paired with the fake desktop, which sends the error line "Disk almost full: 8.0 GB free" with a detail that is longer than one line
- **THEN** the title "Threads" is large, the status "Disk almost full: 8.0 GB free" shows exactly once on the screen, and the whole detail shows exactly once, directly under the status and on more than one line
- **WHEN** the user scrolls the thread list down
- **THEN** the title "Threads" is small, and the navigation bar holds the status
- **AND** the status shows exactly once on the screen, and the detail does not show

#### Scenario: The iPad split shows the status once, in the banner on the right

- **WHEN** the app starts on an iPad simulator in landscape with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`
- **THEN** `banner` shows, and exactly one static text on the screen starts with "Connecting" or "Reconnecting"

#### Scenario: The status colours are readable in light and dark

- **WHEN** the check reads the colour of the status text for each of the four tones from the app's source, and their light and dark hex values from `Theme.swift`
- **THEN** the good and the neutral tone use the grey `mutedStrong`, the warning tone and the error tone each use their own colour, and these three colours differ
- **AND** the contrast of each against the list background is at least 4.5 in light and in dark

### Requirement: The attach panel shows the latest photos

The + button of the New thread sheet and of the thread composer SHALL open a panel. The panel SHALL show a row of the latest photos, images only, above the options Photo Library, Take Photo and Choose File. Take Photo SHALL show only on a device with a camera. One tap on a photo in the row SHALL attach that photo and close the panel. The app SHALL NOT ask for access to the photo library. Each option SHALL close the panel and open its own picker or the camera.

#### Scenario: One tap in the New thread sheet attaches a recent photo

- **WHEN** the user taps + in the New thread sheet, on a simulator that has photos
- **THEN** the panel shows at least one photo, and the photo is above "Photo Library", which is above "Choose File"
- **WHEN** the user taps the first photo
- **THEN** the panel closes and the sheet shows one image attachment
- **AND** the system showed no permission question

#### Scenario: One tap in a thread attaches a recent photo, also a second time

- **WHEN** the user opens a thread, taps the message box so that the keyboard shows, taps +, and taps the first photo in the row
- **THEN** the panel closes and the composer shows one image attachment
- **WHEN** the user taps + again and taps the same photo
- **THEN** the panel closes and the composer shows two image attachments

#### Scenario: Photo Library and Choose File still open their pickers

- **WHEN** the user taps + in the New thread sheet and then taps "Photo Library"
- **THEN** the panel closes and the full photo picker opens
- **WHEN** the user closes the picker, taps + and then taps "Choose File"
- **THEN** the panel closes and the file picker opens

### Requirement: The read-only box shows the thread's model and effort

In a read-only thread, the read-only box SHALL show the composer's model and thinking level as chips (`composer-model` and `composer-thinking`), with the same text and look as in a normal thread. The chips SHALL NOT be buttons or menus, also when the desktop offers models. A missing value SHALL show no chip and no placeholder. Each chip SHALL stay on one line and shorten a long text in the middle.

#### Scenario: A read-only worker shows its model and effort without menus

- **WHEN** the app on a simulator is connected to a test desktop that offers models, and opens a worker with the model `anthropic:claude-opus-5-6` and the effort `high`
- **THEN** the app shows the read-only notice, `composer-model` with the text `anthropic:claude-opus-5-6` and `composer-thinking` with the text `high`
- **AND** neither of the two is a button

#### Scenario: A read-only worker without a model and effort shows no chips

- **WHEN** the app on a simulator is connected to the same test desktop, and opens a worker with no model and no effort
- **THEN** the app shows the read-only notice, and neither `composer-model` nor `composer-thinking` exists

### Requirement: The Archive tab lists archived tasks

The app SHALL have an "Archive" tab after Backlog. Selecting it SHALL send `OpenArchive`, leaving it `CloseArchive`, and a pull to refresh `OpenArchive` again. A row SHALL show the title, the context line, and one line with the summary and the archive date, joined by " - ", or the date alone for a thread without a summary. The tab SHALL show the core's `unavailable` text in place of the list when it is set, and "Nothing is archived yet." for an empty list.

#### Scenario: The tab lists archived tasks

- **WHEN** the app is online with the fake desktop and the user taps the "Archive" tab
- **THEN** the row of the archived task "archived-1" has a line that starts with "11 h 48 min - 38 GB - ", and its context "project - TASK-20: New look" shows
- **AND** the row of "archived-2" has a line without " - "

### Requirement: An archived task opens its closing report

A tap on a row of the Archive tab SHALL open the task: under "Measured by the desktop" the report lines, and under "The thread's own account of its cleanup" the cleanup text when there is one. A thread without a report SHALL say "This thread has no closing report."

#### Scenario: A task with a report and a thread without one

- **WHEN** the Archive tab shows the fake desktop's tasks and the user taps "archived-1", goes back and taps "archived-2"
- **THEN** the first shows "Task closed after 11 h 48 min.", "Disk space freed: 38 GB" and the cleanup text "Deleted three simulators."
- **AND** the second shows "This thread has no closing report." and no cleanup text
