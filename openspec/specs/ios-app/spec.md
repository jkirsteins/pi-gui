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

With no stored pairing the app SHALL show the pairing screen: a "Pairing code" field, a Pair button, a "Scan QR code" button and a "Try demo" button. Pair SHALL send the field's text to the core's `Pair` event. The scanner SHALL send the first QR code it reads to the same event and close. A debug build SHALL take the scanner's result from the launch environment variable `PI_TEST_SCAN_RESULT` when it is set, instead of the camera. The pairing screen SHALL show the core's pairing error.

#### Scenario: Paste and scan both feed the pairing, and a bad code shows an error

- **WHEN** the app starts on a new simulator
- **THEN** it shows the banner "Not paired", the "Pairing code" field and the buttons Pair, "Scan QR code" and "Try demo"
- **WHEN** the user types `not a code` into the field and taps Pair
- **THEN** the screen shows "This is not a pi-gui pairing code." and still shows the "Pairing code" field
- **WHEN** the app starts again with `PI_TEST_SCAN_RESULT` set to `still not a code`, and the user taps "Scan QR code"
- **THEN** the scanner closes and the screen shows "This is not a pi-gui pairing code."
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testPasteAndScanFeedPairing`

### Requirement: The banner and the thread list draw the core's view

The thread list SHALL show a header per project, then the project's threads in the core's order. A row SHALL show the core's status mark, the title, the backlog task and the stage badge. Tapping a row SHALL open the thread.

#### Scenario: Try demo shows the thread list grouped by project

- **WHEN** the user taps "Try demo"
- **THEN** the banner reads "Demo"
- **AND** the project header "pi-gui" is followed by the row "Add an offline banner" with the mark "Running", the task "TASK-12" and the badge "Build", then the row "Approve the dark mode design" with the mark "Needs you", the task "TASK-15" and the badge "Design"
- **AND** the project header "website" is below both "pi-gui" rows and is followed by the row "Fix the contact form" with no mark and the badge "Review", then the row "Update dependencies" with the mark "Failed" and no badge
- **WHEN** the user taps the row "Fix the contact form"
- **THEN** the thread screen titled "Fix the contact form" shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test`

### Requirement: An opened thread shows the live transcript

The thread screen SHALL draw the core's items in order: user messages as their plain text, assistant replies as their markdown blocks, and tool groups as compact rows. A reply SHALL never be wider than the screen: a long code line and a wide table scroll sideways. A tool group of more than one row SHALL be collapsed to its summary until the user taps it. When the top of the transcript shows and older entries exist, the app SHALL send `LoadOlder`.

#### Scenario: The running demo thread streams and loads older entries on scroll

- **WHEN** the user taps "Try demo" and opens "Add an offline banner"
- **THEN** the last assistant message `message-44` grows while the thread runs, and the composer shows Steer, Queue and Stop and no Send
- **AND** within 60 seconds the reply finishes and the composer shows Send
- **WHEN** the user scrolls to the top of the transcript, up to 20 times
- **THEN** the text "Question 0" shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testOpenThreadStreamsAndLoadsOlder`

#### Scenario: The streaming reply stays inside the window as it grows

- **WHEN** the user taps "Try demo" and opens "Add an offline banner"
- **THEN** the frame of `message-44`, read every half second while the composer shows Stop, lies inside the window's width every time
- **AND** after the reply finishes, its frame is taller than at the start, and the code line `expect(response.status).toBe(200);` shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testStreamingReplyStaysInsideTheWindow`

#### Scenario: A run of tool calls shows as one row that expands

- **WHEN** the user taps "Try demo" and opens "Fix the contact form"
- **THEN** a row "3 tool calls" shows, and the texts "Read src/form.ts", "Ran pnpm test" and "Edited src/form.ts" do not show
- **WHEN** the user taps "3 tool calls"
- **THEN** the three texts show
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testToolCallsFold`

### Requirement: The composer sends, steers, queues and stops

Without input, the primary button SHALL be Stop when the core allows stop. With input, it SHALL be Steer when the core allows steer, with a Queue button next to it when the core allows queue. Otherwise it SHALL be Send, enabled if the core allows send and there is input. Input is non-blank text or a ticked card option. A pending command or answer SHALL show a spinner. A stale composer SHALL be disabled. Its error SHALL show above the box. A streaming reply SHALL show an activity mark.

#### Scenario: The composer drives the demo thread

- **WHEN** the user taps "Try demo" and opens "Add an offline banner"
- **THEN** the running spinner and the streaming mark of the streaming reply show, and the composer shows Stop and no Send, Steer or Queue
- **WHEN** the user types "Use X"
- **THEN** the composer shows Steer and Queue and no Stop
- **WHEN** the user taps Steer
- **THEN** "Use X" shows as a message within 3 seconds, the field is empty, and the composer shows Stop
- **WHEN** the user taps Stop
- **THEN** within 10 seconds the composer shows Send and no Stop, and the running spinner and the streaming mark are gone
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerSteersQueuesAndStopsWhileRunning`

#### Scenario: A stale or pending composer shows it

- **WHEN** the app is launched with the debug test seam `PI_TEST_COMPOSER=stale`, and the user starts the demo, opens "Approve the dark mode design" and types nothing
- **THEN** the field, Send, the chevron, the x and the option "Confirm" are disabled, and the error "Not confirmed: the connection was lost." shows above the composer box
- **WHEN** the app is launched with `PI_TEST_COMPOSER=pending`, and the user starts the demo and opens the same thread
- **THEN** the primary button shows the pending spinner and is disabled, and the card row shows its pending spinner
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerShowsStaleAndPending`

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

### Requirement: Assistant replies draw as markdown

The app SHALL draw each block of a reply: headings, paragraphs, list items with their marker or a checkbox, quotes, code lines coloured by token class, tables, footnotes and rules. Swift SHALL build text from span text only (`AttributedString(span.text)`) and SHALL NOT parse markdown. Only a span with a link SHALL be a link, and a link SHALL open in the system browser.

#### Scenario: The demo reply draws its markdown blocks

- **WHEN** the user taps "Try demo" and opens "Fix the contact form"
- **THEN** the heading "Fixed the contact form", the task item "Update the endpoint" and the code line `return fetch("/api/contact", { method: "POST", body: form });` show
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMarkdownReplyDrawsBlocks`

#### Scenario: Only the safe link is a link, and it opens Safari

- **WHEN** the user taps "Try demo" and opens "Fix the contact form"
- **THEN** a link "form docs" exists, and no link "unsafe link" exists while a text containing "unsafe link" shows
- **WHEN** the user taps the link "form docs"
- **THEN** Safari (`com.apple.mobilesafari`) runs in the foreground within 15 seconds
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMarkdownLinksOpenOnlyWhenSafe`

#### Scenario: A wide table scrolls sideways

- **WHEN** the user taps "Try demo" and opens "Fix the contact form"
- **THEN** the table's last header "Notes" lies outside the window
- **WHEN** the user swipes left on the table, at most three times
- **THEN** "Notes" lies inside the window
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWideTableScrollsSideways`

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

