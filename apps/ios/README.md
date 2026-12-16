# pi iOS app

A SwiftUI app (bundle id `me.kirsteins.pi`) that follows and steers pi-gui desktop threads. It holds no business logic. It draws the view model of the Rust core in `crates/pi-remote-core` and performs the core's effects: WebSocket (URLSession), secure storage (Keychain), timer and randomness.

## Tools

- Xcode with an iOS simulator runtime, and `xcodegen` (`brew install xcodegen`).
- `rustup` with a stable toolchain. The scripts add the `aarch64-apple-ios-sim` target and install `boltffi_cli` 0.32.1 into `target/tools` themselves.

## Commands

Run all of them from the repository root.

| Command                                                                                              | What it does                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node apps/ios/scripts/ios.mjs build`                                                                | Regenerates `apps/ios/generated` (Swift types and the BoltFFI package of the core) and `apps/ios/Pi.xcodeproj`, then builds the app and its UI tests for the simulator. Fails unless the app's `Info.plist` has the bundle id and the camera usage string. |
| `node apps/ios/scripts/ios.mjs test [--no-build] [--only <Target/Class/test>] [--env NAME=VALUE]...` | Builds (unless `--no-build`), makes a new simulator, runs the UI tests, and deletes the simulator, also on failure and on Ctrl-C. Without `--only` it skips `DesktopE2ETests`, which needs a real desktop. `--env` reaches the tests as `NAME`.            |
| `node apps/ios/scripts/ios.mjs guardrails`                                                           | Checks the build settings below and proves, with probe files in a temporary copy, that a warning fails the build.                                                                                                                                          |

Output goes to `target/ios` (the build and test products) and `target/ios-guardrails`. `apps/ios/generated` and `apps/ios/Pi.xcodeproj` are generated and not committed.

## Guardrails

The app and the UI tests build with Swift 6 (`SWIFT_VERSION 6.0`), complete strict concurrency checking, and warnings as errors (`SWIFT_TREAT_WARNINGS_AS_ERRORS`, `GCC_TREAT_WARNINGS_AS_ERRORS`) in every configuration. XCTest's main-actor warnings stay warnings under `-warnings-as-errors`, so `build` also fails on any `warning:` line for a Swift file under `Pi/` or `PiUITests/`.

Every UI test class must be `@MainActor`. Plain strings from the view model show with `Text(verbatim:)`.

## Signing

Simulator builds are signed to run locally (`CODE_SIGN_IDENTITY=-`, no team). Unsigned builds cannot use the Keychain (error -34018). Nothing here registers an App ID or touches an Apple developer account.

## Debug seams

Only in debug builds: `PI_TEST_SCAN_RESULT` replaces the camera's result, and `PI_TEST_SEAMS=1` shows a "Simulate network change" button that feeds the same handler as the real network monitor.
