## ADDED Requirements

### Requirement: The app requires iOS 26

The targets `Pi`, `PiNotifications` and `PiUITests` SHALL have the deployment target 26.0 in `apps/ios/project.yml`. The core's iOS build in `ios.mjs` SHALL use `IPHONEOS_DEPLOYMENT_TARGET` 26.0. No Swift file of the app, the extension or the UI tests SHALL hold an `#available` or `#unavailable` check for iOS, because there is no older fallback.

#### Scenario: Every target and the core build for iOS 26 and no file checks for an older iOS

- **WHEN** the check reads `apps/ios/project.yml`, `apps/ios/scripts/ios.mjs` and every Swift file under `apps/ios/Pi`, `apps/ios/PiNotifications` and `apps/ios/PiUITests`, with comments removed
- **THEN** the three targets have `deploymentTarget: "26.0"` and no target has another deployment target
- **AND** `ios.mjs` sets `IPHONEOS_DEPLOYMENT_TARGET` to "26.0" and to no other value
- **AND** no Swift file holds an `#available` or `#unavailable` whose argument list names iOS, with any spacing and in any position
- **AND** the check fails when one target says "18.0", or one file holds `if #available(iOS 26`, `if #available (iOS 26.1, *)` or `if #available(macOS 15, iOS 26.1, *)`
- **Verified by:** `node --test --test-name-pattern "deployment target" apps/ios/scripts/glass-ui.test.mjs`

### Requirement: A glass tab bar holds Threads, Backlog and Settings, and a New thread button

The threads screen SHALL show a `TabView` with Threads, Backlog and Settings, and a New thread button as the search-role tab. Backlog SHALL show only while the core offers it, New thread only while a start is possible. New thread SHALL keep the selected tab. The bar SHALL minimize on scroll and hide on a pushed thread. On iPad it SHALL be sidebar-adaptable and keep the split. Details are in design.md, decision 2.

#### Scenario: A paired phone with no desktop shows only Threads and Settings, and they switch

- **WHEN** the app starts on iPhone with `PI_TEST_SEAMS=1` and the test pairing of `PiUITests/Fixtures/sealed-notice.json` in `PI_TEST_LEGACY_PAIRING`, whose relay `wss://relay.test/` never answers
- **THEN** the tab bar shows the buttons "Threads" and "Settings", "Threads" is selected, and no "Backlog" button exists, and neither an element `new-thread` nor a tab bar button labelled "New thread" exists
- **WHEN** the user taps "Settings"
- **THEN** `settings-connection` shows and "Settings" is selected
- **WHEN** the user taps "Threads"
- **THEN** the navigation bar "Threads" shows and "Threads" is selected
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/GlassTests/testTabsWhileTheDesktopIsUnreachable`

#### Scenario: On iPad the tabs and the split both work

- **WHEN** the same app starts on an iPad simulator in landscape
- **THEN** the test fails unless the device idiom is iPad
- **AND** the tab items `tab-threads` and `tab-settings` exist (on iPad they draw as sidebar cells), `tab-threads` is selected, and the placeholder "Select a thread" shows
- **WHEN** the user taps `tab-settings`
- **THEN** `settings-connection` shows
- **WHEN** the user taps `tab-threads`
- **THEN** "Select a thread" shows again
- **Verified by:** `node apps/ios/scripts/ios.mjs test --ipad --only PiUITests/GlassTests/testTabsAndSplitOnIPad`

### Requirement: The thread list and the thread screen have modern headers

The thread list SHALL have a large navigation title "Threads" with the banner's title as its subtitle. The list SHALL hide the banner block only for a good-tone `Online`, which then shows only in the subtitle. The thread screen SHALL always show its banner, and SHALL have the row's status mark label as its subtitle when the row has a mark. Details are in design.md, decision 4.

#### Scenario: While the desktop is unreachable the list shows its banner and the same title in the subtitle

- **WHEN** the app starts on iPhone with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`
- **THEN** within 20 seconds `banner` shows, and `banner-title` starts with "Connecting" or "Reconnecting"
- **AND** the navigation bar "Threads" holds the static text "Threads" and a static text whose label equals the label of `banner-title`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/GlassTests/testHeaderWhileTheDesktopIsUnreachable`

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
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows the glass shell of a paired desktop"`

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
- **Verified by:** `node --test --test-name-pattern "glass source" apps/ios/scripts/glass-ui.test.mjs`

