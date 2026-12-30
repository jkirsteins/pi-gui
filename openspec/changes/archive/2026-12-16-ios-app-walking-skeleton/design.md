# Design

## Context

See proposal.md for why. The binding decisions of epic TASK-360 are in `docs/remote-architecture.md` ("Confirmed decisions"). The ones that shape this design:

- The desktop is the source of truth. The phone mirrors it and sends commands (decision 1).
- Rust core, native UI. Client logic must not be iOS-specific (decision 4). SwiftUI only draws the core's view model and forwards events. There is no business logic in Swift.
- Bundle id `me.kirsteins.pi`, team FN5YR78T7X. Never register temporary App IDs. This change builds for the simulator only and registers nothing.
- No CI work. Every check runs locally through documented commands. macOS only.

What exists: the Crux core `crates/pi-remote-core` (spec `openspec/specs/remote-client-core/spec.md`), its FFI object `CoreFfi` (`src/ffi.rs`), its demo host (`src/demo.rs`), the iOS build spike `spikes/remote-foundation/crux-ios/`, the relay `apps/relay` with its local `wrangler dev` runner, and the desktop e2e harness for phones (`apps/desktop/tests/helpers/remote-bridge.ts`, `stop-work-rig.ts`).

Decisions from the discussion with the user:

- A run of consecutive tool entries folds into one group in the core's view model. No protocol change.
- The end-to-end test uses the real pi-gui desktop in e2e test mode with the scripted model, a local relay and the existing harness.
- The camera path is checked with an injected scanner result and the camera usage string, because the simulator has no camera.
- Split (2026-12-16): markdown and syntax highlighting are TASK-360.19. In this change, assistant text shows as plain text, and no markdown code or dependency is added. The spike results for that part are in TASK-360.19's notes.
- Guardrails (2026-12-16): Swift 6 language mode, complete strict concurrency checking, and warnings as errors in every configuration, test builds included. A check proves that a warning fails the build. SwiftLint, swift-format, Rust workspace lints and commit hooks are TASK-360.20.

## Goals / Non-Goals

Goals: the 10 scenarios in `specs/remote-client-core/spec.md` and `specs/ios-app/spec.md`. The existing remote-client-core scenarios keep passing.

Non-goals (each is also in "Left out" at the end): markdown and highlighting, linters and formatters, cards, new threads, push notifications, TestFlight, device builds and signing with the team, App Attest, settings, attachments, CI, desktop or relay or protocol changes.

## Pre-design spikes

All spikes ran on 2026-12-15 and 2026-12-16 on this Mac (macOS 27, Apple silicon, Xcode 27.0 with Swift 6.4, iOS 26.3 simulator runtime, Rust 1.95.0, Node 26) in the throwaway folder `/tmp/ios-spike/`. It held a copy of the Rust workspace (`/tmp/ios-spike/repo`) and a `git archive` of this worktree with `pnpm install` (`/tmp/ios-spike/full`). The spike core also carried markdown types; they do not change the results below.