### Requirement: A question shows in the transcript, and the card at the end of the transcript answers it

The thread screen SHALL draw each question item where it was asked, with its subtask label, heading, and "Waiting for your answer" or its outcome. A waiting question SHALL show its sections; an answered one SHALL show them after a tap. A tap on a section SHALL load it. While the core shows a card, a card at the end of the transcript SHALL show its subtask label, heading, options with a tick, and its close button. The composer's Send SHALL send the answer.

#### Scenario: The demo approval is read and answered with an option and text, with text alone, and cancelled

- **WHEN** the user taps "Try demo"
- **THEN** the row "Approve the dark mode design" shows "Needs you"
- **WHEN** the user opens it
- **THEN** the card bar shows "TASK-15 Dark mode", the heading "Approve the dark mode design", the option "Confirm" and "Cancel", and the composer shows Send and no Steer or Queue
- **AND** question 6 shows "TASK-15 Dark mode", "Waiting for your answer" and the text "Switch the app to a dark theme when the system is dark."
- **WHEN** the user taps the section "Design"
- **THEN** "End of the design." shows
- **WHEN** the user taps "Confirm", types "Ship it" and taps Send
- **THEN** the card bar is gone, question 6 shows the outcome "Confirm", "Ship it" shows as a message, and the text "Switch the app to a dark theme when the system is dark." no longer shows
- **AND** after a tap on question 6 the text "Switch the app to a dark theme when the system is dark." shows again
- **AND** back in the thread list the row "Approve the dark mode design" does not show "Needs you"
- **WHEN** the app is launched again, the user starts the demo, opens the thread, types "Not yet" and taps Send
- **THEN** question 6 shows the outcome "Not answered"
- **WHEN** the app is launched again, the user starts the demo, opens the thread and taps "Cancel"
- **THEN** the card bar is gone and question 6 shows the outcome "Cancel"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testDemoApprovalIsReadAndAnswered`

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

### Requirement: Back in a thread screen returns to the thread list

Tapping the navigation bar's Back button in a thread screen SHALL close the thread and show the thread list.

#### Scenario: Back returns to the list, twice

- **WHEN** the user starts the demo, opens "Approve the dark mode design" and taps Back
- **THEN** the composer is gone and the thread list shows the row "Approve the dark mode design"
- **WHEN** the user opens "Add an offline banner" and taps Back
- **THEN** the composer is gone and the thread list shows the row "Add an offline banner"
- **Verified by:** `node apps/ios/scripts/ios.mjs test`

### Requirement: Screens do not overlap, clip or have small controls

On pairing, the thread list and a thread screen, no element SHALL leave the window from left to right, no element outside a scroll view SHALL leave the window, and no two elements SHALL overlap. Thread list content MAY scroll under the navigation bar and the banner. Every hittable button, text field, link and switch on pairing, every thread row, and every button in a thread screen's navigation bar or composer box SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk pairing, the thread list, the thread "Approve the dark mode design" with its card row, and the running thread "Add an offline banner"
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high, including the chevron, the x, the card's options, the `+` button and the primary button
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

### Requirement: The composer looks like the desktop composer

The composer SHALL be one rounded framed box holding, from the top, a growing multi-line field with the desktop placeholder, and a bottom row. The bottom row SHALL hold the model and thinking chips (display only, each when the core gives a value), a spinner while the thread runs, a disabled `+` button and the primary button. The card row SHALL show its options when the card appears, a chevron that hides and shows them, and an x that closes the card.

#### Scenario: The idle demo thread with a card shows the desktop's composer parts

- **WHEN** the user taps "Try demo" and opens "Approve the dark mode design"
- **THEN** the field shows the placeholder "Ask pi to inspect the repo, run a fix, or continue the current thread...", the chips show "claude-bridge:claude-opus-5-5" and "medium", the `+` button exists and is disabled, Send exists and is disabled, and there is no Stop and no running spinner
- **AND** the card row shows the heading "Approve the dark mode design", the option "Confirm", the chevron, and the x with the label "Cancel"
- **WHEN** the user taps the chevron
- **THEN** "Confirm" is gone and the heading still shows
- **WHEN** the user taps the chevron again and types "Ship it"
- **THEN** "Confirm" shows and Send is enabled
- **WHEN** the user types 2 more lines
- **THEN** the field is taller than it was when empty
- **WHEN** the user types 8 more lines, and then 4 more
- **THEN** the field's height after the last 4 lines equals its height before them, because it stops growing at 6 lines
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerLooksLikeTheDesktop`

### Requirement: The transcript draws like the desktop, with images and diagrams

The transcript SHALL draw user messages as markdown bubbles with attachment thumbnails, replies as markdown, tool rows with glyph, label and meta text, and worked lines. An image SHALL show a placeholder while it loads, then the image. A failed image SHALL show its alt text and source; a failed diagram its source and error line. The demo SHALL show each of these, with one slow image.

#### Scenario: The demo thread draws its images, diagrams, tool rows and worked line

- **WHEN** the user taps "Try demo" and opens "Update dependencies"
- **THEN** the attachment thumbnail of the user message and the reply's local image show as loaded images
- **AND** the missing local image shows its alt text and its path, and the remote image shows its alt text and its URL
- **AND** the first diagram shows as a loaded image, and the broken diagram shows its source and a line that starts with "Diagram could not be rendered: "
- **AND** the worked line reads "Worked for 2m 5s", and the failed tool row's meta text ends with "failed"
- **WHEN** the user goes back and opens "Fix the contact form"
- **THEN** its chart image shows the loading placeholder
- **AND** within 20 seconds it shows as a loaded image
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTranscriptDrawsLikeTheDesktop`

### Requirement: The card's options tick like the desktop's checkbox rows

Each option of the card at the end of the transcript SHALL draw as the desktop's option row: a rounded mark box, filled with a check when ticked, and the option's label, the whole row one button at least 44 points high. A tap SHALL tick the option, and a tap on the ticked option SHALL untick it. The row SHALL report itself as selected while ticked. The card row's frame, heading, chevron and dismiss button are TASK-360.32.

#### Scenario: An option ticks and unticks

- **WHEN** the user opens the demo thread "Approve the dark mode design" and taps the option "Confirm"
- **THEN** the option's button is selected and its value is "checked"
- **WHEN** the user taps it again
- **THEN** it is not selected and its value is "unchecked"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testCardOptionsTickLikeCheckboxes`

### Requirement: Transcript controls are at least 44 points

Every hittable button in a thread's transcript SHALL be at least 44 x 44 points: tool group folds, question record toggles, section buttons and any other button there.

#### Scenario: Every transcript button is big enough to tap

