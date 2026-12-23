## Context

The iOS app (`apps/ios`) crashes on iOS 27.0 simulators (host macOS 27.0.1, Xcode 27.0). Five reports show the same stack: `~/Library/Logs/DiagnosticReports/Pi-2026-12-22-001838.ips`, `-060455`, `-060827`, `-062201`, `-083929`.

Faulting thread `com.apple.SwiftUI.AsyncRenderer`, `EXC_BREAKPOINT`:

```
_dispatch_assert_queue_fail
_swift_task_checkIsolatedSwift
swift_task_isCurrentExecutorWithFlagsImpl
closure #1 in PiApp.body.getter          <- the WindowGroup content closure
LazyView.body.getter                     (SwiftUICore)
StaticBody.updateValue
GraphHost.runTransaction
ViewGraph.updateOutputsAsync(at:)
ViewGraphRootValueUpdater.renderAsync
ViewGraphDisplayLink.asyncThread
```

The main thread waits on SwiftUI's lock in `_UIHostingView.layoutSubviews()` at the same time.

Today's code (`apps/ios/Pi/PiApp.swift`):

```swift
var body: some Scene {
    WindowGroup {
        #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("--record-app-attest") { AppAttestRecorderView() } else { root }
        #else
            root
        #endif
    }
}
```

`root` reads `core`, `network`, `delegate` and `phase` of `PiApp`.

## Root cause

1. The trailing closure resolves to `WindowGroup.init(makeContent:)`. In the SDK this init is inlined into the app (`@export(implementation)`). On iOS 17.5 and later it calls the internal `init(lazyContent:)`, which stores the closure in SwiftUI's internal `LazyView`. SwiftUI calls the closure as `LazyView`'s body. This is the same in the iOS 26.2 SDK and the iOS 27.0 SDK.
2. The closure is not `@Sendable` and it is formed in `PiApp.body`. `App` is `@MainActor`, so Swift infers the closure as main-actor isolated. SwiftUI is built in Swift 5 language mode (`-language-mode 5` in its `.swiftinterface`), and the parameter type `() -> Content` says nothing about isolation. So Swift 6 adds a runtime check (SE-0423, dynamic actor isolation) at the closure's start: it calls `swift_task_isCurrentExecutor` and traps off the main thread. The compiled `PiApp.o` shows this check in `closure #1 in PiApp.body.getter` and in the two closures of `PiApp.root.getter`.
3. SwiftUI runs the closure again whenever `PiApp.body` runs again. `PiApp` holds `@StateObject core` and reads `@Environment(\.scenePhase)`, so `PiApp.body` runs on every change the core publishes (for example each typed key that changes the view model) and on every scene phase change. Each run makes a new closure, so `LazyView` must update.
4. SwiftUI has a background render thread (`ViewGraphDisplayLink.asyncThread`, named `com.apple.SwiftUI.AsyncRenderer`). It runs a frame there only when every attribute to update allows an async update (`Attribute.allowsAsyncUpdate`, `ViewGraphFeature.allowsAsyncUpdate` in SwiftUICore). `LazyView` is SwiftUI's own view with no dynamic properties, so it qualifies. When a core change lands just before such a frame, the frame runs the closure on the background thread, the check fails, and the app stops.

What iOS 27 changed is not established. The app has the async renderer thread on iOS 26.3 too (spike 6), and the SDK path is the same. The crashes were only seen on iOS 27.0. Either way, the fix removes the main-actor dependency of the closure, so it does not depend on what the runtime does.

## Goals / Non-Goals

Goals:

- SwiftUI may run the window content closure on any thread without a crash.
- Main-actor work (`core.send(.start)`, `delegate.attach(core)`, `core.send(.foreground)`) still runs on the main actor.
- Swift 6, `SWIFT_STRICT_CONCURRENCY: complete`, warnings as errors and the runtime isolation checks stay on.

Non-Goals:

- Making other views of the app safe for the async renderer. No evidence shows SwiftUI runs them there (spike 5).
- The notification tap crash, the New thread keyboard overlap and encrypted notification text (change `phone-notification-fixes`).