| #   | Assumption                                                                                                                            | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | facet typegen writes Swift for the new view types and the app decodes them.                                                           | Holds, with one rule: a Rust field or case name is written to Swift as-is, so it must not be a Swift keyword. A field named `class` produced "Keyword 'class' cannot be used as an identifier". Enums with data, nested `Vec`s and `Option`s decoded in the app.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2   | The real core with BoltFFI 0.32.1 builds into a simulator app with xcodegen and xcodebuild, and the demo streams in Swift.            | Holds. `boltffi pack apple --release` in `crates/pi-remote-core` (with a `boltffi.toml` like the spike's, `ffi-only` layout) wrote `PiRemoteCore` (xcframework, simulator arm64) in 42 s. A codegen binary wrote the `PiRemoteTypes` Swift package. The generated `Request.id` is a `UInt32`. The types package exports no `Serde` product, so the shell encodes the random output by hand: an 8-byte little-endian length, then the bytes. Timer outputs are empty bytes. In the app the demo's streaming entry grew from 110 to 144 characters in 2 s.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 3   | Keychain works in a simulator build as the tests build it.                                                                            | Unsigned (`CODE_SIGNING_ALLOWED=NO`): `SecItemAdd` and `SecItemCopyMatching` return -34018 (`errSecMissingEntitlement`). Signed to run locally (`CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM=`, signature `adhoc`, no team): add 0, read 0, the data matches, and the item is still there after the test terminates and relaunches the app. The UI test target then needs `GENERATE_INFOPLIST_FILE: YES`. Keychain items stay on a simulator after the app is uninstalled, so a reused simulator starts already paired (seen in a spike run). A new simulator per run avoids that.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 4   | The simulator app opens a plain `ws://127.0.0.1` WebSocket.                                                                           | Holds with no App Transport Security exception. `URLSessionWebSocketTask` to a local Node echo server sent and received a text frame.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 5   | Close codes reach the shell.                                                                                                          | A local server sent a close frame with 4409. In 5 of 5 runs the delegate's `didCloseWith` reported 4409 first, and the pending `receive` then failed (error 57) with `closeCode` 4409.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 6   | `xcodebuild test` on a new simulator runs XCUITests, and the test gets data from the orchestrator.                                    | Holds. Environment variables named `TEST_RUNNER_<NAME>` on the `xcodebuild test-without-building` process reach the UI test as `<NAME>`. `typeText` of a 187-character pairing payload typed it exactly. A new simulator boots in about 30 s on this machine.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | XCUITest can check a folded group and frames.                                                                                         | Holds. A collapsed `DisclosureGroup` hid its row, and a tap on its label showed it. Asking `isHittable` of an element off screen throws ("Activation point invalid"), so tests compare frames instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 8   | The real core pairs with the real desktop through the local relay from the simulator app, and Playwright and XCUITest can coordinate. | Holds. A Playwright spec (in the `/tmp` copy, under `apps/desktop/tests/production/`) started a local relay and the desktop with the scripted model, made thread "Alpha", turned phone access on, got the payload with `createRemotePairing`, and spawned `xcodebuild test-without-building` with `TEST_RUNNER_PI_E2E_PAYLOAD`. Times from the spawn: app unpaired 6.8 s, after Pair the core was online and stale 11.5 s, the desktop dialog showed 11.9 s, after Allow the app had "Alpha" and a fresh view at 12.2 s (the desktop holds the phone's `subscribe` until Allow and then answers it), the desktop transcript had the phone's message at 13.9 s, after the desktop restart the app was desktop offline at 14.3 s and online at 15.8 s, a message after the restart reached the new desktop at 17.4 s, after terminate and relaunch the app was online from the Keychain at 23.6 s. After the relay stopped, the app reached reconnecting attempt 5 in 12 s; going home and back gave attempt 6 2.0 s later. The core's wait before attempt 6 is 8 to 16 s. The whole test passed in 53 s. No signal channel besides the payload was needed: each side waits for what the product shows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 9   | Swift 6, complete strict concurrency and warnings as errors work for the app, its UI tests and the generated packages.                | Holds, with two findings. Project-level xcodegen `settings.base` with `SWIFT_VERSION: "6.0"`, `SWIFT_STRICT_CONCURRENCY: complete`, `SWIFT_TREAT_WARNINGS_AS_ERRORS: YES` and `GCC_TREAT_WARNINGS_AS_ERRORS: YES` reached both targets (`-showBuildSettings`; the compile lines had `-swift-version 6` and `-warnings-as-errors`). **Generated packages:** in the Xcode build they compile in their own package language mode (tools 5.8 and 5.9) and printed 0 warnings. Compiled by hand with `swiftc -swift-version 6 -strict-concurrency=complete -warnings-as-errors`, `Serde`, `PiRemoteTypes` and the BoltFFI `PiRemoteCore` binding all compiled with 0 diagnostics, so they stay clean if a later tool version moves them to Swift 6. **Shell code:** a `static let` dictionary `[String: Any]` is an error (not `Sendable`), so the Keychain query is a computed property; `Text("\(value)")` with a non-string value is a deprecation error, so plain strings use `Text(verbatim:)`; the `URLSessionWebSocketDelegate` methods are `nonisolated` and hop to the main actor with `Task { @MainActor in }`, which compiled clean. **Injected probes:** an unused value in `Pi` failed the build, so did an unused value in `PiUITests`, and so did a call to a `@MainActor` function from a nonisolated one in `Pi`; a `#warning` failed. **Finding 1:** an `XCUIApplication()` made in a nonisolated function of `PiUITests` stayed a _warning_ and the build passed (exit 0), because XCTest's main-actor annotations are downgraded to warnings that `-warnings-as-errors` does not escalate; `OTHER_SWIFT_FLAGS: -Werror ActorIsolatedCall` did not change that. Each UI test class is therefore `@MainActor` (then the original spike tests had 0 warnings), and the build script fails on any `warning:` line for a Swift file under `Pi/` or `PiUITests/`; on the probe's output that rule found exactly 1 line, and on the clean build 0. **Finding 2:** xcodegen lists source files explicitly, so a new file only builds after `xcodegen generate`; a probe build must regenerate the project. |
| 10  | The network-change report can be checked without a human.                                                                             | Holds, through a debug-only seam. A `@MainActor` `NetworkReporter` owned an `NWPathMonitor` (handler on a background queue, hop with `Task { @MainActor in }`) and a `pathUpdated()` that counts updates and sends `NetworkChanged` from the second one on. The real monitor delivered its first update at launch (count 1). With the launch variable `PI_TEST_SEAMS=1`, a debug button "Simulate network change" called the same `pathUpdated()`. The app paired with a payload whose relay is `ws://127.0.0.1:9` (nothing listens), so it kept retrying. At "attempt 5" a tap on the button gave "attempt 6" 0.39 s later; without a tap, the next attempt came 25 s later. Without the launch variable the button did not exist. It compiled clean under the guardrails. Because the first update is skipped, the tap reaches the core only when the real monitor already delivered its first update, so the check also shows that the monitor runs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## Decisions

### 1. Layout and build