### Requirement: The Settings tab shows the connection, notifications, unpair and About

The Settings tab SHALL be laid out like the Wordlike settings page: each row a title over a grey caption on the left and its value or control on the right, with dividers between groups. The groups SHALL be Connection (the banner title with a tone dot), Notifications (the authorization state and an Open Settings button), Unpair this phone (asked in a dialog, sending `Unpair`), and an About footer with Version, Build, Git and Protocol. Details are in design.md, decision 7.

#### Scenario: The Settings rows show the state and Open Settings opens the Settings app

- **WHEN** the app starts on a new simulator with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`, and the user taps the tab "Settings"
- **THEN** `settings-connection` starts with "Connecting" or "Reconnecting", `settings-notifications` reads "Not asked yet", `settings-version` reads "1.0", `settings-build` reads "1", `settings-git` reads 7 lowercase hex digits, and `settings-protocol` starts with "1 to " and does not contain "session"
- **AND** each of `settings-connection-row`, `settings-notifications-row` and `settings-unpair-row` holds a title and a caption, and its control or value lies right of its title
- **WHEN** the user taps `settings-open-ios-settings`
- **THEN** the app `com.apple.Preferences` runs in the foreground within 15 seconds
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/SettingsTests/testSettingsShowTheState`

#### Scenario: Unpair asks first, forgets the pairing and shows the pairing screen

- **WHEN** the app starts with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`, and the user taps the tab "Settings" and `settings-unpair`
- **THEN** a dialog shows the buttons "Unpair" and "Cancel"
- **WHEN** the user taps "Cancel"
- **THEN** `settings-connection` still shows
- **WHEN** the user taps `settings-unpair` and then "Unpair"
- **THEN** within 10 seconds the "Pairing code" field shows, `banner-title` reads "Not paired", and no tab bar exists
- **WHEN** the app is terminated and launched again without `PI_TEST_LEGACY_PAIRING`
- **THEN** `banner-title` reads "Not paired" and the "Pairing code" field shows, because the Keychain no longer holds the pairing
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/SettingsTests/testUnpairAsksAndShowsPairing`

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
- **Verified by:** `cargo test -p pi-remote-core --test settings unpair`

### Requirement: The view gives the protocol versions

The view model SHALL hold `protocol_versions`, the phone's supported range from `SUPPORTED_VERSIONS`, and `session_version`, the version of the current session, or none when there is no session.

#### Scenario: The range is always there and the session version only online

- **WHEN** a core starts unpaired
- **THEN** `protocol_versions` equals the min and max of `SUPPORTED_VERSIONS` and `session_version` is none
- **WHEN** it pairs online with the fake desktop
- **THEN** `session_version` is the version the handshake agreed
- **WHEN** the socket closes with 1006
- **THEN** `session_version` is none
- **Verified by:** `cargo test -p pi-remote-core --test settings protocol`

## MODIFIED Requirements

### Requirement: The app and its Rust core build and test from the command line

The repository SHALL have a SwiftUI app in `apps/ios` with bundle id `me.kirsteins.pi` that holds no business logic. `ios.mjs build` SHALL build the core, its Swift bindings, the app and its UI tests for the simulator. `ios.mjs test` SHALL run the UI tests and fail when a test fails. The app's `Info.plist` SHALL carry the 7-character git commit as `PiGitCommit` (design.md, decision 9).

#### Scenario: One command builds the app with the core and its bindings

- **WHEN** `node apps/ios/scripts/ios.mjs build` runs
- **THEN** it deletes and regenerates `apps/ios/generated`, regenerates `apps/ios/Pi.xcodeproj`, and builds the app and the UI test bundle for the iOS simulator
- **AND** it exits non-zero unless the built app's `Info.plist` has the bundle id `me.kirsteins.pi`, a non-empty `NSCameraUsageDescription`, and `PiGitCommit` equal to the first 7 characters of `git rev-parse HEAD`
- **Verified by:** `node apps/ios/scripts/ios.mjs build`