## Decisions

### 1. `PiApp.body` passes a `@Sendable` closure

`apps/ios/Pi/PiApp.swift` becomes:

```swift
import SwiftUI

@main
struct PiApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var core: CoreShell
    @StateObject private var network: NetworkReporter

    init() {
        // unchanged
    }

    var body: some Scene {
        let (core, network, delegate) = (core, network, delegate)
        WindowGroup { @Sendable in
            PiWindow(core: core, network: network, delegate: delegate)
        }
    }
}
```

- Remove `@Environment(\.scenePhase) private var phase` and `private var root` from `PiApp`. Do not touch `init()`; the change `phone-notification-fixes` adds code there.
- A `@Sendable` closure is not isolated to the main actor. The compiler then proves it touches no main-actor state, and Swift adds no runtime check to it.
- The closure captures three references. `CoreShell` and `NetworkReporter` are `@MainActor final class`es, and `AppDelegate` is main-actor isolated through `UIApplicationDelegate`. Classes isolated to a global actor are `Sendable`, so the capture is allowed. The closure only stores them; it calls nothing on them.
- The locals are read in `PiApp.body`, which SwiftUI calls on the main actor.

### 2. `PiWindow` holds the content and the main-actor work

New file `apps/ios/Pi/PiWindow.swift`:

```swift
import SwiftUI

struct PiWindow: View {
    let core: CoreShell
    let network: NetworkReporter
    let delegate: AppDelegate
    @Environment(\.scenePhase) private var phase

    nonisolated init(core: CoreShell, network: NetworkReporter, delegate: AppDelegate) {
        self.core = core
        self.network = network
        self.delegate = delegate
    }

    var body: some View {
        #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("--record-app-attest") {
                AppAttestRecorderView()
            } else {
                root
            }
        #else
            root
        #endif
    }

    private var root: some View {
        RootView(core: core, network: network)
            .onAppear {
                core.send(.start)
                delegate.attach(core)
            }
            .onChange(of: phase) { _, new in
                if new == .active { core.send(.foreground) }
            }
    }
}
```

- `View` is `@MainActor`, so its memberwise init would be main-actor isolated. `nonisolated init` lets the `@Sendable` closure build it. The init only stores `Sendable` references, so it is safe on any thread.
- `body`, `onAppear` and `onChange` stay main-actor isolated. Their closures keep Swift's runtime check. SwiftUI calls these actions on the main thread.
- Each run of the closure builds a `PiWindow` with the same three references. SwiftUI compares the fields, finds no change and does not run `PiWindow.body` again.

### 3. The scene phase moves into `PiWindow`

The closure cannot read `PiApp`'s `phase`, because that is main-actor state. `PiWindow` reads `@Environment(\.scenePhase)` itself. In a view, this is the phase of the view's scene. In the `App`, it is the combined phase of all scenes. `Info.plist` has no `UIApplicationSupportsMultipleScenes`, so the app has one scene, and both values are the same. The existing desktop end-to-end scenario "The simulator app pairs, follows a thread and reconnects" checks the foreground report (background, back, reconnect within 4 seconds). It is the regression check for this move.

Passing `phase` from `PiApp` into `PiWindow` as a plain value was rejected. Then `PiWindow` would be a view without dynamic properties whose input changes, like `LazyView`, and SwiftUI might update its body on the background thread too.

### 4. Rejected alternatives

- Set SwiftUI's `DisableAsyncRendering` user default (found in SwiftUICore). It is undocumented, it hides the problem, and it slows rendering.
- `MainActor.assumeIsolated` in the closure. It runs the same check and traps the same way.
- `@preconcurrency import SwiftUI`, `nonisolated(unsafe)`, or a flag that disables dynamic isolation checks. They switch the safety check off instead of making the code safe. The brief rules them out.
- The old non-escaping `WindowGroup.init(content:)`. It is deprecated since iOS 18, the deployment target is 18.0, and warnings fail the build.

### 5. The deterministic check reads the compiled object files