- `apps/ios/project.yml` (xcodegen), `apps/ios/Pi/` (app sources), `apps/ios/PiUITests/` (XCUITests), `apps/ios/scripts/ios.mjs` (build, guardrails and test), `apps/ios/README.md` (commands). No `package.json` in `apps/ios`, so it does not become a pnpm workspace member.
- Generated and ignored (add to `.gitignore`): `/apps/ios/generated/` and `/apps/ios/*.xcodeproj/`. Build output goes to `/target/ios/` and `/target/ios-guardrails/` (already ignored by `/target/`).
- `crates/pi-remote-core/boltffi.toml`: package `pi-remote-core`, crate `pi_remote_core`, `[targets.apple] output = "../../apps/ios/generated/PiRemoteCore"`, `include_macos = false`, `ios_architectures = []`, `simulator_architectures = ["arm64"]`, `[targets.apple.swift] module_name = "PiRemoteCore"`, `[targets.apple.spm] package_name = "PiRemoteCore"`, `layout = "ffi-only"`.
- `crates/pi-remote-core/src/bin/codegen.rs` with `[[bin]] name = "codegen"`, `required-features = ["facet_typegen"]`. It writes the Swift package `PiRemoteTypes` into the folder given as its one argument.
- `project.yml`: project `Pi`; project-level `settings.base` with `SWIFT_VERSION: "6.0"`, `SWIFT_STRICT_CONCURRENCY: complete`, `SWIFT_TREAT_WARNINGS_AS_ERRORS: YES` and `GCC_TREAT_WARNINGS_AS_ERRORS: YES` (so every target and configuration gets them); packages `PiRemoteCore` (`./generated/PiRemoteCore`) and `PiRemoteTypes` (`./generated/PiRemoteTypes`); target `Pi` (application, iOS 18.0, sources `Pi`, both packages, Info.plist `Pi/Info.plist` generated by xcodegen with `UILaunchScreen: {}` and `NSCameraUsageDescription: "Scan the pairing code that pi-gui shows on your Mac."`, `PRODUCT_BUNDLE_IDENTIFIER: me.kirsteins.pi`); target `PiUITests` (`bundle.ui-testing`, iOS 18.0, sources `PiUITests`, depends on `Pi`, `PRODUCT_BUNDLE_IDENTIFIER: me.kirsteins.pi.uitests`, `GENERATE_INFOPLIST_FILE: YES`); scheme `Pi` that builds both and tests `PiUITests`. No entitlements file (no push in this change). The generated packages keep their own package settings (spike 9).
- `ios.mjs` has one shared function `buildApp(projectDir, derivedDataPath)`: it runs `xcodegen generate --quiet` in `projectDir`, then `xcodebuild build-for-testing -project <projectDir>/Pi.xcodeproj -scheme Pi -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath <derivedDataPath> -skipPackagePluginValidation ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM=` (spike 3: signed to run locally, so the Keychain works). It streams and keeps the output. It fails when xcodebuild fails, and also when the output has a line that matches `<projectDir>/(Pi|PiUITests)/<path>.swift:<line>:<column>: warning:` (spike 9, finding 1); it then prints those lines. `<projectDir>` matches both the absolute path given and its `fs.realpathSync` form, because macOS temporary folders show up as `/var/...` and `/private/var/...`.
- `ios.mjs build` steps, each failing the command on a non-zero exit:
  1. `rustup target add aarch64-apple-ios-sim`.
  2. Install `boltffi_cli` 0.32.1 into `target/tools` when `target/tools/bin/boltffi --version` does not print 0.32.1 (`cargo install --locked boltffi_cli --version 0.32.1 --root target/tools`).
  3. Delete `apps/ios/generated`, then `cargo run --locked -p pi-remote-core --bin codegen --features facet_typegen -- apps/ios/generated`.
  4. In `crates/pi-remote-core`: `target/tools/bin/boltffi pack apple --release` with `IPHONEOS_DEPLOYMENT_TARGET=18.0`, the app's deployment target.
  5. `buildApp("apps/ios", "target/ios")`.
  6. Read `target/ios/Build/Products/Debug-iphonesimulator/Pi.app/Info.plist` with `plutil -extract <key> raw`: fail unless `CFBundleIdentifier` is `me.kirsteins.pi` and `NSCameraUsageDescription` is not empty.
     All Rust commands run with `~/.cargo/bin` first on `PATH`, as `scripts/check-cargo-test.mjs` does.
- `ios.mjs guardrails` (Decision 2).
- `ios.mjs test [--no-build] [--only <Target/Class/test>] [--env NAME=VALUE]...`: runs `build` unless `--no-build`; picks the newest available iOS runtime and its first iPhone device type from `xcrun simctl list runtimes -j` (as `spikes/remote-foundation/crux-ios/check.sh` does); creates a simulator named `pi-ios-test-<pid>`, boots it and waits with `simctl bootstatus -b`; runs `xcodebuild test-without-building -project apps/ios/Pi.xcodeproj -scheme Pi -destination id=<udid> -derivedDataPath target/ios` with `-only-testing:<value>` for `--only`, or `-skip-testing:PiUITests/DesktopE2ETests` without it; passes each `--env NAME=VALUE` as `TEST_RUNNER_NAME=VALUE` in the xcodebuild environment; streams xcodebuild output; always shuts down and deletes the simulator (also on failure and on SIGINT), then fails if `simctl list devices -j` still lists it; exits with xcodebuild's status when that is non-zero.

### 2. The guardrail check

`node apps/ios/scripts/ios.mjs guardrails`:

1. Run `build` (so the generated packages and the project exist).
2. For each of the targets `Pi` and `PiUITests` and each configuration `Debug` and `Release`, run `xcodebuild -project apps/ios/Pi.xcodeproj -target <target> -configuration <configuration> -showBuildSettings` and fail unless it prints `SWIFT_VERSION = 6.0`, `SWIFT_STRICT_CONCURRENCY = complete`, `SWIFT_TREAT_WARNINGS_AS_ERRORS = YES` and `GCC_TREAT_WARNINGS_AS_ERRORS = YES`.
3. Make a temporary folder (`mkdtemp` under the OS temp folder). Copy `apps/ios/project.yml`, `apps/ios/Pi` and `apps/ios/PiUITests` into it, and symlink `generated` to the real `apps/ios/generated`. The real `apps/ios` is never changed.
4. For each probe, write the probe file `GuardrailProbe.swift` into the folder named below, call `buildApp(<temp>, "target/ios-guardrails")`, expect it to fail, expect the output to contain `GuardrailProbe.swift`, then delete the probe file:
   - `Pi/GuardrailProbe.swift`: `func guardrailProbe() { let unused = 1 }`
   - `PiUITests/GuardrailProbe.swift`: `func guardrailProbe() { let unused = 1 }`
   - `PiUITests/GuardrailProbe.swift`: `import XCTest` and `func guardrailProbe() { _ = XCUIApplication() }` (this one is caught by the warning-line rule of `buildApp`, spike 9 finding 1)
5. Call `buildApp(<temp>, "target/ios-guardrails")` once more without a probe and expect it to pass.
6. Delete the temporary folder in a `finally` block.

### 3. View model additions

New types in `src/view.rs`, all `Facet, Serialize, Deserialize, Clone, Debug, PartialEq, Eq`, enums with data `#[repr(C)]`. No field or case name is a Swift keyword (spike 1).

```rust
pub enum ScreenView { Starting, Pairing { busy: bool }, Threads }
pub enum BannerTone { Neutral, Good, Warning, Error }
pub struct BannerView { pub title: String, pub detail: Option<String>, pub tone: BannerTone }

pub enum ItemView {
    Message { index: u32, kind: EntryKindView, streaming: bool, text: String },
    Tools { summary: String, running: bool, tools: Vec<ToolRowView> },
}
pub struct ToolRowView { pub index: u32, pub label: String, pub running: bool }
```

- `ViewModel` gains `screen: ScreenView` and `banner: BannerView`. `ThreadView` gains `items: Vec<ItemView>`, after `entries`.
- `entries` stays. The existing tests and the paging rules read the raw entries; `items` is the drawn form. Swift draws only `items`. TASK-360.19 replaces `Message.text` with markdown blocks for assistant entries.
- Screen rule (`Model::screen`): `Starting` when the state is starting; `Threads` when `creds` is set or the state is demo; otherwise `Pairing { busy }` with `busy = pending.is_some() && !matches!(state, Unpaired | Incompatible { .. })`.
- Banner rule: a pure function `banner(state: &ConnectionView, stale: bool) -> BannerView` in `src/view.rs` with exactly the texts of the scenario table. Incompatible: "Update this app. ..." when `desktop.min > phone.max`, else "Update pi-gui on your Mac. ...". The texts are English only; localization is out of scope.
- Items (`src/items.rs`, `fn items(entries: &[TranscriptEntry]) -> Vec<ItemView>`): walk the mirror's entries in order. A user or assistant entry is a `Message` with its raw text. Consecutive tool entries become one `Tools`: rows with `label = text` and `running = streaming`; `running` = any row running; `summary` = the label for one row and `format!("{n} tool calls")` for more.

### 4. Demo content

In `src/demo.rs`:

- `REPLY` becomes a text of at least 120 words (at 3 words per 400 ms tick, a reply streams for at least 16 s), so UI tests can steer, queue and stop while it runs.
- Thread `demo-3` "Fix the contact form" gets these 6 entries instead of `history(8)`, all not streaming: 0 user `Why does the contact form fail?`; 1 assistant `The form posts to an old endpoint, so the server answers 404.`; 2 tool `Read src/form.ts`; 3 tool `Ran pnpm test`; 4 tool `Edited src/form.ts`; 5 assistant `Fixed. The tests pass.`

The existing demo test (`tests/demo.rs`) sends to `demo-3` and counts entries relative to the start, so it keeps passing.

### 5. The Swift shell

Files in `apps/ios/Pi/`. All code compiles under the guardrails (spike 9): shell types are `@MainActor`, callbacks from other queues hop with `Task { @MainActor in }`, and plain strings show with `Text(verbatim:)`.

- `PiApp.swift`: `@main`. Holds `@StateObject var core = CoreShell()` and one `NetworkReporter` that sends `.networkChanged` to it. Shows `RootView`. Sends `.start` once in `onAppear`. On `scenePhase` becoming `.active` it sends `.foreground`.
- `Shell/NetworkReporter.swift`: `@MainActor final class NetworkReporter` (spike 10). It owns an `NWPathMonitor` started on its own background queue; the handler calls `pathUpdated()` on the main actor. `pathUpdated()` counts updates and sends `.networkChanged` for every update after the first one, because the monitor reports the current path once at start.
- `Shell/CoreShell.swift`: `@MainActor final class CoreShell: ObservableObject` with `@Published private(set) var view: ViewModel`, a `CoreFfi`, and `func send(_ event: Event)`. It decodes `Requests` and handles each request on the main actor:
  - `render`: decode `ViewModel` from `core.view()` and publish it.
  - `timer(ms)`: `Task { try? await Task.sleep(for: .milliseconds(ms)); resolve(id, []) }`.
  - `random(len)`: `SecRandomCopyBytes`, then resolve with the 8-byte little-endian length followed by the bytes (spike 2).
  - `store`: `Keychain.load()` -> `StoreOutput.loaded(value:)`; `save` and `delete` -> `StoreOutput.done`.
  - `socket`: `Sockets` (below).
    Every `resolve` result is handled the same way. Bytes that do not decode are ignored.
