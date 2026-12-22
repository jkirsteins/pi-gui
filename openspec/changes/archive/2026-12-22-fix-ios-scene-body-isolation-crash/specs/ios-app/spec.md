## ADDED Requirements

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