### Requirement: The app pairs with and follows a real desktop through a local relay

The app SHALL keep its credentials in the Keychain through the core's storage effect. It SHALL report foreground (scene phase active) to the core, and every network path update after the first to the core's `NetworkChanged` event. A debug build launched with `PI_TEST_SEAMS=1` SHALL show a "Simulate network change" button that feeds the same path update handler. Its socket effect SHALL report every close with the WebSocket close code, or 1006 when there is none.

#### Scenario: The simulator app pairs, follows a thread and reconnects

- **WHEN** a pi-gui desktop in e2e test mode, with the scripted model and a thread "Alpha", turns phone access on with a local relay, the test gets a pairing payload through the test hook, and the app on a new simulator gets the payload, types it into the "Pairing code" field and taps Pair
- **THEN** the desktop shows "Allow this phone?", and after the test clicks Allow the app shows the thread "Alpha" and the status "Online" (the list's subtitle, or the banner when it shows)
- **WHEN** the app opens "Alpha" and sends "from my phone"
- **THEN** the desktop transcript of Alpha shows "from my phone" and "Scripted reply"
- **WHEN** the desktop quits and starts again with the same profile
- **THEN** the app's banner shows "Desktop offline" and then "Online" without pairing again, and the message "after restart" sent from the app shows in the new desktop's transcript of Alpha
- **WHEN** the app is terminated and launched again
- **THEN** it shows the thread "Alpha" and the status "Online" without the "Pairing code" field, and the message "after relaunch" sent from the app shows in the desktop transcript
- **WHEN** the test stops the relay
- **THEN** the banner shows "Reconnecting (attempt 5)"; the app then goes to the background and comes back, and within 4 seconds the banner shows "Reconnecting (attempt 6)", which the backoff alone shows only 8 seconds or more after attempt 5
- **AND** the test then taps "Simulate network change" (the app runs with `PI_TEST_SEAMS=1`), and within 4 seconds the banner shows "Reconnecting (attempt 7)", which the backoff alone shows only 15 seconds or more after attempt 6
- **AND** the XCUITest run exits with code 0 and the simulator is deleted
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app pairs, follows a thread and reconnects"`

### Requirement: A tapped notification opens its thread and the app keeps running

When the user taps a notification for a thread, the app SHALL open that thread and SHALL keep running, both when the app was in the background and when it was not running. Every notification tap SHALL select the Threads tab, also when its thread is already open.

#### Scenario: A tap opens its thread from the background and from a cold launch

- **WHEN** the desktop end-to-end harness pairs the app on an iOS 26.3 simulator with a desktop that has the thread "Alpha", the app shows Alpha and asks for notification permission, and the test allows it
- **AND** from then on the harness sends the simulator, every 5 seconds with `xcrun simctl push`, the payload `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default","mutable-content":1},"thread":"<Alpha's thread id>"}`
- **AND** the test taps the tab bar button "Settings", waits for `settings-connection`, sends the app to the background and taps the next banner
- **THEN** the app comes to the front, the tab bar button "Threads" is selected, and the thread screen titled "Alpha" shows with a hittable navigation bar, and 3 seconds later it still runs in the foreground
- **WHEN** the test ends the app and taps the next banner
- **THEN** the app starts, shows the thread screen titled "Alpha", and 3 seconds later it still runs in the foreground
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "a notification tap opens its thread from the background and from a cold launch"`

#### Scenario: A tap selects Threads even when its thread is already open

- **WHEN** `PushRouting.opensThread` gets the event of `PushRouting.tapEvent(userInfo: ["thread": "w1:s1"])`, the push token event, and `.foreground`
- **THEN** it is true only for the tap event
- **AND** `CoreShell.send` adds one to its published `threadOpens` counter after it sends an event for which `PushRouting.opensThread` is true, and `RootView` selects the Threads tab through its tab binding on every change of `core.threadOpens`, so the same thread ID opened twice still selects Threads
- **AND** `RootView` has no `.onChange(of: core.view.thread?.id)` observer
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testOnlyANotificationTapOpensTheThreadsTab && node --test --test-name-pattern "glass source" apps/ios/scripts/glass-ui.test.mjs`

### Requirement: Screens do not overlap, clip or have small controls

On the pairing screen, the pairing screen with its error, the scanner, and, for a paired phone whose desktop is unreachable, the thread list and Settings, no element SHALL leave the window sideways, none outside a scroll view SHALL leave it, and no two SHALL overlap. Two elements inside the same navigation bar or tab bar are drawn by the system and are not compared. Every hittable control on these screens SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk the pairing screen, the pairing screen with the error for an empty code, and the scanner, and then, launched with `PI_TEST_SEAMS=1` and the test pairing of `sealed-notice.json`, the thread list and the Settings tab
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high, including the tab bar buttons, `settings-open-ios-settings` and `settings-unpair`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`

### Requirement: UI test runs reuse one simulator per worktree

`ios.mjs test` SHALL run the UI tests on one simulator named `pi-ios-test <repository root>`, created and booted when needed. Before each run it SHALL uninstall `me.kirsteins.pi` and reset the keychain, and it SHALL NOT shut down or delete a simulator that answers. `--ipad` SHALL use `pi-ios-test@ipad <repository root>` (an iPad type) and, without `--only`, run only the iPad test. `prune-simulators` SHALL delete only these simulators, with any suffix, whose folder is gone.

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

#### Scenario: --ipad runs on the worktree's iPad simulator

- **WHEN** `ios.mjs test --ipad --no-build --only <test>` runs with the fake `xcrun`, whose runtime lists an iPhone device type before an iPad device type, and the fake `xcodebuild`
- **THEN** it exits 0, the fake `xcrun` got one `simctl create` with the name `pi-ios-test@ipad <repository root>` and the iPad device type, and `xcodebuild` got the destination `id=<that udid>`
- **WHEN** `ios.mjs test --ipad --no-build` runs with the same fakes and no `--only`
- **THEN** it exits 0, and `xcodebuild` got exactly one `-only-testing:` argument, `-only-testing:PiUITests/GlassTests/testTabsAndSplitOnIPad`, and no `-skip-testing:` argument
- **AND** on a platform without `/usr/bin/lockf` this test is skipped, like the other tests that start a test run
- **Verified by:** `node --test --test-name-pattern="ipad runs on the worktree ipad simulator" apps/ios/scripts/ios.test.mjs`

### Requirement: An iPad in regular width shows the thread list and the open thread side by side

The Threads tab SHALL use a split layout only on an iPad in regular horizontal size class, and today's push navigation everywhere else. The layout SHALL follow the size class. In the split, the sidebar SHALL show the thread list and the detail SHALL show the open thread, with fresh state per thread, or a placeholder. A row tap SHALL send open-thread, except on the open thread's row, which keeps its unsent input. In the push layout, Back SHALL still send close-thread.

#### Scenario: The layout rule picks the split only for an iPad in regular width

- **WHEN** `RootLayout` is built for an iPad with a regular, a compact and no horizontal size class, and for an iPhone with a regular and a compact horizontal size class
- **THEN** it is `split` only for the iPad with the regular size class, and `stack` in the four other cases
- **Verified by:** `node --test --test-name-pattern "root layout" apps/ios/scripts/ipad-layout.test.mjs`

#### Scenario: The root view draws the split for split and keeps the stack and Back for stack

- **WHEN** the root view's source and the built app are checked
- **THEN** `RootView` reads the horizontal size class and the device idiom into `RootLayout`, and inside the Threads tab draws the split for `.split` and the stack for `.stack`
- **AND** it draws a `NavigationSplitView` whose sidebar is `ThreadListView` and whose detail is the open thread's `ThreadScreen` keyed by the thread id, or a "Select a thread" placeholder when no thread is open, and keeps the `NavigationStack` whose dismissal sends `closeThread`
- **AND** `ThreadListView` sends `openThread` from one place only, and only when the tapped row is not the open thread
- **AND** commented-out code does not count for any of these checks
- **AND** the app builds for the simulator under the Swift 6 guardrails, and SwiftLint and swift-format find nothing
- **Verified by:** `node --test --test-name-pattern "root view" apps/ios/scripts/ipad-layout.test.mjs && node apps/ios/scripts/ios.mjs build && pnpm check:ios`