- `Shell/Keychain.swift`: one generic password item, service `me.kirsteins.pi.remote`, account `credentials`, accessible `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`. The base query is a computed property (spike 9). Save deletes, then adds.
- `Shell/Sockets.swift`: one `URLSession` with a delegate and the main queue. `connect(conn, url)` keeps `(task, requestId)` by `conn` and starts a receive loop. `didOpenWithProtocol` (a `nonisolated` delegate method) resolves `opened` on the main actor. A received string resolves `text`, data resolves `binary`, then the loop continues. `didCloseWith` and a failed `receive` both resolve `closed(code)` with `task.closeCode.rawValue`, or 1006 when it is `.invalid`, and remove the entry, so each socket reports one close (spike 5). `sendText` and `sendBinary` send and ignore send errors. `close(conn)` removes the entry and cancels the task with `.normalClosure`; nothing is reported after it. A URL that does not parse resolves `closed(1006)` at once.

### 6. Screens

- `RootView`: `.safeAreaInset(edge: .top) { BannerBar(banner) }` on every screen. Inside `#if DEBUG`, when `ProcessInfo.processInfo.environment["PI_TEST_SEAMS"] == "1"`, the inset also shows a small button "Simulate network change" (identifier `test-network-change`) that calls the `NetworkReporter`'s `pathUpdated()`. Release builds have no such button. Body by `view.screen`: `starting` -> `ProgressView`; `pairing(busy)` -> `PairView`; `threads` -> `NavigationStack { ThreadListView }` with `.navigationDestination(isPresented:)` bound to `view.thread != nil` (setting it to false sends `.closeThread`) that shows `ThreadScreen`.
- `BannerBar`: title (headline) and detail (footnote). Background by tone: neutral `Color.gray.opacity(0.15)`, good `Color.green.opacity(0.2)`, warning `Color.orange.opacity(0.25)`, error `Color.red.opacity(0.25)`.
- `PairView`: `TextField("Pairing code")`, Pair (sends `.pair(code:)` with the field's text), "Scan QR code" (opens `ScannerSheet`), "Try demo" (sends `.startDemo`), a `ProgressView` and "Connecting to your desktop..." while busy, and the pairing error: `invalidCode` -> "This is not a pi-gui pairing code.", `refused` -> "The desktop refused this code. Make a new code in pi-gui Settings."
- `ScannerSheet`: VisionKit `DataScannerViewController` with `.barcode(symbologies: [.qr])`; the first recognized item's `payloadStringValue` sends `.pair(code:)` and closes the sheet. When `DataScannerViewController.isSupported && isAvailable` is false it shows "The camera is not available. Paste the code instead." In `#if DEBUG`, when `ProcessInfo.processInfo.environment["PI_TEST_SCAN_RESULT"]` is set, the sheet sends that text and closes on appear, without the camera.
- `ThreadListView`: `List` with one `Section(project.name)` per project; each row is a `Button` that sends `.openThread(thread:)`. A row shows the title, "Running" or "Failed" (nothing when idle), the stage in a capsule badge, the backlog task, and a filled circle with the accessibility label "Needs you" when `needsYou`.
- `ThreadScreen`: navigation title = thread title. `ScrollView` with `LazyVStack` of the items, then `ComposerBar` at the bottom (`.safeAreaInset(edge: .bottom)`). A top row (shown while `hasOlder`) has `onAppear` that sends `.loadOlder` when `!loadingOlder`, and shows a `ProgressView` while `loadingOlder`. `.defaultScrollAnchor(.bottom)`.
- `MessageView`: `Text(verbatim: text)`, user messages right-aligned in a tinted bubble, assistant messages full width. Swift never parses markdown.
- `ToolGroupView`: a group of one shows its row; a larger group is a `DisclosureGroup(summary)` collapsed by default, with its expanded state kept in `@State` keyed by the first row's index. A row is one line: a `ProgressView` when running, else a `wrench` symbol, then the label, in `.footnote`.
- `ComposerBar`: `TextField("Message")` and the buttons Send, Steer, Queue, Stop, each shown only when `canSend`, `canSteer`, `canQueue`, `canStop`. Send, Steer and Queue send their event with the field's text and clear the field. Stop sends `.stop`. A `ProgressView` while `pending`. The error text below when set.

Accessibility identifiers, used by the UI tests:

| Element                                            | Identifier                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| banner title / detail                              | `banner-title` / `banner-detail`                                     |
| pairing field, Pair, Scan, Try demo, pairing error | `pairing-code`, `pair`, `scan`, `try-demo`, `pairing-error`          |
| thread row                                         | `thread-<thread id>`                                                 |
| message text                                       | `message-<entry index>`                                              |
| tool group summary row                             | `tools-<first row index>`                                            |
| debug network-change button                        | `test-network-change`                                                |
| composer field, Send, Steer, Queue, Stop, error    | `composer-field`, `send`, `steer`, `queue`, `stop`, `composer-error` |

Buttons keep their visible labels (Pair, "Scan QR code", "Try demo", Send, Steer, Queue, Stop), so tests may query by label or by identifier.

### 7. UI tests

`apps/ios/PiUITests/`. Every test class is `@MainActor final class ...: XCTestCase` (spike 9).

- `Support.swift`: `waitForLabel(_ element: XCUIElement, equals: String, timeout:)` polls every 0.25 s and fails with the last label.
- `PairingTests.testPasteAndScanFeedPairing`, `DemoTests.testThreadListGroupsByProject`, `testOpenThreadStreamsAndLoadsOlder`, `testToolCallsFold`, `testComposerSendsSteersQueuesAndStops`: each launches the app fresh and follows its scenario. "Scroll to the top" is `swipeDown` on the transcript scroll view. "Grows" compares the label length of the last `message-<index>` text at two moments 2 s apart. "Above" and "below" compare element frames (spike 7).
- `DesktopE2ETests.testPairsFollowsAndReconnects`: reads `PI_E2E_PAYLOAD` from the environment and fails at once when it is missing. It sets `app.launchEnvironment["PI_TEST_SEAMS"] = "1"` before every launch. Steps and timeouts: wait for "Not paired" (30 s), type the payload, tap Pair; wait for the row text "Alpha" (180 s) and banner "Online" (30 s); tap "Alpha", type "from my phone", tap Send; wait for "Desktop offline" (180 s), then "Online" (180 s); type "after restart", tap Send, wait 3 s; `terminate()`, `launch()`; wait for "Online" (60 s), assert no `pairing-code` field and the row "Alpha"; open "Alpha", send "after relaunch"; wait for "Reconnecting (attempt 5)" (180 s); `XCUIDevice.shared.press(.home)`, sleep 1 s, `activate()`; wait for "Reconnecting (attempt 6)" (4 s); tap "Simulate network change"; wait for "Reconnecting (attempt 7)" (4 s). The core's wait before attempt 7 is 15 to 30 s, so a pass shows the network report.

### 8. End-to-end orchestration

`apps/desktop/tests/production/ios-app.spec.ts`, test "the simulator app pairs, follows a thread and reconnects", timeout 900 s, skipped unless `process.platform === "darwin"`. `tests/production` is outside the default lanes, so the core lane never runs it.

1. Run `node apps/ios/scripts/ios.mjs build` (from the repo root) and fail on a non-zero exit. This runs before the desktop starts, so the 5-minute pairing secret is not spent on the build.
2. `startLocalRelay()`; a new profile with `writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url })`; `startStopWorkRig({ workspacePath, userDataDir, reply: () => ({ text: "Scripted reply" }) })`; `createNamedThread(window, "Alpha")`; `turnOnPhoneAccess(window)`; `payload = await createRemotePairing(harness)`.
3. Spawn `node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DesktopE2ETests/testPairsFollowsAndReconnects --env PI_E2E_PAYLOAD=<payload>` and keep its output.
4. Wait for the dialog "Allow this phone?" (180 s) and click Allow.
5. `clickSession(window, "Alpha")`; the transcript contains "from my phone" (180 s) and "Scripted reply" (60 s).
6. `rig.close()`; start a new rig with the same `workspacePath`, `userDataDir` and reply; `clickSession(window, "Alpha")`; the transcript contains "after restart" (180 s), then "after relaunch" (180 s).
7. `relay.stop()`. Wait for the child to exit (300 s) and expect code 0; on another code print the last 4000 characters of its output.
8. In `finally`: kill the child if it still runs, close the rig.

`turnOnPhoneAccess(window)` moves from the local `turnOn` in `apps/desktop/tests/core/remote-api.spec.ts` to `apps/desktop/tests/helpers/remote-bridge.ts`, and `remote-api.spec.ts` imports it.

## Review bar

What the checks prove:

- The banner title, detail and tone for every connection state, and the screen for starting, unpaired, pairing, paired, revoked and demo (cargo test).
- Tool grouping, its running flag and summary, and that message text stays raw (cargo test).
- The command-line build with bundle id and camera usage string, and UI test runs on a new simulator that is deleted afterwards.
- The guardrails: the four build settings in both targets and both configurations, and that a warning in the app, a warning in the UI tests and an XCTest main-actor warning each fail the build, while the same copy without a probe builds.
- On the simulator against the demo: the pairing screen, the paste and the injected scan reaching the core's pairing (shown by the core's error), the thread list sections and row marks, streaming growth, paging on scroll, the folded tool group, and the composer's buttons and messages.
- Against a real desktop and relay: pairing by paste, the desktop's Allow, the thread list, a message the desktop receives, the offline and online banners across a desktop restart, the Keychain relaunch, and the foreground and network-change reports that each reconnect at once. The network check goes through the debug seam into the same handler as the real `NWPathMonitor`; it passes only if the monitor delivered its first update.

