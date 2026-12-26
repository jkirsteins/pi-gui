## ADDED Requirements

### Requirement: The app requires iOS 26

The targets `Pi`, `PiNotifications` and `PiUITests` SHALL have the deployment target 26.0 in `apps/ios/project.yml`. The core's iOS build in `ios.mjs` SHALL use `IPHONEOS_DEPLOYMENT_TARGET` 26.0. No Swift file of the app, the extension or the UI tests SHALL hold an `#available` or `#unavailable` check for iOS, because there is no older fallback.

#### Scenario: Every target and the core build for iOS 26 and no file checks for an older iOS

- **WHEN** the check reads `apps/ios/project.yml`, `apps/ios/scripts/ios.mjs` and every Swift file under `apps/ios/Pi`, `apps/ios/PiNotifications` and `apps/ios/PiUITests`, with comments removed
- **THEN** the three targets have `deploymentTarget: "26.0"` and no target has another deployment target
- **AND** `ios.mjs` sets `IPHONEOS_DEPLOYMENT_TARGET` to "26.0" and to no other value
- **AND** no Swift file holds `#available(iOS` or `#unavailable(iOS`
- **AND** the check fails when one target says "18.0" or one file holds `if #available(iOS 26`
- **Verified by:** `node --test --test-name-pattern "deployment target" apps/ios/scripts/glass-ui.test.mjs`

### Requirement: A glass tab bar holds Threads, Backlog and Settings, and a New thread button

The threads screen SHALL show a `TabView` with Threads, Backlog and Settings, and a separate New thread button as the search-role tab. Backlog SHALL show only while the core offers the backlog. New thread SHALL open its sheet and keep the selected tab. The bar SHALL minimize on scroll down and hide while a thread is pushed. On iPad it SHALL use the sidebar-adaptable style and keep the split. Pairing has no tab bar. Details are in design.md, decision 2.

#### Scenario: The tabs switch on iPhone, New thread opens its sheet, and a thread hides the bar

- **WHEN** the user taps "Try demo" on an iPhone simulator
- **THEN** the tab bar shows the buttons "Threads", "Backlog" and "Settings", and "Threads" is selected, and the button `new-thread` lies right of "Settings"
- **WHEN** the user taps "Settings"
- **THEN** `settings-connection` shows and "Settings" is selected
- **WHEN** the user taps "Backlog"
- **THEN** the navigation title is "pi-gui" and the row `backlog-row-TASK-12` shows
- **WHEN** the user taps `new-thread`
- **THEN** `new-thread-field` shows; after the sheet is swiped down, "Backlog" is still selected
- **WHEN** the user taps "Threads" and opens "Fix the contact form"
- **THEN** no tab bar button "Settings" is hittable
- **WHEN** the user taps Back
- **THEN** the tab bar button "Settings" is hittable again
- **WHEN** the app is launched again with `PI_TEST_BACKLOG=off`, which makes the shell treat the backlog as not offered, and the user taps "Try demo"
- **THEN** the tab bar shows "Threads" and "Settings" and no "Backlog" button
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/GlassTests/testTabsSwitchAndHideInAThread`

#### Scenario: On iPad the tabs and the side-by-side threads both work

- **WHEN** the UI test runs on an iPad simulator in landscape and the user taps "Try demo"
- **THEN** the test fails unless the device idiom is iPad
- **AND** the tab items `tab-threads`, `tab-backlog`, `tab-settings` and `new-thread` exist (on iPad they draw as sidebar cells), `tab-threads` is selected, and the placeholder "Select a thread" shows next to the row "Fix the contact form"
- **WHEN** the user taps the row "Fix the contact form"
- **THEN** the thread's `composer-field` shows and the row "Add an offline banner" still shows
- **WHEN** the user taps `tab-settings`
- **THEN** `settings-connection` shows
- **WHEN** the user taps `tab-threads`
- **THEN** `composer-field` shows again
- **Verified by:** `node apps/ios/scripts/ios.mjs test --ipad --only PiUITests/GlassTests/testTabsAndSplitOnIPad`

### Requirement: The thread list and the thread screen have modern headers

The thread list SHALL have a large navigation title "Threads" with the banner's title as its subtitle. The title SHALL collapse when the list scrolls. The list SHALL hide the banner block only for a good-tone `Online`, which then shows only in the subtitle. The thread screen SHALL always show its banner, and SHALL have the row's status mark label as its subtitle when the row has a mark. Details are in design.md, decision 4.

#### Scenario: The large title collapses and the thread header names the status

- **WHEN** the user taps "Try demo"
- **THEN** the navigation bar "Threads" holds the static text "Threads" and the static text "Demo"
- **WHEN** the user swipes the thread list up twice
- **THEN** the navigation bar "Threads" is at least 20 points shorter than before
- **WHEN** the user swipes the list down until it is at the top and opens "Add an offline banner"
- **THEN** the navigation bar "Add an offline banner" holds the static text "Running"
- **WHEN** the user taps Back and opens "Approve the dark mode design"
- **THEN** the navigation bar "Approve the dark mode design" holds the static text "Needs you"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/GlassTests/testHeadersShowTheStatus`