Revised in review fix round 1 (see `tasks.md`): the scan no longer picks closures by the name `in PiApp.body.getter`. It finds the functions that call a `WindowGroup.init(` initializer and follows the closures they pass, as the scenario says. The text below is the first version.

New file `apps/ios/scripts/scene-isolation.test.mjs`, one `node:test` test named `no closure in PiApp.body carries the main-actor runtime check`:

- Object folder: `target/ios/Build/Intermediates.noindex/Pi.build/Debug-iphonesimulator/Pi.build/Objects-normal/arm64` under the repository root, as `ios.mjs build` leaves it. Fail with a clear message when the folder has no `.o` file.
- For each `.o` file, run `xcrun objdump -d -r --no-show-raw-insn <file>`. Split the output into functions at lines that match `^[0-9a-f]+ <(.+)>:$`. A function "has the check" when its lines contain `_swift_task_isCurrentExecutor` or `_swift_task_reportUnexpectedExecutor`. With `-r` the call shows as a relocation to that symbol.
- Demangle all function names in one call: `xcrun swift-demangle --simplified`, names on stdin, one per line, output in the same order.
- Assert, in this order:
  1. Some demangled name ends with `in PiApp.body.getter`.
  2. No demangled name that contains `in PiApp.body.getter` has the check. The failure message lists the names.
  3. Some other function has the check (on the fixed code, the actions in `PiWindow.root.getter` do). This shows the scan can see the check.
- On today's code, assertion 2 fails and names `closure #1 in PiApp.body.getter` (spike 7).

The `Verified by` line runs `ios.mjs build` first, so the object files match the source.

### 6. The typing UI test

New file `apps/ios/PiUITests/DemoTests+TypingStress.swift`, an extension of `DemoTests` (the class is already `@MainActor`), test `testNewThreadSheetTypingDoesNotCrash`:

- `let app = launchDemo()`, tap `app.buttons["new-thread"]` (wait up to 10 seconds), tap `app.element("new-thread-project-demo-pi-gui")`, wait up to 10 seconds for `app.element("new-thread-field")`, tap it.
- Loop 50 times: `field.typeText("hello world ")`, then `XCTAssertEqual(app.state, .runningForeground, "round \(round)")`.
- At the end assert `field.exists` and `app.buttons["new-thread-send"].isEnabled`.
- Use a new file so it does not touch `DemoTests+NewThread.swift`, which `phone-notification-fixes` edits. Use `launchDemo()` with no arguments; that call stays valid after `phone-notification-fixes` adds a defaulted `arguments` parameter.

A crash ends the app, so `typeText` fails or the state check fails. This test does not fail reliably on today's code: the crash is rare (spike 4).

## Spikes and assumptions

All spikes ran outside the worktree, on 2026-12-22, with Xcode 27.0 (27A266a) and Swift 6.4.