What they leave out (accepted risks):

- Visual drawing: colors, fonts, spacing, bubble style and dark mode. Tests check texts, frames and visibility only.
- The real camera. The simulator has no camera. Only the injected scanner result and the usage string are checked.
- A real network path change. The simulator cannot change its network path, so the check injects one update through the debug seam. That `NWPathMonitor` reports later path changes, and not only the first, is Apple's behaviour and is not tested.
- The banners for in use elsewhere, incompatible and revoked on screen. Their texts are checked in the core; the app draws every banner the same way, which the demo and e2e runs show.
- Warnings inside the generated packages: they build in their own package mode and are not under the warning rule. Spike 9 showed they have none, also under Swift 6.
- Device builds, signing with the team, and real-device Keychain behaviour.
- Scroll position when older entries are prepended, and auto-scroll while streaming.

## Size

After the split the change has 10 scenarios: 2 cargo tests, the build check, the guardrail check, 5 UI tests on the demo and 1 end-to-end test. It adds no Rust dependency. By estimate it is about 1700 lines: about 350 in the Rust core and its tests, about 900 Swift (shell, 8 small views, 4 test files), about 300 in `ios.mjs`, and about 150 in the e2e spec and helper. That is one reviewable pull request.

## Left out

- Markdown and syntax highlighting: TASK-360.19. Assistant text shows as plain text here.
- SwiftLint, swift-format, Rust workspace lints and commit hooks: TASK-360.20.
- Device name in the handshake: the core calls `initiate` without a name, so the desktop dialog shows "Unnamed phone". A name needs a new core event field; it is later polish.
- Leaving the demo without relaunching the app: the core has no event for it, and Try demo is for App Review and screenshots.
- Pairing again after "incompatible" during a first pairing: the core accepts `Pair` only when unpaired, revoked or in demo. The user relaunches after updating.
- Localization of the banner and error texts.
- Moving the core off the main thread.
- Cards, new threads, push notifications, TestFlight, App Attest, settings, attachments and CI: later subtasks of the epic.