#### Scenario: Online hides the list banner and other states show it

- **WHEN** the user taps "Try demo"
- **THEN** the thread list shows `banner` with `banner-title` "Demo"
- **WHEN** the app is launched again with the debug seam `PI_TEST_BANNER=online`, which makes the shell draw the connection as `Online` with the banner "Online" of good tone, and the user taps "Try demo"
- **THEN** the row "Fix the contact form" shows, no `banner` exists, and the navigation bar "Threads" holds the static text "Online"
- **AND** the button "Simulate network change" is not affected by the rule: with `PI_TEST_SEAMS=1` also set, it still shows on the list
- **WHEN** the user opens "Fix the contact form"
- **THEN** `banner` shows with `banner-title` "Online"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/GlassTests/testListBannerShowsOnlyWhenNotOnline`

### Requirement: The glass look and the user bubble come from the iOS 26 APIs

The composer box SHALL draw with `glassEffect`. The root `TabView` SHALL use `tabBarMinimizeBehavior(.onScrollDown)` and `tabViewStyle(.sidebarAdaptable)`. A user message bubble SHALL fill with the accent colour at reduced opacity, have a soft shadow, and enter with a move-from-bottom transition joined with opacity. Settings buttons SHALL use the glass button styles.

#### Scenario: The source uses the glass APIs and the tinted bubble

- **WHEN** the check reads `RootView.swift`, `ComposerBar.swift`, `ThreadScreen.swift`, `MessageView.swift` and `SettingsView.swift` under `apps/ios/Pi/Views`, with comments removed
- **THEN** `RootView.swift` holds `.tabBarMinimizeBehavior(.onScrollDown)`, `.tabViewStyle(.sidebarAdaptable)` and a `Tab(` with `role: .search`
- **AND** `ComposerBar.swift` holds `.glassEffect(`
- **AND** `MessageView.swift` holds `Theme.Palette.accent.opacity(`, `.shadow(` and `.transition(.move(edge: .bottom).combined(with: .opacity))`, and no longer holds `Theme.Palette.surfaceMuted`
- **AND** `SettingsView.swift` holds `.buttonStyle(.glass)`
- **AND** the check fails when any of these is removed
- **Verified by:** `node --test --test-name-pattern "glass source" apps/ios/scripts/glass-ui.test.mjs`

### Requirement: The Settings tab shows the connection, notifications, unpair and About

The Settings tab SHALL be laid out like the Wordlike settings page: each row a title over a grey caption on the left and its value or control on the right, with dividers between groups. The groups SHALL be Connection (the banner title with a tone dot), Notifications (the authorization state and an Open Settings button), Unpair (or Leave the demo, asked in a dialog, sending `Unpair`), and an About footer with Version, Build, Git and Protocol. Details are in design.md, decision 7.

#### Scenario: The Settings rows show the demo's state and Open Settings opens the Settings app

- **WHEN** the user taps "Try demo" on a new simulator and taps the tab "Settings"
- **THEN** `settings-connection` reads "Demo", `settings-notifications` reads "Not asked yet", `settings-version` reads "1.0", `settings-build` reads "1", `settings-git` reads 7 lowercase hex digits, and `settings-protocol` starts with "1 to "
- **AND** each of `settings-connection-row`, `settings-notifications-row` and `settings-unpair-row` holds a title and a caption, and its control or value lies right of its title
- **WHEN** the user taps `settings-open-ios-settings`
- **THEN** the app `com.apple.Preferences` runs in the foreground within 15 seconds
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/SettingsTests/testSettingsShowTheState`

#### Scenario: Leave the demo asks first and returns to the pairing screen

- **WHEN** the user taps "Try demo", the tab "Settings" and `settings-unpair`
- **THEN** a dialog shows the button "Leave" and "Cancel"
- **WHEN** the user taps "Cancel"
- **THEN** `settings-connection` still shows
- **WHEN** the user taps `settings-unpair` and then "Leave"
- **THEN** within 10 seconds the "Pairing code" field and the "Try demo" button show, the banner reads "Not paired", and no tab bar exists
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/SettingsTests/testLeaveTheDemoAsksAndShowsPairing`

### Requirement: The core's Unpair event forgets the pairing

The core SHALL have the event `Unpair`. When paired, in any connection state, it SHALL end the session, close the socket, forget the credentials and the mirrored threads, send the store effect `Delete`, stop reconnecting and show the pairing screen as `Unpaired`. In the demo it SHALL end the demo with no store effect. Otherwise it SHALL do nothing. Details are in design.md, decision 8.

#### Scenario: Unpair deletes the credentials, stops reconnecting and ends the demo

- **WHEN** a core paired online with the fake desktop gets `Unpair`
- **THEN** the connection is `Unpaired`, the screen is `Pairing { busy: false }`, the pairing error is none, the projects are empty and no thread is open
- **AND** the last store operation is `Delete`, the fake store holds nothing, and the socket got `Close`
- **AND** after the clock moves 10 minutes and the app comes to the foreground, the core asked for no new socket
- **WHEN** a core that was paired and is reconnecting gets `Unpair`
- **THEN** the connection is `Unpaired` and the store holds nothing
- **WHEN** a core in the demo gets `Unpair`
- **THEN** the connection is `Unpaired`, the screen is `Pairing { busy: false }`, no store operation was sent, and after the clock moves 5 seconds the projects are still empty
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

### Requirement: The app and its Rust core build and test from the command line

The repository SHALL have a SwiftUI app in `apps/ios` with bundle id `me.kirsteins.pi` that holds no business logic. `ios.mjs build` SHALL build the core, its Swift bindings, the app and its UI tests for the simulator. `ios.mjs test` SHALL run the UI tests and fail when a test fails. The app's `Info.plist` SHALL carry the 7-character git commit as `PiGitCommit` (design.md, decision 9).

#### Scenario: One command builds the app with the core and its bindings

- **WHEN** `node apps/ios/scripts/ios.mjs build` runs
- **THEN** it deletes and regenerates `apps/ios/generated`, regenerates `apps/ios/Pi.xcodeproj`, and builds the app and the UI test bundle for the iOS simulator
- **AND** it exits non-zero unless the built app's `Info.plist` has the bundle id `me.kirsteins.pi`, a non-empty `NSCameraUsageDescription`, and `PiGitCommit` equal to the first 7 characters of `git rev-parse HEAD`
- **Verified by:** `node apps/ios/scripts/ios.mjs build`

### Requirement: Screens do not overlap, clip or have small controls

On pairing, the thread list, a thread screen and Settings, no element SHALL leave the window sideways, none outside a scroll view SHALL leave it, and no two SHALL overlap. Scroll content MAY pass under the bars, the banner and the composer. Every hittable control on pairing and Settings, every thread row, every tab bar button, and every button in a thread's navigation bar or composer box SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk pairing, the thread list, the thread "Approve the dark mode design" with its card row, the running thread "Add an offline banner", and the Settings tab
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high, including the chevron, the x, the card's options, the `+` button, the primary button, the tab bar buttons, `new-thread`, `settings-open-ios-settings` and `settings-unpair`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`

### Requirement: UI test runs reuse one simulator per worktree

`ios.mjs test` SHALL run the UI tests on one simulator named `pi-ios-test <repository root>`, created and booted when needed. Before each run it SHALL uninstall `me.kirsteins.pi` and reset the keychain, and it SHALL NOT shut down or delete the simulator. `--ipad` SHALL do the same on `pi-ios-test@ipad <repository root>`, made from an iPad device type. `prune-simulators` SHALL delete only these simulators, with any suffix, whose folder is gone.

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
- **Verified by:** `node --test --test-name-pattern="ipad runs on the worktree ipad simulator" apps/ios/scripts/ios.test.mjs`

### Requirement: The phone has a New thread sheet and shows project icons

The tab bar SHALL have the New thread button `new-thread` when a start is possible. Its sheet SHALL show a project picker, only the choices the project offers, a message field and Send, disabled for blank text. It SHALL show the desktop's error and close when the new thread opens. Picker rows and thread list project headers SHALL show the project icon, or a folder symbol when there is none or it failed.

#### Scenario: The New thread sheet offers only the project's choices, shows errors and opens the new thread

- **WHEN** the app runs the demo
- **THEN** the thread list's header icon `list-icon-demo-pi-gui` has the accessibility value "image" and `list-icon-demo-website` has "folder"
- **WHEN** the user taps `new-thread`
- **THEN** the sheet shows `picker-icon-demo-pi-gui` with the value "image" and `picker-icon-demo-website` with "folder"
- **WHEN** the user picks "website"
- **THEN** neither `new-thread-environment` nor `new-thread-kind` exists
- **WHEN** the user picks "pi-gui"
- **THEN** `new-thread-environment` shows Worktree selected and `new-thread-kind` shows Spec selected; after tapping Local, `new-thread-kind` does not exist; after tapping Worktree it exists again
- **AND** `new-thread-send` is disabled while `new-thread-field` is empty
- **WHEN** the user types "fail" and taps Send
- **THEN** `new-thread-error` reads "The demo refused this start." and the sheet stays open
- **WHEN** the user replaces the text with "Build it", taps Plan and taps Send
- **THEN** the sheet closes and the thread screen opens with the navigation title "Build it" and `composer-field`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetAndProjectIcons`

### Requirement: The banner takes its own space above the transcript

On a thread screen the banner SHALL sit under the navigation bar in the transcript's top inset. The transcript SHALL reach under the header and the composer, so its content scrolls under both. Scrolled to its top, its first item SHALL start at or below the banner and be hittable, with the keyboard closed or open. A drag from the top of the transcript SHALL scroll it.

#### Scenario: The first item sits below the banner with the keyboard closed

- **WHEN** the user taps "Try demo", opens "Approve the dark mode design" and scrolls the transcript to its top
- **THEN** the transcript's top edge is above the banner's (`banner`) top edge and its bottom edge is below the top edge of `composer-field`
- **AND** the top edge of the first item (`message-0`) is at or below the bottom edge of the banner, within 0.5 points
- **AND** the first item is hittable
- **AND** after a drag that starts 2 percent below the banner's bottom edge and moves 80 points up, the first item is gone or is more than 30 points higher than before
- **Verified by:** `pnpm check:ios && node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBanner`

#### Scenario: The first item sits below the banner with the keyboard open

- **WHEN** the user taps "Try demo", opens "Approve the dark mode design", scrolls the transcript to its top, and then taps the composer field so the keyboard opens
- **THEN** while the keyboard is open, the transcript's top edge is above the banner's top edge, and the top edge of the first item (`message-0`) is at or below the bottom edge of the banner, within 0.5 points
- **AND** the first item is hittable
- **AND** the keyboard is still open when a drag starts 2 percent below the banner's bottom edge and moves 80 points up, and after the drag the first item is gone or is more than 30 points higher than before
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBannerWithKeyboard`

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

### Requirement: The backlog sheet lists a project's tasks with the desktop's controls

When the core offers the backlog, the Backlog tab SHALL show it, sending `OpenBacklog` when selected and `CloseBacklog` when left. It SHALL draw the core's backlog view: project picker, search, sort with "show done", grouping, a filter menu, a chip per active filter with "Clear all", group headers and task rows. Each control SHALL send its event to the core. The demo backlog and the details are those of the earlier backlog change.

#### Scenario: The backlog controls change the demo's list

- **WHEN** the app runs the demo and the user taps the tab bar button "Backlog"
- **THEN** the title is "pi-gui", the headers `backlog-group-To Do` and `backlog-group-In Progress` show, and the rows `backlog-row-<id>` are, from top to bottom, TASK-15, TASK-40, TASK-40.1 and TASK-12
- **WHEN** the user opens `backlog-project`
- **THEN** it offers "pi-gui"
- **WHEN** the user picks "ID" in `backlog-sort` and "No grouping" in `backlog-group`
- **THEN** no `backlog-group-` header shows, and the rows are TASK-12, TASK-15, TASK-40 and TASK-40.1
- **WHEN** the user picks "Show done tasks" in `backlog-sort`
- **THEN** the rows are TASK-11, TASK-12, TASK-15, TASK-40 and TASK-40.1
- **WHEN** the user picks "Priority" in `backlog-group`
- **THEN** the headers `backlog-group-High`, `backlog-group-Medium`, `backlog-group-Low` and `backlog-group-No priority` show, and the rows are TASK-12, TASK-11, TASK-15, TASK-40 and TASK-40.1
- **WHEN** the user picks "Feature" in `backlog-filter`
- **THEN** the rows are TASK-12 and TASK-11, and the chip `backlog-chip-Type:feature` reads "Type: Feature"
- **WHEN** the user picks "Medium" in `backlog-filter`
- **THEN** the only row is TASK-11
- **WHEN** the user taps `backlog-chips-clear`
- **THEN** no `backlog-chip-` chip shows, and the rows are TASK-12, TASK-11, TASK-15, TASK-40 and TASK-40.1
- **WHEN** the user picks "Epic" in `backlog-filter`
- **THEN** the only row is TASK-40
- **WHEN** the user taps `backlog-chip-type-flag:epic`
- **THEN** no `backlog-chip-` chip shows, and the five rows show again
- **WHEN** the user picks "v1" in `backlog-filter`
- **THEN** the rows are TASK-12, TASK-11 and TASK-15
- **WHEN** the user picks "v1" again and then "ios" in `backlog-filter`
- **THEN** the rows are TASK-12 and TASK-11
- **WHEN** the user picks "ios" again and then "Blocked" in `backlog-filter`
- **THEN** the only row is TASK-15, and `backlog-row-TASK-15-blocked` shows
- **WHEN** the user picks "Blocked" again and types "docs" in the search field
- **THEN** the rows are TASK-40 and TASK-40.1
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testBacklogListControls`

### Requirement: A thread row's task ID opens the task's detail

When the core offers the backlog, a thread row's backlog task ID SHALL be its own button. A tap on it SHALL select the Backlog tab on that task's detail, and SHALL NOT open the thread. The detail SHALL show every property and section the core gives, and a link SHALL open the linked task. Details are in the earlier backlog change's design, decisions 8 and 10.

#### Scenario: The task ID of a demo thread opens its detail with every section

- **WHEN** the app runs the demo and the user taps `thread-demo-1-task`
- **THEN** the tab bar button "Backlog" is selected
- **AND** `backlog-detail-id` reads "TASK-12", `backlog-detail-title` "Add an offline banner", `backlog-detail-status` "In Progress", `backlog-detail-priority` "High", `backlog-detail-type` "Feature" and `backlog-detail-milestone` "v1"
- **AND** `backlog-label-ios`, `backlog-label-ui` and `backlog-link-TASK-11` show
- **AND** `backlog-section-description` holds the text "Show it at the top", `backlog-section-criteria` holds `backlog-criterion-0` with the value "checked" and `backlog-criterion-1` with the value "unchecked", `backlog-section-plan`, `backlog-section-notes` and `backlog-section-summary` show, `backlog-section-comments` holds the text "Looks good on iPad too.", and `backlog-section-references` holds the text "apps/ios/Pi/Views/BannerBar.swift"
- **AND** `composer-field` does not show
- **WHEN** the user taps `backlog-link-TASK-11`
- **THEN** `backlog-detail-id` reads "TASK-11", and `backlog-section-description` holds the text "A demo task."
- **WHEN** the user goes back
- **THEN** the row `backlog-row-TASK-12` shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadTaskOpensItsDetail`