- **WHEN** the UI test opens the demo threads "Approve the dark mode design", "Fix the contact form" and "Update dependencies", and in each scrolls the transcript from top to bottom
- **THEN** every hittable button inside the transcript is at least 44 points wide and 44 points high
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testTranscriptControlsAreBigEnoughToTap`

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

### Requirement: The composer shows its attachments, the attach menu and the upload progress

The composer SHALL show each image attachment as a thumbnail and each file as a chip with its name and size, each with a remove button of at least 44 by 44 points. When the core allows attachments, the attach button SHALL open a menu with "Photo Library", "Choose File" and, on a device with a camera, "Take Photo". While an upload runs, the composer SHALL show "Uploading <current> of <count> - <percent>%".

#### Scenario: The composer draws attachments with remove buttons, the attach menu and the upload progress

- **WHEN** the demo starts with `PI_TEST_COMPOSER` set to "attachments", which shows an image attachment 1 "photo.jpg" of 1000 bytes and a file attachment 2 "notes.txt" of 2048 bytes and allows attachments, and the user opens the thread `demo-3`
- **THEN** the composer shows `attachment-1` labelled "photo.jpg" and `attachment-2` whose label holds "notes.txt" and "2 KB"
- **AND** `attachment-remove-1` and `attachment-remove-2` are hittable, labelled "Remove photo.jpg" and "Remove notes.txt", and at least 43.5 by 43.5 points
- **AND** the send button is enabled while the text field is empty
- **WHEN** the user taps `composer-attach`
- **THEN** the buttons "Photo Library" and "Choose File" show
- **WHEN** the app starts again with `PI_TEST_COMPOSER` set to "uploading", which shows upload 1 of 2 at 47 percent, and the user opens `demo-3`
- **THEN** `composer-upload` shows with the label "Uploading 1 of 2 - 47%", and the send button is not enabled
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerShowsAttachmentsAndUploadProgress`

### Requirement: The thread screen shows pill rows and a read-only box for workers

The thread screen SHALL draw the core's `pills` as a row of buttons above the composer, with the selected pill marked. A tap SHALL open that thread. For `read_only`, the screen SHALL draw its notice and one button with its `button` label that opens its `target`, in place of the composer. A list row SHALL draw rolled-up running as a grey spinner. The demo SHALL have a workflow "Run epic TASK-30" whose subtask lead has a designer and a running implementer, all three with `workflow_thread`.

#### Scenario: Workflow pills open the subtask lead, a worker pill is read-only, and Chat with Lead returns

- **WHEN** the user taps "Try demo"
- **THEN** the thread list shows "Run epic TASK-30" with the mark "Running in subthreads", and no row for `demo-5`, `demo-6` or `demo-7`
- **WHEN** the user opens "Run epic TASK-30"
- **THEN** the pills "Workflow" and "TASK-30.1" show in that order above the composer field, only "Workflow" is selected, and the "TASK-30.1" pill has the value `running-rolled-up`
- **WHEN** the user taps the "TASK-30.1" pill
- **THEN** within 10 seconds the pills `pill-demo-8` "Workflow", `pill-demo-5` "Lead", `pill-demo-6` "Designer" and `pill-demo-7` "Implementer" show in that order on one line (the same vertical centre) above the notice, only "Lead" is selected, the "Implementer" pill has the value `running`, the notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." and the "Chat with Workflow" button show, and neither the composer field nor a "Chat with Lead" button exists
- **WHEN** the user taps the "Designer" pill
- **THEN** within 10 seconds only "Designer" is selected, `pill-demo-8` "Workflow" is still the leftmost pill, the same notice and the "Chat with Workflow" button show, and neither the composer field nor a "Chat with Lead" button exists
- **WHEN** the user taps the "Implementer" pill
- **THEN** within 10 seconds only "Implementer" is selected, `pill-demo-8` "Workflow" is still the leftmost pill, the same notice and the "Chat with Workflow" button show, and neither the composer field nor a "Chat with Lead" button exists
- **WHEN** the user taps the "Workflow" pill
- **THEN** within 10 seconds the composer field shows, `pill-demo-8` is labelled "Workflow" and is selected, `pill-demo-5` is labelled "TASK-30.1", and the notice does not exist
- **WHEN** the user taps the "TASK-30.1" pill and then "Chat with Workflow"
- **THEN** within 10 seconds the composer field shows, `pill-demo-8` is selected, and the notice does not exist
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker`

### Requirement: A pill row wider than the screen scrolls on one line

The pill row SHALL stay one line that scrolls sideways, and SHALL never wrap. It SHALL fade any edge that cuts pills off. It SHALL scroll the selected pill into view when the thread opens and when the selection changes. When a pill that needs the user is out of view, a needs-you dot SHALL show at that edge. The demo SHALL have a task whose pills are wider than any iPhone screen.

#### Scenario: An overflowing pill row fades, scrolls the selected pill into view and points to an off-screen needs-you pill

- **WHEN** the user taps "Try demo" and opens "Write the release notes"
- **THEN** the pill row's value is `fade-trailing`, the pill "Lead" is selected and lies inside the window, all pills share one line (the same vertical centre), and the trailing needs-you dot shows while the leading one does not
- **WHEN** the user swipes the pill row to its end and taps the pill "Spell check the release notes before they ship"
- **THEN** within 10 seconds that pill is selected and lies inside the window, the pill row's value is `fade-leading`, and neither needs-you dot shows
- **WHEN** the user taps "Chat with Lead"
- **THEN** within 10 seconds "Lead" is selected and lies inside the window, the pill row's value is `fade-trailing`, and the trailing needs-you dot shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker`

### Requirement: The phone has a New thread sheet and shows project icons

The thread list SHALL have a New thread button when a start is possible. Its sheet SHALL show a project picker, only the choices the project offers, a message field and Send, disabled for blank text. It SHALL show the desktop's error and close when the new thread opens. Picker rows and thread list project headers SHALL show the project icon, or a folder symbol when there is none or it failed.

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

### Requirement: The demo has a task lead that runs a workflow, and its row holds both lists

The demo SHALL have a task lead "Plan the docs site" that also runs a workflow. Its pill row SHALL show the core's combined `pills`: its own pills, then its subtask lead pills, on the one sideways-scrolling line of the existing pill row. Its subtask lead SHALL show the "Workflow" pill of "Plan the docs site" first and SHALL be read-only.

#### Scenario: The combined row opens a worker read-only and a subtask lead with its own pills

- **WHEN** the user taps "Try demo" and opens "Plan the docs site"
- **THEN** the pills "Lead", "Designer" and "TASK-40.1" show in that order on one line above the composer field, only "Lead" is selected, and no pill is labelled "Workflow"
- **WHEN** the user taps the "Designer" pill
- **THEN** within 10 seconds only "Designer" is selected, the "Lead" and "TASK-40.1" pills still show, the "Chat with Lead" button shows, and the composer field does not exist
- **WHEN** the user taps the "TASK-40.1" pill
- **THEN** within 10 seconds the "Chat with Workflow" button shows, the composer field does not exist, `pill-demo-14` is labelled "Lead" and is selected, `pill-demo-12` is labelled "Workflow" and lies left of it on the same line, and the "Designer" pill of "Plan the docs site" does not exist
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow`

### Requirement: A downward drag on the transcript closes the keyboard

While the keyboard is open, the transcript SHALL close it interactively. A drag that moves down from the transcript into the keyboard SHALL pull the keyboard down with the finger, and the keyboard SHALL close when the finger lifts.

#### Scenario: Dragging the transcript down closes the keyboard

- **WHEN** the user taps "Try demo", opens "Approve the dark mode design" and taps the composer field
- **THEN** the keyboard shows
- **WHEN** the user presses the middle of the transcript and drags slowly down to the bottom edge of the window
- **THEN** within 5 seconds the keyboard is gone
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTranscriptDragClosesTheKeyboard`

### Requirement: The card is the last item of the transcript

While the core shows a card, the thread screen SHALL draw it as the last item inside the transcript, not in the composer or the read-only box. The card SHALL show every option at full height, with no scroll area of its own. When the transcript is at the bottom and the keyboard opens or a card arrives, the transcript SHALL stay at the bottom. Scrolling up SHALL move the card out of view; scrolling back down SHALL show it again.

#### Scenario: A card with many options is reachable with the keyboard open

- **WHEN** the demo runs with the debug seam `PI_TEST_COMPOSER=many-options`, so the card has the 10 options "Option 1" to "Option 10", and the user opens "Approve the dark mode design" and taps the composer field
- **THEN** the keyboard shows
- **AND** the card's heading and its 10 options are inside the transcript scroll view and not inside the composer, and the card's options hold no scroll view
- **AND** within 2 seconds the last option is hittable without any scrolling, its frame lies inside the transcript's frame, and its bottom is above the top of the composer
- **WHEN** the user drags inside the transcript, in short slow drags that stay above the keyboard, to reach each option
- **THEN** each of the 10 options becomes hittable, is at least 44 points high, and the keyboard is still open
- **WHEN** the user swipes down on the transcript 3 times
- **THEN** the last option is not hittable
- **WHEN** the user swipes up on the transcript, up to 10 times, until the last option is hittable
- **THEN** the last option is hittable
- **WHEN** the user drags until the first option is hittable and taps it
- **THEN** within 5 seconds the first option's value is "checked"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testCardIsTheLastItemOfTheTranscript`

#### Scenario: A card that arrives while the keyboard is open shows at the bottom

- **WHEN** the demo runs with the debug seam `PI_TEST_COMPOSER=many-options,late-card`, so the card shows 3 seconds after the thread screen appears, and the user opens "Approve the dark mode design"
- **THEN** the card's heading does not exist
- **WHEN** the user taps the composer field
- **THEN** the keyboard shows
- **AND** within 10 seconds the card's last option exists, and within 2 more seconds it is hittable without any scrolling, its frame lies inside the transcript's frame, its bottom is above the top of the composer, and the keyboard is still open
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLateCardShowsAtTheBottom`

#### Scenario: A read-only thread shows the card in the transcript above the read-only box

- **WHEN** the demo runs with the debug seam `PI_TEST_COMPOSER=read-only`, so the thread gets a read-only notice, and the user opens "Approve the dark mode design"
- **THEN** the notice "Subagents are read-only. The Lead Agent coordinates with them as necessary." shows and the composer field does not exist
- **AND** the card's heading and the option "Confirm" are inside the transcript scroll view, the option is hittable, and its bottom is above the top of the notice
- **WHEN** the user taps "Confirm"
- **THEN** within 5 seconds its value is "checked", and the read-only box shows a Send button whose top is below the bottom of "Confirm"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testReadOnlyThreadShowsTheCardInTheTranscript`

### Requirement: The banner takes its own space above the transcript

On a thread screen the connection banner SHALL sit between the navigation bar and the transcript and SHALL take its own layout space. The transcript's scroll view SHALL start at or below the banner's bottom edge, with the keyboard closed and with the keyboard open. When the transcript is scrolled to its top, its first item SHALL start at or below the banner's bottom edge and SHALL be hittable. A drag that starts at the top of the transcript SHALL scroll it.

#### Scenario: The first item sits below the banner with the keyboard closed

- **WHEN** the user taps "Try demo", opens "Approve the dark mode design" and scrolls the transcript to its top
- **THEN** the transcript's top edge and the top edge of the first item (`message-0`) are at or below the bottom edge of the banner (`banner`), within 0.5 points
- **AND** the first item is hittable
- **AND** after a drag that starts 2 percent down the transcript and moves 80 points up, the first item is gone or is more than 30 points higher than before
- **Verified by:** `pnpm check:ios && node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBanner`

#### Scenario: The first item sits below the banner with the keyboard open

- **WHEN** the user taps "Try demo", opens "Approve the dark mode design", scrolls the transcript to its top, and then taps the composer field so the keyboard opens
- **THEN** while the keyboard is open, the transcript's top edge and the top edge of the first item (`message-0`) are at or below the bottom edge of the banner (`banner`), within 0.5 points
- **AND** the first item is hittable
- **AND** the keyboard is still open when a drag starts 2 percent down the transcript and moves 80 points up, and after the drag the first item is gone or is more than 30 points higher than before
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBannerWithKeyboard`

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

`PushRegistrar` (`apps/ios/Pi/Shell/PushRouting.swift`) SHALL ask its notification center for permission once per launch, the first time the view shows the thread list with a connection other than the demo, and never when the environment has `PI_TEST_SEAMS=1`. When permission is granted, it SHALL register for remote notifications. When it is refused, it SHALL NOT register.

#### Scenario: Permission is asked once when paired, and registration follows only a yes

- **WHEN** a `PushRegistrar` with a recording fake center that grants permission sees, in order, the pairing screen, the thread list in the demo, the thread list while online, and the thread list while online again
- **THEN** the fake records exactly one permission request, after the third view, and then exactly one registration
- **WHEN** a `PushRegistrar` with a fake center that refuses sees the thread list while online
- **THEN** the fake records one permission request and no registration
- **WHEN** a `PushRegistrar` with the environment `PI_TEST_SEAMS=1` sees the thread list while online
- **THEN** the fake records no request and no registration
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PushRoutingTests/testPermissionIsAskedOnceWhenPairedAndRegistrationFollowsOnlyAYes`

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

### Requirement: The iOS shell handles every effect of the core

The shell's effect switch in `CoreShell.perform` SHALL name every case of the core's `Effect`, including the new `Prefs` effect, and SHALL have no `default` case, so the app does not compile when a core effect has no handler. Because the `Prefs` handler uses `UserDefaults`, the app's privacy manifest `Pi/PrivacyInfo.xcprivacy` SHALL declare the API category `NSPrivacyAccessedAPICategoryUserDefaults` with the reason `CA92.1`, as App Store Connect requires.

#### Scenario: The app builds with a handler for every core effect and declares its UserDefaults use

- **WHEN** the iOS app and its core are built from the command line, with the Swift types generated from the core
- **THEN** the build succeeds, so `CoreShell.perform` has a case for `prefs` and for every other effect of the core
- **AND** `apps/ios/Pi/Shell/CoreShell.swift` has no `default:` in the switch of `perform`
- **AND** `apps/ios/Pi/PrivacyInfo.xcprivacy` lists, in `NSPrivacyAccessedAPITypes`, the type `NSPrivacyAccessedAPICategoryUserDefaults` with the reason `CA92.1`, and keeps its file timestamp entry
- **Verified by:** `node apps/ios/scripts/ios.mjs build && ! awk '/func perform\(_ effect: Effect/,/^    }$/' apps/ios/Pi/Shell/CoreShell.swift | grep -q 'default:' && node apps/ios/scripts/check-privacy-manifest.mjs`