1. SDK declarations. `WindowGroup.init(makeContent:)` is `@export(implementation)` and calls `init(lazyContent:)` on iOS 17.5+. `App`, `Scene` and `View` are `@preconcurrency @MainActor`. SwiftUICore is built with `-language-mode 5`. The iOS 26.2 SDK in Xcode 26.2 has the same `makeContent` to `lazyContent` path. Result: confirmed.
2. Where Swift puts the check. In a spike app (`/tmp/asyncspike`, Swift 6, strict concurrency complete), `objdump` shows `swift_task_isCurrentExecutor` calls in `closure #1 in SpikeApp.body.getter` and other closures, but not in any `View.body` getter. In the real `PiApp.o`: `closure #1 in PiApp.body.getter`, `closure #1 in PiApp.root.getter`, `closure #2 in PiApp.root.getter`. Result: confirmed.
3. Natural reproduction in a spike app. A spike app with an App-level `@StateObject` that publishes every 2 to 10 ms, a WindowGroup closure that reads it, `repeatForever` spinners like `RunningSpinner`, a NavigationStack, a toolbar, a sheet with a text field and a blocked main thread never started the async renderer thread (checked with `sample`). Result: not reproduced. The cause of the thread's start in the real app was not found.
4. Natural reproduction in the real app. A UI test runner outside the worktree drove the real debug build (`XCUIApplication(bundleIdentifier: "me.kirsteins.pi")`) on a new iOS 27.0 simulator: Try demo, New thread, pick pi-gui, type "hello world " 60 times. The app has the async renderer thread on the thread list and in the sheet (`sample`). One run crashed with the exact stack (report `Pi-2026-12-22-163112.ips`, my simulator `9597DAE2`), about 58 seconds after launch, near the end of the run. Later runs did not crash: 60 rounds, 80 rounds, 15 background/foreground rounds on the thread list. Result: reproduced once; rare.
5. Which bodies the real async renderer runs. lldb attached to the real app with a breakpoint on `ViewBodyAccessor.updateBody` limited to the `com.apple.SwiftUI.AsyncRenderer` thread, during the typing run. It recorded about 2650 async frames and no view body updates. Result: in normal use the async renderer rarely runs any body; the scene's `LazyView` is the one seen in crashes.
6. iOS 26.3. The same app build on an iOS 26.3 simulator also has the async renderer thread, and 30 typing rounds passed. Result: the thread is not new in iOS 27; the iOS 27 change stays unknown.
7. Forced reproduction. In the spike app, a background thread called SwiftUI's test hook `_BenchmarkHost._renderAsyncForTest(interval:)` on the root hosting view every 1 ms, while the App's `@StateObject` published. It trapped with the same top frames (`closure #1 in SpikeApp.body.getter` <- `LazyView.body.getter`) on iOS 27.0 and on iOS 26.3. Result: reproduced on purpose. The hook is not used as the regression check: after the fix it then ran the spike's own `Content.body` (a view with `@ObservedObject`) on the background thread and trapped in a `NavigationStack` closure there. The real renderer does not do that (spike 5), so the hook is stricter than SwiftUI and would flag every view of the app.
8. The fix in the real app. In a copy of `apps/ios` under `/tmp/pifix`, Decisions 1 to 3 built with the project's settings (`xcodebuild build-for-testing`, the same arguments as `ios.mjs build`) with no Swift warning. `objdump` of the new `PiApp.o`: `closure #1 in PiApp.body.getter` has no check; `closure #1` and `closure #2 in PiWindow.root.getter` keep it. The fixed app then passed 80 typing rounds and 15 background/foreground rounds with the sheet open, with no crash.
9. The other task's files. `phone-notification-fixes` changes `PiApp.init()`, `RootView.swift`, `DemoTests.swift` (adds a defaulted `arguments` parameter to `launchDemo`), `DemoTests+NewThread.swift`, `ios.mjs` and `project.yml`. This change edits only `PiApp`'s stored properties and `body`, and adds new files.

## Risks / Trade-offs

- [The UI test is probabilistic] -> The deterministic check is the object scan. The UI test guards the user flow.
- [Other views might one day run on the async renderer] -> Not seen (spike 5). Out of scope. If it happens, a new crash report will name the view.
- [`scenePhase` is now per scene] -> Same value with one scene. Covered by the existing desktop end-to-end scenario.
- [The object scan depends on `objdump` and `swift-demangle` output] -> Both ship with Xcode. The scan's third assertion fails if it stops seeing the check at all.
- [GitHub CI does not run the iOS checks] -> All checks run locally, as for the rest of `apps/ios`.

## Review bar

The scenario checks prove:

- The window content closure of `PiApp.body` is compiled without a main-actor runtime check, so it can run on any thread (object scan). This fails on today's code.
- In the demo, 50 rounds of typing in the New thread sheet finish with the app running (UI test).

The existing checks prove that the app builds with Swift 6, complete strict concurrency and warnings as errors (`ios.mjs build`, `ios.mjs guardrails`), that the other UI tests pass, and that foreground is still reported (desktop end-to-end scenario).

Not verified, accepted risk:

- A run that fails on today's code through SwiftUI's real async renderer. The crash is too rare for a reliable check.
- Why iOS 27 shows the crash and iOS 26 did not.
- Release builds and real devices.
- Whether SwiftUI ever runs other app view bodies on the async renderer.