## Review fix round 1

Review of PR #159 at head 612fc4c3 raised 4 BLOCKING findings. I checked each one against the code. All 4 are accepted. The tasks are in `tasks.md`, section "Review fix round 1".

### R1. Failed randomness must not pair (accepted, rule 4: security)

Checked: `apps/ios/Pi/Shell/CoreShell.swift:50` ignores the status of `SecRandomCopyBytes` and resolves the zeroed buffer as random bytes. The core takes any 32 bytes as the phone private key (`app.rs`, `Event::PhoneKey`) and as the handshake seed (`connection.rs`, `on_seed`).

Where the fix goes: in the Swift shell. The core already fails closed on a result of the wrong length. A spike on a copy of head 612fc4c3 (`/tmp/review159`) resolved every random request with an empty `Vec`:

- On `Pair` with a valid code, the state went back to unpaired, and the core asked for no socket.
- On a reconnect of a paired core, it sent no handshake frame, closed the socket and went to "reconnecting, attempt 1".

So the shell reports a failure as an empty result, and the core needs no product change. A cargo regression test pins the core's rule, because the shell fix relies on it.

- New file `apps/ios/Pi/Shell/SecureRandom.swift`:
  ```swift
  enum SecureRandom {
      static func fill(_ bytes: inout [UInt8]) -> OSStatus {
          #if DEBUG
          if ProcessInfo.processInfo.environment["PI_TEST_RANDOM_FAILS"] == "1" { return errSecUnimplemented }
          #endif
          return SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
      }
  }
  ```
- `CoreShell.perform`, case `.random`: make the buffer, call `SecureRandom.fill`. When the status is not `errSecSuccess`, resolve with the encoding of an empty byte list (the 8-byte little-endian length 0 and no bytes). Otherwise resolve as today. Never pass a buffer whose fill failed.
- The jitter request (4 bytes) also gets an empty result on failure; the core then uses jitter 0. That is harmless: jitter is not key material.

### R2. A simulator that is not deleted fails the test command (accepted, rule 1)

Checked: in `apps/ios/scripts/ios.mjs`, `test()`'s `cleanup` writes "still listed after delete" to stderr, and `process.exit(code)` then uses the test status alone. This breaks the requirement that the command fails when the simulator is not deleted.

- `cleanup` keeps its result in `let deleted = null`. On its first call it shuts down and deletes the simulator, then runs `simctl list devices -j`. It sets `deleted = list.status === 0 && !list.stdout.includes(udid)`, writes the stderr message when `deleted` is false, and returns `deleted`. Later calls return the kept value.
- `finally` in `test()`: `if (!cleanup()) code = 1;`.

### R3. The watchdog never turns a failing xcodebuild into a pass (accepted, rule 1)

Checked: `run()` sets `stuck = true` when its timer sends SIGTERM. `test()` then sets the code from an earlier "'Selected tests' passed" line, even when xcodebuild handled the signal, printed `** TEST EXECUTE FAILED **` and exited 65.

The new rule: the summary decides only when the watchdog killed a child that did not exit on its own.

- `run()`: the `close` handler gets `(code, signal)`. It resolves `stuck: timerFired && code === null`, so a child that exits with a code after the SIGTERM is not stuck, and its code counts. `run()` also resolves `code: code ?? 1` as today.
- `test()`: when `result.stuck`, `code = 0` only when the output matches `/Test Suite 'Selected tests' passed/` and does not match `/\*\* TEST EXECUTE FAILED \*\*|Test Suite '[^']+' failed|Test Case '[^']+' failed/`. Otherwise `code = 1`. When not stuck, `code = result.code`.
- The watchdog delay comes from `Number(process.env.PI_IOS_FINISH_MS) || 120_000`, so the regression test can use 500 ms. Nothing else reads that variable.

Test for R2 and R3: a new `node:test` file `apps/ios/scripts/ios.test.mjs`. It runs `node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DemoTests/testThreadListGroupsByProject` with `PATH` set to a temporary folder of fake tools first, then the real `PATH`, and `PI_IOS_FINISH_MS=500`.

- The fake `xcrun` is a `sh` script:
  - `simctl list runtimes -j` prints one available iOS runtime `{"isAvailable":true,"platform":"iOS","version":"26.3","identifier":"fake-runtime","supportedDeviceTypes":[{"productFamily":"iPhone","identifier":"fake-phone"}]}` inside `{"runtimes":[...]}`.
  - `simctl create` prints `FAKE-UDID`.
  - `simctl boot`, `bootstatus` and `shutdown` exit 0.
  - `simctl delete` exits with `$FAKE_DELETE_STATUS` (default 0). When that is 0, it creates the file `$FAKE_DIR/deleted`.
  - `simctl list devices -j` prints `{"devices":{}}` when `$FAKE_DIR/deleted` exists, and `{"devices":{"fake-runtime":[{"udid":"FAKE-UDID"}]}}` when it does not.