### Requirement: The read-only box shows a button only when the core gives one

The thread screen's read-only box SHALL show the core's notice. It SHALL show the "Chat with ..." button only when `read_only.button` is set, with its label, and a tap SHALL open its target.

#### Scenario: A lead of an archived workflow opens from the list and is read-only

- **WHEN** the demo app shows the thread list and the user taps the row "Write the migration guide"
- **THEN** the thread opens, the read-only notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." is shown, there is no `chat-with-lead` button and no message field, and the pill row shows "Lead" and "Designer" with no "Workflow" pill
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testArchivedWorkflowLeadIsListedAndReadOnly`

### Requirement: The window content does not depend on the main actor

The closure that `PiApp.body` passes to `WindowGroup` SHALL not be isolated to the main actor, so SwiftUI may run it on any thread. Main-actor work SHALL run in view actions that SwiftUI calls on the main thread. Swift's runtime isolation checks SHALL stay on.

#### Scenario: The closure passed to WindowGroup carries no main-actor runtime check

- **WHEN** `node apps/ios/scripts/ios.mjs build` has built the app, and the test disassembles every object file of the `Pi` target with `xcrun objdump -d -r` and demangles the output with `xcrun swift-demangle --simplified`
- **THEN** at least one function of the app (not of `WindowGroup` itself) calls a `WindowGroup.init(` initializer
- **AND** the closures that those functions pass to it are found: every relocation target of those functions whose name contains `closure #`, `partial apply` or `thunk for` and that the scanned objects define, and, repeated, the same kind of targets of each found function; at least one found name contains `closure #`
- **AND** no found function refers to `swift_task_isCurrentExecutor` or `swift_task_reportUnexpectedExecutor`
- **AND** at least one function of the `Pi` target refers to `swift_task_isCurrentExecutor`, which shows that the scan sees the check
- **Verified by:** `node apps/ios/scripts/ios.mjs build && node --test apps/ios/scripts/scene-isolation.test.mjs`

#### Scenario: Long typing in the New thread sheet does not stop the app

- **WHEN** the app runs the demo, the user taps `new-thread`, picks the project `new-thread-project-demo-pi-gui` and taps `new-thread-field`
- **AND** the user types "hello world " 50 times
- **THEN** after every round the app's state is running in the foreground
- **AND** at the end `new-thread-field` exists and `new-thread-send` is enabled
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetTypingDoesNotCrash`

### Requirement: The New thread sheet has attachments, a model picker and a thinking picker

The New thread sheet SHALL tell the core the chosen project, and SHALL have the composer's attach menu and chips, a model picker and a thinking picker. Each picker starts on "Default" and names the default. Send SHALL work with an attachment and no text, and pass only what the user picked. The demo SHALL offer three models, and a demo start SHALL put the picked model and level, else the defaults, on the new thread. Details are in design.md, decision 5.

#### Scenario: The sheet shows attachments and sends the picked model and thinking level

- **WHEN** the app runs the demo with `PI_TEST_NEW_THREAD` set to "attachments" and the user taps `new-thread`
- **THEN** `new-thread-attach` is enabled, `attachment-1` reads "photo.jpg" and `attachment-2` contains "notes.txt", and `new-thread-send` is enabled while `new-thread-field` is empty
- **WHEN** the app runs the demo without that setting, the user taps `new-thread` and picks "pi-gui"
- **THEN** `new-thread-model` reads "Default (Claude Opus 5.5)" and `new-thread-thinking` reads "Default (medium)"
- **WHEN** the user picks "Claude Sonnet 5.5" in `new-thread-model` and "high" in `new-thread-thinking`, types "Use sonnet" and taps Send
- **THEN** the thread screen opens with the navigation title "Use sonnet", `composer-model` reads "claude-bridge:claude-sonnet-5-5" and `composer-thinking` reads "high"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadAttachmentsModelAndThinking`

### Requirement: The composer has a model picker and a thinking picker

When the core lists models or thinking levels, the composer's chips SHALL be menus of them, one row per offered entry. Each menu SHALL show the thread's current value and SHALL be disabled when the user cannot pick. With no lists, the chips stay read-only. The demo SHALL offer three models for every thread, two with the same model id under different providers, and five levels, and SHALL put a pick on the thread. Details are in design.md, decisions 4 and 5.

#### Scenario: The composer picks a model and a thinking level in the demo

- **WHEN** the app runs the demo and the user opens the running thread `demo-1`
- **THEN** `composer-model` reads "claude-bridge:claude-opus-5-5" and is disabled, and `composer-thinking` reads "medium" and is disabled
- **WHEN** the reply finishes and the Send button shows
- **THEN** `composer-model` and `composer-thinking` are enabled
- **WHEN** the user picks "Claude Sonnet 5.5" in `composer-model` and "high" in `composer-thinking`
- **THEN** `composer-model` reads "claude-bridge:claude-sonnet-5-5" and `composer-thinking` reads "high"
- **WHEN** the user opens `composer-model` again
- **THEN** the menu has exactly one "Claude Sonnet 5.5" row and one "Anthropic: Claude Sonnet 5.5" row
- **WHEN** the user picks "Anthropic: Claude Sonnet 5.5"
- **THEN** `composer-model` reads "anthropic:claude-sonnet-5-5"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerPicksModelAndThinking`

### Requirement: A project header button fires only on its own tap

In the thread list, a tap on one button of a project header SHALL fire only that button. Details are in design.md, decision 6.

#### Scenario: Plus opens only the New thread sheet and play opens only the Run sheet

- **WHEN** the app runs the demo and the user taps `project-new-thread-demo-pi-gui`
- **THEN** the New thread sheet shows, and after the user taps `new-thread-cancel` and the sheet closes, `run-menu-close` does not show within 3 seconds
- **WHEN** the user taps `project-run-demo-pi-gui`
- **THEN** `run-menu-close` shows and `new-thread-cancel` does not
- **WHEN** the user taps `run-menu-close` and the Run sheet closes
- **THEN** neither `new-thread-cancel` nor `run-menu-close` shows within 3 seconds
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testProjectHeaderButtonsFireAlone`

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

### Requirement: The New thread model menu shows each provider's model once

The New thread model menu SHALL show one row for each provider and model, even when two providers offer the same model ID. Picking a row SHALL pick that row's provider and model. The demo New thread options SHALL include "Claude Sonnet 5.5" from `claude-bridge` and "Anthropic: Claude Sonnet 5.5" from `anthropic`, both with the model ID `claude-sonnet-5-5`.

#### Scenario: Two providers' models with the same ID each show once and pick their own provider

- **WHEN** the app runs the demo, the user taps `new-thread`, picks "pi-gui" and opens `new-thread-model`
- **THEN** the menu has exactly one "Claude Sonnet 5.5" button and exactly one "Anthropic: Claude Sonnet 5.5" button
- **WHEN** the user picks "Claude Sonnet 5.5"
- **THEN** `new-thread-model` reads "Claude Sonnet 5.5"
- **WHEN** the user opens `new-thread-model` again, picks "Anthropic: Claude Sonnet 5.5", types "Use anthropic" and taps Send
- **THEN** `new-thread-model` read "Anthropic: Claude Sonnet 5.5" before Send, and on the thread screen `composer-model` reads "anthropic:claude-sonnet-5-5"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadModelsWithTheSameIdFromTwoProviders`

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

### Requirement: A workflow row shows the Workflow tag and its progress line

A row with `workflow_progress` SHALL show a "Workflow" tag (`thread-<id>-workflow`), styled like the stage badge, before the stage badge. It SHALL show the text on a line under the title (`thread-<id>-progress`), and SHALL follow changes to it. A row without it SHALL show neither. The demo's epic row SHALL show the progress of its own board, and approving its design SHALL update the row. The demo texts are in design.md, Decision 7.

#### Scenario: Workflow rows show the tag and the progress line, other rows do not

- **WHEN** the user taps "Try demo" and the thread list shows
- **THEN** within 10 seconds `thread-demo-8-workflow` exists with the label "Workflow", and `thread-demo-8-progress` exists with the label "1 of 6 merged - 1 needs you - 1 failed", the desktop's text for the board of "Run epic TASK-30"
- **AND** the top of `thread-demo-8-progress` is at or below the bottom of `thread-demo-8-title`
- **AND** the tag `thread-demo-8-workflow` is right of the title or below it
- **AND** `thread-demo-12-progress` has the label "0 of 1 merged - 1 running", and `thread-demo-12-workflow` lies left of `thread-demo-12-stage` on the same line
- **AND** neither `thread-demo-1-workflow` nor `thread-demo-1-progress` exists
- **WHEN** the user opens "Run epic TASK-30", taps the side panel button, taps `workflow-approve`, waits until `workflow-designs` is gone, taps "Done" and goes back to the thread list
- **THEN** `thread-demo-8-progress` has the label "1 of 6 merged - 1 failed - 1 running"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowRowsShowTheTagAndProgress`

#### Scenario: A workflow row shows the tag and the progress line at accessibility text size

- **WHEN** the user taps "Try demo" with the text size AccessibilityXXXL and scrolls to `thread-demo-8`
- **THEN** within 10 seconds `thread-demo-8-workflow` exists with the label "Workflow", and `thread-demo-8-progress` exists with the label "1 of 6 merged - 1 needs you - 1 failed"
- **AND** the tops of `thread-demo-8-progress` and `thread-demo-8-workflow` are at or below the bottom of `thread-demo-8-title`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowRowShowsTheTagAndProgressAtAccessibilitySize`

#### Scenario: A plain row adds no badge space at the default text size

- **WHEN** the user taps "Try demo" and the thread list shows at the default text size
- **THEN** the row `thread-demo-4` ("Update dependencies", no stage, no backlog task, no workflow progress) has no `thread-demo-4-workflow`, `thread-demo-4-progress` or `thread-demo-4-stage`
- **AND** the row is 44 points high, within 1 point
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testPlainRowAddsNoBadgeSpaceAtNormalSize`

### Requirement: The backlog sheet lists a project's tasks with the desktop's controls

When the core offers the backlog, a Backlog button on the thread list SHALL open the backlog sheet. The sheet SHALL draw the core's backlog view: a project picker, search, sort with "show done", grouping, a filter menu with every choice by group, a chip per active filter with "Clear all", group headers and task rows. Each control SHALL send its event to the core. The demo SHALL have the backlog of design.md, decision 9. Details are in design.md, decision 8.

#### Scenario: The backlog controls change the demo's list

- **WHEN** the app runs the demo and the user taps `backlog-open`
- **THEN** the sheet's title is "pi-gui", the headers `backlog-group-To Do` and `backlog-group-In Progress` show, and the rows `backlog-row-<id>` are, from top to bottom, TASK-15, TASK-40, TASK-40.1 and TASK-12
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

When the core offers the backlog, a thread row's backlog task ID SHALL be its own button. A tap on it SHALL open the backlog sheet on that task's detail, and SHALL NOT open the thread. The detail SHALL show every property and section the core gives, and a link SHALL open the linked task. Details are in design.md, decisions 8 and 10.

#### Scenario: The task ID of a demo thread opens its detail with every section

- **WHEN** the app runs the demo and the user taps `thread-demo-1-task`
- **THEN** `backlog-detail-id` reads "TASK-12", `backlog-detail-title` "Add an offline banner", `backlog-detail-status` "In Progress", `backlog-detail-priority` "High", `backlog-detail-type` "Feature" and `backlog-detail-milestone` "v1"
- **AND** `backlog-label-ios`, `backlog-label-ui` and `backlog-link-TASK-11` show
- **AND** `backlog-section-description` holds the text "Show it at the top", `backlog-section-criteria` holds `backlog-criterion-0` with the value "checked" and `backlog-criterion-1` with the value "unchecked", `backlog-section-plan`, `backlog-section-notes` and `backlog-section-summary` show, `backlog-section-comments` holds the text "Looks good on iPad too.", and `backlog-section-references` holds the text "apps/ios/Pi/Views/BannerBar.swift"
- **AND** `composer-field` does not show
- **WHEN** the user taps `backlog-link-TASK-11`
- **THEN** `backlog-detail-id` reads "TASK-11", and `backlog-section-description` holds the text "A demo task."
- **WHEN** the user goes back
- **THEN** the row `backlog-row-TASK-12` shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadTaskOpensItsDetail`

### Requirement: The composer's model and thinking menus are 44-point tap targets

The composer's model and thinking menus SHALL each be at least 44 by 44 points, so that `testControlsAreBigEnoughToTap` passes on every screen it walks with no exception. The drawn chip SHALL keep its size; only the tapped frame grows. Details are in design.md, decision 11.

#### Scenario: Every composer button is big enough to tap, including the model and thinking menus

- **WHEN** the UI test walks pairing, the thread list, the thread "Approve the dark mode design" with its card row, and the running thread "Add an offline banner"
- **THEN** every control the requirement "Screens do not overlap, clip or have small controls" names is at least 44 points wide and 44 points high
- **AND** that includes `composer-model` and `composer-thinking` on both thread screens
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`

### Requirement: Rows draw the CI ring and the moon, and pills name their quiet mark

A CI row SHALL draw an 11 pt pulsing dashed ring in the running colour where the spinner sits, muted when rolled up. A sleeping row SHALL draw a muted moon there, fainter when rolled up. The mark SHALL be labelled by `QuietMarkText.label`, which gives the wake time as the local short time, with the date when it is not today. A pill SHALL draw the same mark, and its accessibility value SHALL name it. The demo SHALL hold the rows and pills in design.md.

#### Scenario: Quiet mark labels say when the thread wakes

- **WHEN** `QuietMarkText.label` gets the locale "en_GB", the time zone "UTC" and now "2026-12-24T09:00:00Z", for: `Sleeping` waking "2026-12-24T14:30:00.000Z"; `Sleeping` waking "2026-12-26T14:30:00.000Z"; `CiWaiting` waking "2026-12-24T14:30:00.000Z"; `CiWaiting` with no wake time; `CiWaitingRolledUp`; `SleepingRolledUp` waking "2026-12-24T14:30:00.000Z"; `Running`
- **THEN** the labels are, in order: "Sleeping - wakes 14:30"; "Sleeping - wakes 26 Dec at 14:30"; "Waiting for CI checks - next check 14:30"; "Waiting for CI checks"; "Waiting for CI checks in subthreads"; "Sleeping in subthreads - wakes 14:30"; nil
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/QuietMarkTextTests/testLabelsSayWhenTheThreadWakes`

#### Scenario: The demo shows the CI ring and the moon on rows and pills

- **WHEN** the user taps "Try demo"
- **THEN** within 10 seconds `thread-demo-19-mark` is labelled "Waiting for CI checks" and `thread-demo-19-stage` reads "Merge"
- **AND** `thread-demo-20-mark` is labelled "Waiting for CI checks in subthreads"
- **AND** `thread-demo-21-mark` has a label that starts with "Sleeping in subthreads - wakes "
- **AND** `thread-demo-22-mark` has a label that starts with "Sleeping - wakes "
- **AND** each of those four marks is 11 pt wide and 11 pt high, within 0.5 pt
- **WHEN** the user opens "Add a search box" (`demo-19`)
- **THEN** within 10 seconds `pill-demo-19` has the value "ci-waiting" and `pill-demo-23` (labelled "PR Babysitter") has the value "ci-waiting"
- **WHEN** the user goes back and opens "Ship the onboarding flow" (`demo-21`)
- **THEN** within 10 seconds `pill-demo-24` (labelled "PR Babysitter") has the value "sleeping" and `pill-demo-21` has the value "none"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testQuietMarksShowOnRowsAndPills`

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

### Requirement: The thread screen shows the queue above the composer with the desktop's actions

The thread screen SHALL show the core's `ThreadView.queue` right above the composer of a thread that is not read-only. Each item SHALL show its text, and Steer, Edit and Delete only when the core offers them. While the core's composer edits a queued message, the screen SHALL show "Editing queued message" with a Cancel button, and the composer's primary button SHALL be Queue. The composer field SHALL take the text of each new `composer.fill`.

#### Scenario: Queued messages show and act like the desktop's

- **WHEN** the app runs the demo and the user opens the running thread "Refactor the router"
- **THEN** the queue shows "Then update the changelog" with Steer, Edit and Delete, and "Fix this line - 1 annotation" with Steer and Delete and no Edit
- **AND** after the user types "Add a test" and taps Queue, the queue also shows "Add a test" and the field is empty
- **AND** after the user types "draft" and taps Edit on "Add a test", the field holds "Add a test" and "Editing queued message" shows; after the user replaces the text with "Add two tests" and taps Queue, the item shows "Add two tests", "Add a test" is gone, and "Editing queued message" is gone
- **AND** after the user types "draft" again, taps Edit on "Add two tests" and taps Cancel, the field holds "draft" and the item still shows "Add two tests"
- **AND** after the user taps Steer on "Then update the changelog", it leaves the queue and shows in the transcript
- **AND** after the user taps Delete on "Fix this line - 1 annotation", it leaves the queue
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testQueuedMessagesShowAndActLikeTheDesktop`

### Requirement: Demo UI tests open a row only after it is on screen

The demo UI tests SHALL open a thread only after its row is on screen, scrolling the list up or down as needed, and SHALL check that the thread they tapped is the one that opened. The tests SHALL NOT depend on where a row sits in the demo list. Details are in design.md, Decision 10.

#### Scenario: The pill and quiet-mark demo tests pass whatever the demo row order

- **WHEN** the demo lists the quiet-mark rows and the queue thread above "Run epic TASK-30", as it does today, and the UI tests `testTaskPillsAndReadOnlyWorker`, `testWorkerPillsShowTheirModelMark` and `testQuietMarksShowOnRowsAndPills` run
- **THEN** each test scrolls until the row it needs is on screen
- **AND** at its end the quiet-mark test goes back to the list, scrolls down to its last row, "Plan the docs site" (demo-12), checks that "Add an offline banner" (demo-1, in the first project) is not on screen, then scrolls back up and opens it
- **AND** after each tap on a row, the navigation bar shows that row's title
- **AND** all three tests pass
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DemoTests/testWorkerPillsShowTheirModelMark && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DemoTests/testQuietMarksShowOnRowsAndPills`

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

### Requirement: The thread screen has a side panel whose first tab is Intent

Every thread screen SHALL show a side panel button: a sidebar icon at the top right, labelled "Side panel". It SHALL open a sheet with a "Done" button and a row of tabs. "Intent" SHALL be the first tab of every thread. It SHALL show the intent's note, if any, above the intent text, with diagrams drawn, and the empty line when there is no intent. It SHALL follow live changes. Details are in design.md, Decision 6.

#### Scenario: The Intent tab shows the confirmed understanding with its diagram, the same in the lead and its worker

- **WHEN** the user starts the demo, opens "Run epic TASK-30", taps the "TASK-30.1" pill (the subtask lead "Add a pricing page"), taps the side panel button, taps "Done", taps the "Designer" pill and taps the side panel button again
- **THEN** both times the sheet shows the Intent tab selected and no Workflow tab, a text containing "pricing page", no `intent-note`, and one element whose identifier starts with `diagram-mermaid:` with the value "loaded"
- **AND** both times the diagram element has the same identifier
- **AND** after "Done" the sheet is gone and `read-only-notice` shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testIntentTabShowsTheUnderstandingInLeadAndWorker`

#### Scenario: A plain thread's side panel has only the Intent tab, with the note, the first message or the empty line

- **WHEN** the user starts the demo and, in turn, opens "Write the release notes", "Add an offline banner" and "Ship the docs", and in each taps the side panel button, checks the sheet, taps "Done" and goes back
- **THEN** each sheet has the `side-panel-tab-intent` tab, selected, and no `side-panel-tab-workflow`
- **AND** in "Write the release notes", `intent-note` reads "Not confirmed yet." and is above the first text of the Intent tab
- **AND** in "Add an offline banner", there is no `intent-note` and the Intent tab shows the text "Question 0", that thread's first user entry
- **AND** in "Ship the docs", which holds no user message, `intent-note` reads "No intent yet. It shows the first message once there is one."
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testPlainThreadSidePanelHasOnlyTheIntentTab`

#### Scenario: The open Intent tab follows a live change of the intent

- **WHEN** the user starts the demo, opens "Write the release notes", sends "Confirm it", and at once taps the side panel button, and keeps the sheet open
- **THEN** right after the tap, `intent-note` reads "Not confirmed yet."
- **AND** within 20 seconds, without closing the sheet, `intent-note` is gone and the sheet shows the heading "Release notes" and a text containing "2.0 release notes"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testIntentTabFollowsALiveChange`

#### Scenario: The side panel button keeps the layout and touch rules

- **WHEN** the UI tests walk the thread "Approve the dark mode design" and the running thread "Add an offline banner", both of which show the side panel button
- **THEN** no element leaves the window or overlaps another, by the probe's rules, and the side panel button is at least 44 points wide and 44 points high
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`

### Requirement: A workflow thread's side panel has a Workflow tab with the board

A workflow thread's sheet SHALL have a second tab, "Workflow", and SHALL open on it. The tab SHALL show the board worded like the desktop board, and SHALL follow live changes. Tapping a row or an attention item that names a lead SHALL close the sheet and open that lead. The approve button SHALL approve every listed design. Other threads SHALL have no Workflow tab. Details are in design.md, Decision 6.

#### Scenario: A workflow thread's side panel opens on the Workflow tab and shows the board

- **WHEN** the user starts the demo, opens "Run epic TASK-30" and taps the side panel button
- **THEN** the sheet has the tabs `side-panel-tab-intent` and `side-panel-tab-workflow`, Intent left of Workflow, and Workflow is selected
- **AND** the board shows the title "Workflow: TASK-30", "1 of 6 done", "1 needs you", "1 failed" and "1 of 1 slots in use"
- **AND** `workflow-attention-TASK-30.3`, whose label contains "TASK-30.3 failed", is above `workflow-attention-TASK-30.1`, whose label contains "TASK-30.1 needs you"
- **AND** `workflow-step-1`'s label contains "Plans and prices" and "1 of 3 done", `workflow-step-2`'s label contains "Checkout" and "0 of 3 done", and both have the value "expanded"
- **AND** the rows have these values: `workflow-row-TASK-30.1` "Needs you", `workflow-row-TASK-30.3` "Failed", `workflow-row-TASK-30.4` "Waiting on TASK-30.1", `workflow-row-TASK-30.5` "Blocked: TASK-30.3 ended without a merge" and `workflow-row-TASK-30.6` "Ready - queued"; `workflow-error-TASK-30.3` reads "The checks failed: 2 tests did not pass."; there is no `workflow-row-TASK-30.2`, and `workflow-done-fold-1` reads "1 done"
- **AND** `workflow-designs` shows "Designs ready for approval" and "Add a pricing page", and `workflow-approve` reads "Approve 1 design"
- **WHEN** the user taps `workflow-done-fold-1`, then taps `workflow-step-2`, then taps `side-panel-tab-intent`
- **THEN** after the first tap `workflow-row-TASK-30.2` has the value "Done"; after the second `workflow-step-2` has the value "collapsed" and there is no `workflow-row-TASK-30.4`; after the third the Intent tab is selected and shows the text "Question 0"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowSidePanelOpensOnTheBoard`

#### Scenario: Tapping a subtask row or an attention item opens its lead

- **WHEN** the user starts the demo, opens "Run epic TASK-30", taps the side panel button and taps `workflow-row-TASK-30.1`; then taps the "Workflow" pill, taps the side panel button and taps `workflow-attention-TASK-30.1`
- **THEN** in the sheet `workflow-row-TASK-30.3`, whose subtask has no lead, is not enabled
- **AND** after each tap on TASK-30.1 the sheet is gone, the "TASK-30.1" pill is selected and the "Chat with Workflow" button shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowSidePanelOpensASubtaskLead`

#### Scenario: Approving the listed designs from the phone updates the open board

- **WHEN** the user starts the demo, opens "Run epic TASK-30", taps the side panel button and taps `workflow-approve`, and keeps the sheet open
- **THEN** within 10 seconds `workflow-designs` is gone, `workflow-row-TASK-30.1` has the value "Running", there is no `workflow-attention-TASK-30.1`, and the board shows "1 running" and no "needs you"
- **AND** the sheet stayed open on the Workflow tab
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowSidePanelApprovesTheListedDesigns`

### Requirement: A decision entry stands out in the phone transcript

The app SHALL draw a transcript entry of kind `decision` as a decision entry, not as a reply. It SHALL show who decided ("Decided by the lead" or "Decided by the workflow lead"), the type's label, the subtask when there is one, and the What, Why, Cost and Impact lines, on a background of its own.

#### Scenario: A decision entry stands out from replies

- **WHEN** the app runs the demo and the user opens the demo's task lead thread, which holds a decision entry decided by the lead, and then the demo's workflow thread, which holds a decision entry decided by the workflow lead for subtask "TASK-1.2"
- **THEN** the lead thread shows one element `decision-entry` whose text contains "Decided by the lead", "Questions", "What:", "Why:", "Cost:" and "Impact:", and that element is not inside an assistant reply element
- **AND** the workflow thread shows one element `decision-entry` whose text contains "Decided by the workflow lead" and "TASK-1.2"
- **AND** the background color of `decision-entry`, sampled from a screenshot of the element, differs from the background color sampled from the reply element next to it
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testDecisionEntryStandsOut`

### Requirement: The phone sets a thread's decisions and a project's defaults

The thread screen of a task lead or workflow thread SHALL have a Decisions button that opens a sheet with one row per decision type. A row SHALL show the label, the value and a pinned mark, and SHALL offer "Ask me", "Lead decides" and, when pinned, "Use project default". A project header SHALL have a Lead decisions action with one row per type and the choices "Ask me" and "Lead decides". Each pick SHALL go to the desktop, and the sheet SHALL show the desktop's answer.

#### Scenario: The user pins, resets and sets defaults on the phone

- **WHEN** the app runs the demo, the user opens the demo's task lead thread, taps `thread-decisions`, picks "Lead decides" in the row `decision-row-done`, then picks "Use project default" in that row, closes the sheet, opens the project header's Lead decisions sheet from `project-decisions-demo-pi-gui`, picks "Lead decides" in `decision-row-question`, and opens the lead thread's Decisions sheet again
- **THEN** the thread's sheet has eleven rows, and after the first pick `decision-row-done` reads "Lead decides" with the pinned mark
- **AND** after the reset `decision-row-done` reads "Ask me" with no pinned mark
- **AND** the reopened thread sheet shows `decision-row-question` as "Lead decides" with no pinned mark
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testDecisionSettingsPinResetAndDefaults`

### Requirement: Thread rows archive with a swipe or a long press

Each thread row whose `can_archive` is true SHALL have a trailing swipe action "Archive", with full swipe on, and a long press context menu item "Archive". Both SHALL send `ArchiveThread` for the row. The list's existing confirmation dialog SHALL show the core's confirmation, send `ConfirmAction` from its destructive button and `CancelConfirm` from Cancel.

#### Scenario: Swipe and long press archive rows, and a thread that is not done asks first

- **WHEN** the app runs the demo, the user swipes left on the finished row "Publish the changelog" and taps its "Archive" button
- **THEN** no dialog opens and the row leaves the list
- **AND** when the user long presses the row "Update dependencies" and taps "Archive" in the menu, a dialog shows `Archive "Update dependencies"? It is not done.`; after Cancel the row is still in the list
- **AND** when the user swipes left on "Update dependencies", taps "Archive" and then the dialog's "Archive", the row leaves the list
- **AND** when the user does a full swipe (a fast drag from 95% to -30% of the row's width) on the finished row "Ship the docs", the row leaves the list with no dialog
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadRowsArchiveBySwipeAndLongPress`
