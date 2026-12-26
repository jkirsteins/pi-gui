## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: The user pairs by pasting or scanning the desktop's code

With no stored pairing the app SHALL show the pairing screen: a "Pairing code" field, a Pair button and a "Scan QR code" button. Pair SHALL send the field's text to the core's `Pair` event. The scanner SHALL send the first QR code it reads to the same event and close. A debug build SHALL take the scanner's result from the launch environment variable `PI_TEST_SCAN_RESULT` when it is set, instead of the camera. The pairing screen SHALL show the core's pairing error.

#### Scenario: Paste and scan both feed the pairing, and a bad code shows an error

- **WHEN** the app starts on a new simulator
- **THEN** it shows the banner "Not paired", the "Pairing code" field and the buttons Pair and "Scan QR code"
- **WHEN** the user types `not a code` into the field and taps Pair
- **THEN** the screen shows "This is not a pi-gui pairing code." and still shows the "Pairing code" field
- **WHEN** the app starts again with `PI_TEST_SCAN_RESULT` set to `still not a code`, and the user taps "Scan QR code"
- **THEN** the scanner closes and the screen shows "This is not a pi-gui pairing code."
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testPasteAndScanFeedPairing`

### Requirement: Screens do not overlap, clip or have small controls

On the pairing screen, the pairing screen with its error and the scanner, no element SHALL leave the window from left to right, no element outside a scroll view SHALL leave the window, and no two elements SHALL overlap. Every hittable button, text field, link and switch on these screens SHALL be at least 44 x 44 points.

#### Scenario: The layout and touch checks pass on every screen

- **WHEN** the UI tests walk the pairing screen, the pairing screen with the error for an empty code, and the scanner
- **THEN** on each screen no element leaves the window or overlaps another, by the probe's rules
- **AND** every control named in the requirement is at least 44 points wide and 44 points high
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`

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

## REMOVED Requirements

### Requirement: The banner and the thread list draw the core's view

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: An opened thread shows the live transcript

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The composer sends, steers, queues and stops

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: Assistant replies draw as markdown

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A question shows in the transcript, and the card at the end of the transcript answers it

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: Back in a thread screen returns to the thread list

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The composer looks like the desktop composer

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The transcript draws like the desktop, with images and diagrams

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The card's options tick like the desktop's checkbox rows

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: Transcript controls are at least 44 points

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The composer shows its attachments, the attach menu and the upload progress

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The thread screen shows pill rows and a read-only box for workers

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A pill row wider than the screen scrolls on one line

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The phone has a New thread sheet and shows project icons

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The demo has a task lead that runs a workflow, and its row holds both lists

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A downward drag on the transcript closes the keyboard

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The card is the last item of the transcript

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The banner takes its own space above the transcript

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The New thread field stays above the keyboard

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The read-only box shows a button only when the core gives one

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The New thread sheet has attachments, a model picker and a thinking picker

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The thread screen opens the thread's intent in a sheet

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The composer has a model picker and a thinking picker

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A project header button fires only on its own tap

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The New thread model menu shows each provider's model once

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A workflow row shows the Workflow tag and its progress line

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The backlog sheet lists a project's tasks with the desktop's controls

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A thread row's task ID opens the task's detail

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The composer's model and thinking menus are 44-point tap targets

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The thread screen shows the queue above the composer with the desktop's actions

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: Thread rows archive with a swipe or a long press

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A pill draws its model mark after the label

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A decision entry stands out in the phone transcript

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The phone sets a thread's decisions and a project's defaults

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The window content does not depend on the main actor

**Reason**: The requirement had a scenario that ran on the phone demo, which is retired. It returns without that scenario, under a new name, in ADDED Requirements.

**Migration**: See "The window group content does not depend on the main actor". Long typing in the New thread sheet loses its UI test until the shared test host exists.

### Requirement: Rows draw the CI ring and the moon, and pills name their quiet mark

**Reason**: The requirement had a scenario that ran on the phone demo, which is retired. It returns without that scenario, under a new name, in ADDED Requirements.

**Migration**: See "Quiet marks are labelled with the wake time". Drawing the ring and the moon loses its UI test until the shared test host exists.

### Requirement: Demo UI tests open a row only after it is on screen

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: The thread screen has a side panel whose first tab is Intent

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.

### Requirement: A workflow thread's side panel has a Workflow tab with the board

**Reason**: Its only checks were UI tests that ran on the phone demo, which is retired. There is no other host for the iOS UI tests yet.

**Migration**: None in this change. A later epic subtask adds a shared client core and its test host; requirements return with checks on that host.
