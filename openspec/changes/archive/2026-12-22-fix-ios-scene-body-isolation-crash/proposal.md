## Why

The iOS app crashes on iOS 27 simulators, again and again, in normal use. Five crash reports from 2026-12-22 show the same stack. One crash happened while the user typed in the New thread sheet.

SwiftUI's background renderer (the `com.apple.SwiftUI.AsyncRenderer` thread) runs the app's window content closure in `apps/ios/Pi/PiApp.swift`. Swift 6 treats that closure as main-actor code and adds a runtime check at its start. The check fails off the main thread and stops the app with `SIGTRAP`.

## What Changes

- The window content closure in `PiApp.body` becomes `@Sendable`, so it is not tied to the main actor. It only builds a new view, `PiWindow`, from references that are safe to share between threads. Swift adds no runtime check to it, and SwiftUI may run it on any thread.
- The new view `PiWindow` (`apps/ios/Pi/PiWindow.swift`) holds the window's content. It keeps the main-actor work: `core.send(.start)` and `delegate.attach(core)` on appear, and `core.send(.foreground)` when the scene phase becomes active. SwiftUI runs these actions on the main thread.
- The scene phase is now read in `PiWindow`, not in `PiApp`. The app has one scene, so the value is the same.
- A new node test checks the compiled app: no closure in `PiApp.body` contains Swift's main-actor runtime check. It fails on today's code.
- A new UI test types in the New thread sheet 50 times and checks that the app is still running after each round.
- Swift 6, complete strict concurrency checking, warnings as errors and Swift's runtime isolation checks stay on. Nothing turns a check off.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: adds a requirement that the window content does not depend on the main actor, so SwiftUI may build it on any thread.

## Impact

- Code: `apps/ios/Pi/PiApp.swift` (body only, `init()` unchanged), new `apps/ios/Pi/PiWindow.swift`.
- Tests: new `apps/ios/scripts/scene-isolation.test.mjs`, new `apps/ios/PiUITests/DemoTests+TypingStress.swift`.
- Not changed: `apps/ios/Pi/Shell/PushNotifications.swift`, `apps/ios/Pi/Views/NewThreadSheet.swift`, `apps/ios/scripts/ios.mjs`, `apps/ios/project.yml`. The change `phone-notification-fixes` edits those files.
- Out of scope: the notification tap crash, the New thread keyboard overlap, encrypted notification text.
