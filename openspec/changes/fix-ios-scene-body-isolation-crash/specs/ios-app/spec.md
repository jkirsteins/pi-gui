## ADDED Requirements

### Requirement: The window content does not depend on the main actor

The closure that `PiApp.body` passes to `WindowGroup` SHALL not be isolated to the main actor, so SwiftUI may run it on any thread. Main-actor work SHALL run in view actions that SwiftUI calls on the main thread. Swift's runtime isolation checks SHALL stay on.

#### Scenario: No closure in PiApp.body carries the main-actor runtime check

- **WHEN** `node apps/ios/scripts/ios.mjs build` has built the app, and the test disassembles every object file of the `Pi` target with `xcrun objdump` and demangles the function names with `xcrun swift-demangle --simplified`
- **THEN** at least one function whose name ends with `in PiApp.body.getter` exists (the window content closure)
- **AND** no function whose name contains `in PiApp.body.getter` refers to `swift_task_isCurrentExecutor` or `swift_task_reportUnexpectedExecutor`
- **AND** at least one other function of the `Pi` target refers to `swift_task_isCurrentExecutor`, which shows that the scan sees the check
- **Verified by:** `node apps/ios/scripts/ios.mjs build && node --test apps/ios/scripts/scene-isolation.test.mjs`

#### Scenario: Long typing in the New thread sheet does not stop the app

- **WHEN** the app runs the demo, the user taps `new-thread`, picks the project `new-thread-project-demo-pi-gui` and taps `new-thread-field`
- **AND** the user types "hello world " 50 times
- **THEN** after every round the app's state is running in the foreground
- **AND** at the end `new-thread-field` exists and `new-thread-send` is enabled
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetTypingDoesNotCrash`