- The fake `xcodebuild` prints `Test Suite 'Selected tests' passed` and `Executed 1 test, with 0 failures`, then acts by `$FAKE_XCODEBUILD`:
  - `pass`: exits 0.
  - `hang`: `exec sleep 600`, so SIGTERM kills it.
  - `fail-after-term`: `trap 'echo "** TEST EXECUTE FAILED **"; exit 65' TERM`, then `while :; do sleep 0.1; done`.
- Four cases, each checking the exit status of `ios.mjs`:
  - `pass` with a delete that works: 0.
  - `pass` with `FAKE_DELETE_STATUS=1`: non-zero (R2; it is 0 before the fix).
  - `hang`: 0 (the watchdog still ends a hung xcodebuild after a passing summary).
  - `fail-after-term`: non-zero (R3; it is 0 before the fix).
- Add the file to the `test:guards` list in the root `package.json`, so `pnpm check` runs it.

### R4. The composer check tells Steer from Queue (accepted, rule 3)

Checked: in `crates/pi-remote-core/src/demo.rs`, `command` handles `Steer` and `Queue` in one arm, and both append a user entry at once. A swapped button mapping in `ComposerBar` therefore draws the same transcript, and `testComposerSendsSteersQueuesAndStops` passes.

The fix makes the demo behave like the desktop, so the drawn transcript differs. The desktop maps steer to pi's `steer` and queue to pi's `followUp` (`apps/desktop/electron/remote/phone-commands.ts:63`). pi delivers a follow-up only after the running turn ends. The view stays drawn from the core: the test reads only the transcript and the composer.

- `DemoThread` gains `queued: Vec<String>`.
- In `command`, `Steer` appends the user entry at once (as today). `Queue` pushes the text to `queued` and changes no entry. Its reply is the `CommandResult` ok and a change with the thread's summary and no transcript.
- In `tick`, when a thread's stream reaches its last word and `queued` is not empty, the demo:
  - removes the first queued text;
  - appends a user entry with that text and a streaming assistant entry with an empty text;
  - starts a new `Stream` on the assistant entry with `words()`;
  - keeps the thread running.

  The change it sends carries the transcript from the finished entry's index.

- `Stop` also clears `queued`. This is a demo simplification: a stop drops queued messages.
- The existing demo cargo test does not use `Queue` and keeps passing.

The test `DemoTests.testComposerSendsSteersQueuesAndStops` follows the reworded scenario.

- After Steer, "Use X" must show within 3 s. After Queue, "Then Y" must not show for 2 s.
- The demo reply has 131 words at 3 words per 400 ms tick, about 17.6 s. The queue step comes about 5 to 8 s after Send, so the reply is still running.
- With the two button events swapped, "Use X" does not show within 3 s, and "Then Y" shows at once. Each of these fails the test.

Contract change: the scenario "The composer drives the demo thread" in `specs/ios-app/spec.md` is reworded, and its `Verified by` line is the same. No scenario is added or removed. Findings R1 to R3 get regression tests and no scenario change.

## Review fix round 2

Review of PR #159 at head de74bf05 raised 1 BLOCKING finding. I accepted it.

### R2-1. Only the watchdog's own SIGTERM counts as stuck (accepted, rule 1)

Checked: in `apps/ios/scripts/ios.mjs`, `run()`'s `close` handler resolves `stuck: stopped && code === null`. It ignores which signal ended the child. An xcodebuild that crashes with SIGABRT after the watchdog fired is therefore stuck. `test()` then takes the earlier passing summary and exits 0.

A spike confirmed the reviewer's fixture shape. A `sh` script printed the summary and ran `trap 'trap - ABRT; kill -ABRT $$' TERM` in a sleep loop. When Node sent SIGTERM, its `close` event gave `(null, "SIGABRT")`.

Fix in `run()`:

- Keep the signal the watchdog sends in one constant, `const stopSignal = "SIGTERM"`.
- Use it in `child.kill(stopSignal)`.
- The `close` handler takes `(code, signal)` and resolves `stuck: stopped && signal === stopSignal`. The `code` stays `code ?? 1`.

So a run is stuck only when the watchdog fired and the child ended by exactly that signal. Any other signal, or a signal before the timer fires, is not stuck. Such a run has `code === null`, so it resolves code 1 and fails. Update the comment above `run()` to say this.

Test: add two cases to `apps/ios/scripts/ios.test.mjs`, with two new `FAKE_XCODEBUILD` modes in the fake `xcodebuild` (each prints the passing summary and `Executed 1 test, with 0 failures` first, like the other modes):

- `abort-after-term`: `trap 'trap - ABRT; kill -ABRT $$' TERM`, then `while :; do sleep 0.1; done`. `ios.mjs` must exit non-zero. Before the fix it exits 0.
- `abort`: `kill -ABRT $$` right after the summary, before the 500 ms watchdog. `ios.mjs` must exit non-zero. This already passes before the fix; it pins the rule for a signal that comes before the timer.

The existing case `hang` (`exec sleep 600`, killed by SIGTERM) must still exit 0.

Contract change: none. No scenario text or `Verified by` line changes.
