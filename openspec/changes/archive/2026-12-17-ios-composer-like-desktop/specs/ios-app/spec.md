## ADDED Requirements

### Requirement: UI test runs reuse one simulator per worktree

`ios.mjs test` SHALL run the UI tests on one simulator named `pi-ios-test <repository root>`. It SHALL create that simulator when none is available, and boot it when it is not booted. Before each run it SHALL uninstall the app `me.kirsteins.pi` and reset the simulator's keychain. It SHALL NOT shut down or delete the simulator. `ios.mjs prune-simulators` SHALL delete every `pi-ios-test /...` simulator whose folder no longer exists, and nothing else.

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

The composer SHALL be one rounded framed box holding, from the top, the card row when there is a card, a growing multi-line field with the desktop placeholder, and a bottom row. The bottom row SHALL hold the model and thinking chips (display only, each when the core gives a value), a spinner while the thread runs, a disabled `+` button and the primary button. The card row SHALL show its options when the card appears, a chevron that hides and shows them, and an x that closes the card.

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

## MODIFIED Requirements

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

### Requirement: Screens do not overlap, clip or have small controls

On pairing, the thread list and a thread screen, no element SHALL leave the window from left to right, no element outside a scroll view SHALL leave the window, and no two elements SHALL overlap. Transcript content MAY scroll under the navigation bar and the banner. Every hittable button, text field, link and switch on pairing, every thread row, and every button in a thread screen's navigation bar or composer box SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk pairing, the thread list, the thread "Approve the dark mode design" with its card row, and the running thread "Add an offline banner"
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high, including the chevron, the x, the card's options, the `+` button and the primary button
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`
