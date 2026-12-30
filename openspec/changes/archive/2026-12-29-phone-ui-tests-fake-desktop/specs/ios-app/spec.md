## ADDED Requirements

### Requirement: UI tests see projects and threads without a desktop

`ios.mjs test` SHALL run a fake desktop program on the Mac for the UI test classes whose name starts with `FakeDesktop`, and SHALL give those tests its pairing. The program SHALL play the relay and the desktop over the app's normal encrypted connection. It SHALL NOT outlive the test run. The default test run SHALL include these classes. The app under test SHALL be the normal debug app.

#### Scenario: The program lives as long as the test run

- **WHEN** `ios.mjs test --no-build` runs with a fake `xcrun` and a fake `xcodebuild`, and the fake `xcodebuild` reads `TEST_RUNNER_PI_FAKE_DESKTOP_PAIRING`
- **THEN** the relay address in the pairing is on `127.0.0.1` and takes a connection while `xcodebuild` runs
- **AND** `xcodebuild` got no `-only-testing:` argument, and no `-skip-testing:` argument that names a `FakeDesktop` class
- **AND** within 5 seconds after the run ended, that address refuses a connection. This holds when `xcodebuild` passes, when it fails, and when the run is killed with SIGKILL
- **Verified by:** `node --test --test-name-pattern="the fake desktop lives as long as the test run" apps/ios/scripts/fake-desktop.test.mjs`

#### Scenario: The thread screen's subtitle shows the thread's mark

- **WHEN** the app starts paired with the fake desktop, and the user opens the running thread
- **THEN** the thread screen's navigation bar shows "Running"
- **WHEN** the user goes back and opens the thread that needs the user
- **THEN** the navigation bar shows "Needs you"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheSubtitleShowsTheMark`

#### Scenario: The large Threads title shrinks on scroll

- **WHEN** the app starts paired with the fake desktop
- **THEN** the title "Threads" is large
- **WHEN** the user scrolls the thread list down
- **THEN** the title "Threads" is still in the navigation bar, and it is small
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testTheLargeTitleShrinksOnScroll`

#### Scenario: A sent message shows in the thread

- **WHEN** the app starts paired with the fake desktop, and the user opens an idle thread and sends "from my phone"
- **THEN** a new message bubble "from my phone" shows as the last message of the transcript, above the composer, and the composer is empty
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testASentMessageShowsInTheThread`

### Requirement: The app holds no part of the fake desktop

The app, its notification extension and its core SHALL hold no fake desktop code and no test switch for it, in every configuration.

#### Scenario: The app and its core do not know the fake desktop

- **WHEN** the check reads the sources of `apps/ios/Pi`, `apps/ios/PiNotifications` and `crates/pi-remote-core/src`, `apps/ios/project.yml`, and the normal dependencies of `pi-remote-core`
- **THEN** no source names the fake desktop or its pairing variable, and the `PI_TEST_` names in the sources are exactly the ones listed in the check, which are the names from before this change
- **AND** `pi-remote-core` does not depend on `pi-remote-node`, the crate that holds the program
- **Verified by:** `node --test --test-name-pattern="the app holds no fake desktop" apps/ios/scripts/fake-desktop.test.mjs`
